import type { Baseline, ConfigFile, ConfigFiles } from "holdfast-config-builder";

/** What this device keeps between two visits. The values of secret settings are never in it. */
export interface Draft {
  readonly name: string;
  readonly files: ConfigFiles;
  /** The version that the review compares with. */
  readonly baseline: Baseline;
  /** The files had secrets that were left out. */
  readonly lostSecrets: boolean;
}

/** Whether a line that isn't a secret setting lost something as well, such as a comment. */
export function hasHiddenParts({ files }: Draft): boolean {
  return files.files.some(({ text }) => text.includes("(hidden)"));
}

/** Reads a draft from the storage, or null for anything that isn't one. */
export function parseDraft(text: string | null): Draft | null {
  if (text === null) return null;
  try {
    const value: unknown = JSON.parse(text);
    return isDraft(value) ? value : null;
  } catch {
    return null;
  }
}

function isDraft(value: unknown): value is Draft {
  return (
    isRecord(value) &&
    typeof value.name === "string" &&
    isConfigFiles(value.files) &&
    isBaseline(value.baseline) &&
    typeof value.lostSecrets === "boolean"
  );
}

function isBaseline(value: unknown): value is Baseline {
  return (
    isRecord(value) &&
    (value.name === undefined || typeof value.name === "string") &&
    isConfigFiles(value)
  );
}

function isConfigFiles(value: unknown): value is ConfigFiles {
  return (
    isRecord(value) &&
    Array.isArray(value.files) &&
    value.files.every(isConfigFile) &&
    value.files.some((file) => file.name === value.entry)
  );
}

function isConfigFile(value: unknown): value is ConfigFile {
  return (
    isRecord(value) &&
    typeof value.name === "string" &&
    typeof value.text === "string" &&
    (value.encoding === undefined || value.encoding === "latin-1")
  );
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}
