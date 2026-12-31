import { useState } from "react";
import { router, type Href } from "expo-router";
import { ActionButton } from "@/components/ui/action-button";
import { ActiveField } from "@/components/ui/active-field";
import { FormSection } from "@/components/ui/form-section";
import { FormField } from "@/components/ui/form-field";
import type { DirectoryInput, MasterDataApi, MasterRecord } from "./api";
import { EditorLoadState, FormFrame } from "./form-frame";
import { useRecordEditor } from "./use-record-editor";

const initialDraft = { name: "", active: true };

function fromRecord(record: MasterRecord): DirectoryInput {
  return { name: record.name, active: record.active };
}

type Props = {
  api: MasterDataApi<MasterRecord, DirectoryInput>;
  id?: string;
  singular: string;
  returnHref: Href;
};

export function DirectoryForm({ api, id, singular, returnHref }: Props) {
  const editor = useRecordEditor({ api, id, singular, returnHref, initialDraft, fromRecord });
  const [nameError, setNameError] = useState<string | undefined>();

  if (editor.state.kind !== "ready") {
    return <EditorLoadState singular={singular} message={editor.state.kind === "error" ? editor.state.message : undefined} onRetry={editor.retry} />;
  }

  const { values, original } = editor.state;

  function onSave() {
    const name = values.name.trim();
    if (!name) {
      setNameError("Enter a name.");
      return;
    }
    setNameError(undefined);
    editor.submit({ ...values, name }, { ...original, name: original.name.trim() });
  }

  return (
    <FormFrame label={id ? "Save changes" : `Add ${singular}`} saving={editor.saving}
      disabled={!!id && !editor.dirty} error={editor.saveError} onSave={onSave} onCancel={editor.leave}>
      <FormSection title={singular === "supplier" ? "Supplier details" : singular === "area" ? "Area details" : "Driver details"}>
        <FormField label="Name" placeholder={singular === "supplier" ? "Company or supplier name" : singular === "area" ? "e.g. Downtown, North Zone" : "Driver name"}
          value={values.name} autoCapitalize="words" returnKeyType="done" editable={!editor.saving}
          error={nameError} testID="record-name" onChangeText={value => { setNameError(undefined); editor.change("name", value); }} />
      </FormSection>
      <ActiveField active={values.active} onChange={value => editor.change("active", value)} disabled={editor.saving} />
      {singular === "supplier" && id ? (
        <ActionButton
          label="Manage supplier products & pricing"
          subtle
          icon={{ ios: "shippingbox", android: "inventory_2", web: "inventory_2" }}
          onPress={() => router.push({ pathname: "/purchases/supplier-pricing/[id]", params: { id } })}
        />
      ) : null}
      {singular === "area" && id ? (
        <ActionButton
          label="Manage area selling prices"
          subtle
          icon={{ ios: "tag", android: "sell", web: "sell" }}
          onPress={() => router.push({ pathname: "/sales/area-pricing/[id]", params: { id } })}
        />
      ) : null}
    </FormFrame>
  );
}
