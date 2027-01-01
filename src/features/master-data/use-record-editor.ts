import { router, usePreventRemove, type Href } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { Alert } from "react-native";
import { errorMessage } from "@/services/api";
import { isUncertainSave, newRecordId } from "@/services/save-confirmation";
import type { MasterDataApi, MasterRecord } from "./api";

type EditorState<Draft> =
  | { kind: "loading" }
  | { kind: "error"; message: string }
  | { kind: "ready"; original: Draft; values: Draft };

function confirm(title: string, message: string, action: string, onConfirm: () => void) {
  if (process.env.EXPO_OS === "web" && typeof window !== "undefined") {
    if (window.confirm(`${title}\n${message}`)) onConfirm();
    return;
  }
  Alert.alert(title, message, [
    { text: "Cancel", style: "cancel" },
    { text: action, style: "destructive", onPress: onConfirm },
  ]);
}

function changedFields<Input extends object>(original: Input, updated: Input): Partial<Input> {
  const changes: Partial<Input> = {};
  for (const key of Object.keys(updated) as (keyof Input)[]) {
    if (JSON.stringify(original[key]) !== JSON.stringify(updated[key])) changes[key] = updated[key];
  }
  return changes;
}

type Options<T extends MasterRecord, Input extends object, Draft extends { active: boolean }> = {
  api: MasterDataApi<T, Input>;
  id?: string;
  initialDraft: Draft;
  fromRecord: (record: T) => Draft;
  returnHref: Href;
  singular: string;
};

export function useRecordEditor<T extends MasterRecord, Input extends object, Draft extends { active: boolean }>({
  api, id, initialDraft, fromRecord, returnHref, singular,
}: Options<T, Input, Draft>) {
  const [state, setState] = useState<EditorState<Draft>>(() => id
    ? { kind: "loading" }
    : { kind: "ready", original: initialDraft, values: initialDraft });
  const [loadVersion, setLoadVersion] = useState(0);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [createId] = useState(newRecordId);
  const version = useRef<number | undefined>(undefined);
  const savingRef = useRef(false);

  useEffect(() => {
    if (!id) return;
    const controller = new AbortController();
    api.get(id, controller.signal).then(record => {
      if (controller.signal.aborted) return;
      const draft = fromRecord(record);
      version.current = record.version;
      setState({ kind: "ready", original: draft, values: draft });
    }).catch(error => {
      if (!controller.signal.aborted) setState({ kind: "error", message: errorMessage(error) });
    });
    return () => controller.abort();
  }, [api, id, fromRecord, loadVersion]);

  const dirty = state.kind === "ready" && JSON.stringify(state.original) !== JSON.stringify(state.values);
  const disablePrevention = usePreventRemove(dirty || saving, ({ repeat }) => {
    if (savingRef.current) return;
    confirm("Discard changes?", "Your unsaved changes will be lost.", "Discard", () => {
      if (state.kind === "ready") setState({ ...state, values: state.original });
      repeat();
    });
  });

  function change<K extends keyof Draft>(key: K, value: Draft[K]) {
    setSaveError(null);
    setState(previous => previous.kind === "ready"
      ? { ...previous, values: { ...previous.values, [key]: value } }
      : previous);
  }

  function leave() {
    if (router.canGoBack()) router.back();
    else router.replace(returnHref);
  }

  async function save(input: Input, originalInput?: Input) {
    if (savingRef.current) return;
    savingRef.current = true;
    setSaving(true);
    setSaveError(null);

    try {
      const patch = originalInput ? changedFields(originalInput, input) : input;
      if (!id || Object.keys(patch).length > 0) {
        const record = id ? await api.update(id, patch, version.current) : await api.create(input, createId);
        const saved = fromRecord(record);
        setState({ kind: "ready", original: saved, values: saved });
      }
      setSaving(false);
      disablePrevention();
      leave();
    } catch (error) {
      setSaveError(isUncertainSave(error)
        ? `The save is still unconfirmed. Tap ${id ? "Save changes" : `Add ${singular}`} again with the same details to retry. Your entries are still here.`
        : errorMessage(error));
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  }

  function submit(input: Input, originalInput?: Input) {
    if (state.kind !== "ready" || savingRef.current) return;
    if (id && state.original.active && !state.values.active) {
      confirm(`Deactivate ${singular}?`, "It will be unavailable for new active selections. Historical records will be preserved.", "Deactivate", () => void save(input, originalInput));
    } else {
      void save(input, originalInput);
    }
  }

  return {
    state, dirty, saving, saveError, change, submit, leave,
    retry: () => {
      setState({ kind: "loading" });
      setLoadVersion(value => value + 1);
    },
  };
}
