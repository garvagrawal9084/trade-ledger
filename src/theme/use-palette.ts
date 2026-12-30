import { useColorScheme } from "react-native";
import palette from "./palette.json";

export function usePalette() {
  const dark = useColorScheme() === "dark";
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
    danger: palette.danger[mode],
  };
}
