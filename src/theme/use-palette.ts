import { useSyncExternalStore } from "react";
import { useColorScheme } from "react-native";
import palette from "./palette.json";

// Match the server's light palette during web hydration, then apply the device theme.
const subscribe = () => () => {};
const clientSnapshot = () => true;
const serverSnapshot = () => false;

export function usePalette() {
  const hydrated = useSyncExternalStore(subscribe, clientSnapshot, serverSnapshot);
  const scheme = useColorScheme();
  const dark = hydrated && scheme === "dark";
  const mode = dark ? "dark" : "DEFAULT";
  return {
    dark,
    canvas: palette.canvas[mode],
    panel: palette.panel[mode],
    ink: palette.ink[mode],
    muted: palette.muted[mode],
    line: palette.line[mode],
    accent: palette.accent[mode],
    accentsoft: palette.accentsoft[mode],
    onaccent: palette.onaccent[mode],
    hero: palette.hero,
    heroink: palette.heroink,
    danger: palette.danger[mode],
  };
}
