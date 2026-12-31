import { useSyncExternalStore } from "react";
import { useColorScheme } from "react-native";
import palette from "./palette.json";
import { getAmbientOrbs, getGlassTokens, getThemeShadows } from "./tokens";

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
    surface: palette.surface[mode],
    panel: palette.panel[mode],
    ink: palette.ink[mode],
    muted: palette.muted[mode],
    line: palette.line[mode],
    accent: palette.accent[mode],
    accentsoft: palette.accentsoft[mode],
    accenttint: palette.accenttint[mode],
    accentborder: palette.accentborder[mode],
    onaccent: palette.onaccent[mode],
    cobalt: palette.cobalt[mode],
    cobaltsoft: palette.cobaltsoft[mode],
    cobalttint: palette.cobalttint[mode],
    violet: palette.violet[mode],
    violetsoft: palette.violetsoft[mode],
    violettint: palette.violettint[mode],
    hero: palette.hero,
    heroink: palette.heroink,
    heromuted: palette.heromuted,
    herosoft: palette.herosoft,
    heroglow: palette.heroglow,
    warning: palette.warning[mode],
    warningsoft: palette.warningsoft[mode],
    warningtint: palette.warningtint[mode],
    warningborder: palette.warningborder[mode],
    slate: palette.slate[mode],
    slateink: palette.slateink[mode],
    danger: palette.danger[mode],
    dangersoft: palette.dangersoft[mode],
    shadows: getThemeShadows(dark),
    glass: getGlassTokens(dark),
    ambient: getAmbientOrbs(dark),
  };
}
