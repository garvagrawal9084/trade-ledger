import type { CacheStorage } from "../master-data/list-cache";
import type { PaperSizeId } from "./paper-sizes";

export type PrintSettings = {
  businessName: string;
  address: string;
  phone: string;
  defaultPaperSize: PaperSizeId;
};

export type PrintSettingsErrors = Partial<Record<"businessName" | "address" | "phone", string>>;

const settingsVersion = 1;
export const printSettingsStorageKey = "print-settings-v1";
export const maxBusinessNameLength = 120;
export const maxAddressLength = 300;
export const maxPhoneLength = 40;

export const defaultPrintSettings: PrintSettings = {
  businessName: "TradeLedger",
  address: "",
  phone: "",
  defaultPaperSize: "a4",
};

function isPaperSize(value: unknown): value is PaperSizeId {
  return value === "thermal58" || value === "thermal80" || value === "a5" || value === "a4";
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function cleanSingleLine(value: string, maxLength: number) {
  return value.replace(/\s+/g, " ").trim().slice(0, maxLength);
}

function cleanMultiline(value: string, maxLength: number) {
  return value
    .replace(/\r\n?/g, "\n")
    .split("\n")
    .map(line => line.trim())
    .join("\n")
    .trim()
    .slice(0, maxLength);
}

export function normalizePrintSettings(input: Partial<PrintSettings>): PrintSettings {
  const name = typeof input.businessName === "string"
    ? cleanSingleLine(input.businessName, maxBusinessNameLength)
    : "";
  const address = typeof input.address === "string"
    ? cleanMultiline(input.address, maxAddressLength)
    : "";
  const phone = typeof input.phone === "string"
    ? cleanSingleLine(input.phone, maxPhoneLength)
    : "";
  return {
    businessName: name || defaultPrintSettings.businessName,
    address,
    phone,
    defaultPaperSize: isPaperSize(input.defaultPaperSize)
      ? input.defaultPaperSize
      : defaultPrintSettings.defaultPaperSize,
  };
}

export function validatePrintSettings(input: PrintSettings): {
  valid: boolean;
  errors: PrintSettingsErrors;
  value?: PrintSettings;
} {
  const errors: PrintSettingsErrors = {};
  const businessName = input.businessName.replace(/\s+/g, " ").trim();
  const address = input.address.replace(/\r\n?/g, "\n").trim();
  const phone = input.phone.replace(/\s+/g, " ").trim();

  if (!businessName) errors.businessName = "Enter a business name.";
  else if (businessName.length > maxBusinessNameLength) errors.businessName = `Use ${maxBusinessNameLength} characters or fewer.`;

  if (address.length > maxAddressLength) errors.address = `Use ${maxAddressLength} characters or fewer.`;
  if (phone.length > maxPhoneLength) errors.phone = `Use ${maxPhoneLength} characters or fewer.`;

  if (Object.keys(errors).length) {
    return { valid: false, errors };
  }

  return {
    valid: true,
    errors,
    value: normalizePrintSettings({ ...input, businessName, address, phone }),
  };
}

export function loadPrintSettings(storage: CacheStorage, key = printSettingsStorageKey): PrintSettings {
  const raw = storage.read(key);
  if (!raw) return defaultPrintSettings;
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!isRecord(parsed) || parsed.version !== settingsVersion) {
      storage.remove(key);
      return defaultPrintSettings;
    }
    return normalizePrintSettings({
      businessName: typeof parsed.businessName === "string" ? parsed.businessName : undefined,
      address: typeof parsed.address === "string" ? parsed.address : undefined,
      phone: typeof parsed.phone === "string" ? parsed.phone : undefined,
      defaultPaperSize: isPaperSize(parsed.defaultPaperSize) ? parsed.defaultPaperSize : undefined,
    });
  } catch {
    storage.remove(key);
    return defaultPrintSettings;
  }
}

export type SavePrintSettingsResult =
  | { ok: true; settings: PrintSettings }
  | { ok: false; settings: PrintSettings; error: string };

export function savePrintSettings(settings: PrintSettings, storage: CacheStorage, key = printSettingsStorageKey) {
  const normalized = normalizePrintSettings(settings);
  storage.write(key, JSON.stringify({ version: settingsVersion, ...normalized }));
  return normalized;
}

export function trySavePrintSettings(
  settings: PrintSettings,
  storage: CacheStorage,
  key = printSettingsStorageKey,
): SavePrintSettingsResult {
  const normalized = normalizePrintSettings(settings);
  const payload = JSON.stringify({ version: settingsVersion, ...normalized });
  storage.write(key, payload);
  if (storage.read(key) !== payload) {
    return {
      ok: false,
      settings: normalized,
      error: "Unable to save business details on this device. Please check available storage and try again.",
    };
  }
  return { ok: true, settings: normalized };
}

export function formatBusinessHeaderSummary(settings: PrintSettings) {
  const parts = [settings.businessName.trim() || defaultPrintSettings.businessName];
  const compactAddress = settings.address
    .replace(/\r\n?/g, "\n")
    .split("\n")
    .map(line => line.trim())
    .filter(Boolean)
    .join(", ");
  if (compactAddress) parts.push(compactAddress);
  if (settings.phone.trim()) parts.push(settings.phone.trim());
  return parts.join(" · ");
}
