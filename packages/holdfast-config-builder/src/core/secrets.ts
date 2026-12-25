import type { ConfigFiles } from "./files";
import { joinLines, readLines } from "./lines";
import {
  COVER,
  hiddenPartsOf,
  holdsMark,
  isMark,
  isPlaceholder,
  ownPartsOf,
  repeatsIn,
  replaceParts,
  secretIn,
  SECRET_SETTINGS,
  secretsOf,
  typedIn,
  withoutNote,
  type SecretSetting,
} from "./secret-parts";
import type { Config, Doc, Line, SecretState, Value } from "./types";
import type { Cover } from "./words";

export { isMark, isPlaceholder, SECRET_SETTINGS, type SecretSetting } from "./secret-parts";

const PLACEHOLDERS: Readonly<Record<SecretSetting, string>> = {
  server_admin_password: "<ADMIN_PASSWORD>",
  server_password: "<SERVER_PASSWORD>",
  discord_webhook_warning_id: "<WEBHOOK_ID>",
  discord_webhook_warning_token: "<WEBHOOK_TOKEN>",
  discord_webhook_banmute_id: "<WEBHOOK_ID>",
  discord_webhook_banmute_token: "<WEBHOOK_TOKEN>",
};

export function secretStateOf(line: Line): SecretState | null {
  const name = line.key.toLowerCase();
  if (!SECRET_SETTINGS.some((setting) => setting === name)) return null;
  if (line.isOff) return "off";
  // Text that is copied from a website often has another kind of blank around it.
  const value = withoutNote(line.value.trim());
  if (value === "" && line.tail === "") return "empty";
  if (isMark(value)) return "held";
  return isPlaceholder(value) ? "placeholder" : "typed";
}

/** Whether a placeholder stands where a secret would be, also on a line that is switched off. */
export function hasPlaceholder({ lines }: Config, value: Value<unknown> | undefined): boolean {
  return (
    value?.state === "set" &&
    value.places.some(({ file, line }) => isPlaceholder(lines.get(file)?.[line]?.value ?? ""))
  );
}

/** The parts of a line that hold a secret, as start and end in its text. */
export function secretPartsOf(line: Line): readonly (readonly [number, number])[] {
  return ownPartsOf(line.text);
}

/** Covers every secret of a config in one piece of text, wherever it stands. */
export function coverSecrets(
  text: string,
  files: ConfigFiles,
  oldSecrets?: ReadonlySet<string>,
): string {
  return joinLines(
    readLines(text).map((line) => ({
      text: replaceParts(line.text, hiddenPartsOf(line.text, files, oldSecrets), () => COVER),
      ending: line.ending,
    })),
  );
}

/** For what is said about a config, because that can reach other people. Hides old secrets too. */
export function coverOf({ doc }: { readonly doc: Doc }): Cover {
  return (text) => coverSecrets(text, doc.files, doc.oldSecrets);
}

/** Every secret that a line of a config may repeat, also those that it had. */
export function allSecretsOf({ files, oldSecrets }: Doc): ReadonlySet<string> {
  return new Set([...secretsOf(files), ...oldSecrets]);
}

/**
 * Whether somebody typed a password or another secret into these files. `others` are secrets that
 * they may repeat, for some files of a config or for one that has changed.
 */
export function hasSecrets(files: ConfigFiles, others?: ReadonlySet<string>): boolean {
  const repeated = [...(others ?? [])];
  return files.files
    .flatMap((file) => readLines(file.text))
    .some(({ text }) => typedIn(text).length > 0 || repeatsIn(text, repeated).length > 0);
}

/** The same files with placeholders on switched-off lines in place of every secret. */
export function withoutSecrets(files: ConfigFiles, oldSecrets?: ReadonlySet<string>): ConfigFiles {
  return withLines(files, (text) => withoutSecret(text, files, oldSecrets));
}

/**
 * The same files with placeholders on switched-off lines in place of the values that a page keeps
 * back. A game server would take the mark of one for the password. All other lines stay.
 */
export function withoutMarks(files: ConfigFiles): ConfigFiles {
  return withLines(files, (text) => (holdsMark(text) ? withoutSecret(text, files) : text));
}

function withLines(files: ConfigFiles, change: (text: string) => string): ConfigFiles {
  return {
    ...files,
    files: files.files.map((file) => ({
      ...file,
      text: joinLines(
        readLines(file.text).map(({ text, ending }) => ({ text: change(text), ending })),
      ),
    })),
  };
}

function withoutSecret(text: string, files: ConfigFiles, oldSecrets?: ReadonlySet<string>): string {
  const parts = hiddenPartsOf(text, files, oldSecrets);
  const secret = secretIn(text);
  if (secret === null || !secret.isSetting) return replaceParts(text, parts, () => "(hidden)");
  const { nameAt, valueAt, value, isOn } = secret;
  const placeholder = PLACEHOLDERS[secret.setting as SecretSetting];
  // Somebody may have typed the password between the `<` and the `>` of a placeholder.
  const isOdd = /^<.*>$/.test(value) && value !== placeholder;
  if (parts.length === 0 && !isOdd) return text;
  return `${text.slice(0, nameAt)}${isOn ? "#" : ""}${text.slice(nameAt, valueAt)}${placeholder}`;
}
