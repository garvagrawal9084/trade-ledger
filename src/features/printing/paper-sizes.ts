export type PaperSizeId = "thermal58" | "thermal80" | "a5" | "a4";

export type PaperLayout = "slip" | "sheet";

export type PaperMarginsMm = {
  top: number;
  right: number;
  bottom: number;
  left: number;
};

export type PaperSizePreset = {
  id: PaperSizeId;
  label: string;
  subtitle: string;
  description: string;
  layout: PaperLayout;
  widthMm: number;
  heightMm: number | null;
  marginMm: PaperMarginsMm;
  baseFontPt: number;
};

export type PrintContentHints = {
  itemCount: number;
  supplierCount: number;
  paymentCount: number;
  hasBusinessContact: boolean;
  documentCount?: number;
};

export const defaultPaperSizeId: PaperSizeId = "a4";

export const paperSizes: readonly PaperSizePreset[] = [
  {
    id: "thermal58",
    label: "58 mm",
    subtitle: "Small slip",
    description: "58 mm thermal roll",
    layout: "slip",
    widthMm: 58,
    heightMm: null,
    marginMm: { top: 4, right: 3, bottom: 5, left: 3 },
    baseFontPt: 7.5,
  },
  {
    id: "thermal80",
    label: "80 mm",
    subtitle: "Wide slip",
    description: "80 mm thermal roll",
    layout: "slip",
    widthMm: 80,
    heightMm: null,
    marginMm: { top: 5, right: 4, bottom: 6, left: 4 },
    baseFontPt: 8.5,
  },
  {
    id: "a5",
    label: "A5",
    subtitle: "Half sheet",
    description: "148 × 210 mm",
    layout: "sheet",
    widthMm: 148,
    heightMm: 210,
    marginMm: { top: 9, right: 9, bottom: 9, left: 9 },
    baseFontPt: 8.5,
  },
  {
    id: "a4",
    label: "A4",
    subtitle: "Full sheet",
    description: "210 × 297 mm",
    layout: "sheet",
    widthMm: 210,
    heightMm: 297,
    marginMm: { top: 12, right: 12, bottom: 12, left: 12 },
    baseFontPt: 9.5,
  },
] as const;

export function isPaperSizeId(value: unknown): value is PaperSizeId {
  return value === "thermal58" || value === "thermal80" || value === "a5" || value === "a4";
}

export function getPaperSize(id: PaperSizeId): PaperSizePreset {
  return paperSizes.find(size => size.id === id) ?? paperSizes[paperSizes.length - 1];
}

export function mmToPoints(mm: number) {
  return Math.round((mm * 72) / 25.4);
}

export function estimateSlipHeightMm(preset: PaperSizePreset, hints: PrintContentHints) {
  const isNarrow = preset.id === "thermal58";
  const documentCount = hints.documentCount ?? 1;
  const baseMm = (isNarrow ? 118 : 108) * documentCount;
  const contactMm = hints.hasBusinessContact ? (isNarrow ? 18 : 14) * documentCount : 0;
  const supplierMm = Math.max(1, hints.supplierCount) * (isNarrow ? 28 : 24);
  const itemMm = Math.max(1, hints.itemCount) * (isNarrow ? 22 : 17);
  const paymentMm = hints.paymentCount > 0 ? 14 + hints.paymentCount * (isNarrow ? 11 : 9) : 0;
  const total = baseMm + contactMm + supplierMm + itemMm + paymentMm;
  return Math.min(1800, Math.max(140, Math.ceil(total)));
}

export function getPrintPageMetrics(preset: PaperSizePreset, hints: PrintContentHints) {
  const heightMm = preset.heightMm ?? estimateSlipHeightMm(preset, hints);
  return {
    widthMm: preset.widthMm,
    heightMm,
    widthPt: mmToPoints(preset.widthMm),
    heightPt: mmToPoints(heightMm),
    marginsPt: {
      top: mmToPoints(preset.marginMm.top),
      right: mmToPoints(preset.marginMm.right),
      bottom: mmToPoints(preset.marginMm.bottom),
      left: mmToPoints(preset.marginMm.left),
    },
  };
}
