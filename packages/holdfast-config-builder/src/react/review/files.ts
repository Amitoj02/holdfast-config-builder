import { fileOf, type ConfigFile } from "../../core/files";
import { readLines } from "../../core/lines";
import { valueOf } from "../../core/read";
import {
  allSecretsOf,
  hasSecrets,
  isPlaceholder,
  SECRET_SETTINGS,
  type SecretSetting,
} from "../../core/secrets";
import type { Config } from "../../core/types";
import { list } from "../../core/words";
import { nameWithoutFolders } from "../download";
import { changedFiles } from "../state/select";
import type { Snapshot } from "../state/snapshot";

/**
 * What somebody has to put on the server: the files that differ from what was opened. A config that
 * was made here isn't there at all yet, and one without a change is still good for a copy.
 */
export function filesToDownload(state: Snapshot): readonly ConfigFile[] {
  const { files, entry } = state.doc.files;
  if (state.doc.isNew) return files;
  const changed = changedFiles(state);
  return changed.length > 0 ? changed : files.filter(({ name }) => name === entry);
}

/** Which of several files the download is, when it is only one of them. */
export function sayWhich(state: Snapshot): string | null {
  const [file, ...more] = filesToDownload(state);
  if (!file || more.length > 0 || state.doc.files.files.length === 1) return null;
  const name = nameWithoutFolders(file.name);
  return changedFiles(state).length > 0
    ? `This is ${name}, the only file that has changed.`
    : `This is ${name}. No file has changed yet.`;
}

const USE_PLACEHOLDER =
  "To use one, type the real value over it and take away the # at the start of its line.";

/** What the files of a download say about passwords, and what to do about the placeholders. */
export function saySecrets(config: Config, files: readonly ConfigFile[]): string {
  const isOne = files.length === 1;
  const all = config.doc.files;
  if (hasSecrets({ ...all, files }, allSecretsOf(config.doc))) {
    const typed = `${isOne ? "This file contains" : "These files contain"} ${secretsIn(config, files)}, so take care who you share ${isOne ? "it" : "them"} with. The copy without passwords has placeholders such as <ADMIN_PASSWORD> in their place, on lines that are switched off with a #.`;
    // Only what the page keeps back makes a download another text than the one in the editor.
    const isKeptBack = files.some(({ name, text }) => fileOf(all, name)?.text !== text);
    return isKeptBack
      ? `${typed} ${isOne ? "This file has" : "These files have"} some too. ${USE_PLACEHOLDER}`
      : typed;
  }
  const none = `No passwords or webhook values are in the ${isOne ? "file" : "files"}.`;
  const hasPlaceholders = files
    .flatMap(({ text }) => readLines(text))
    .some(
      ({ key, value }) =>
        SECRET_SETTINGS.some((setting) => setting === key.toLowerCase()) && isPlaceholder(value),
    );
  return hasPlaceholders ? `${none} Placeholders show where they go. ${USE_PLACEHOLDER}` : none;
}

function secretsIn({ server }: Config, files: readonly ConfigFile[]): string {
  const isIn = (setting: SecretSetting) => {
    const value = server[setting];
    return (
      valueOf(value) === "typed" &&
      value.state === "set" &&
      value.places.some(({ file }) => files.some(({ name }) => name === file))
    );
  };
  const found = [
    isIn("server_admin_password") && "your admin password",
    isIn("server_password") && "the join password",
    SECRET_SETTINGS.some((setting) => setting.startsWith("discord_") && isIn(setting)) &&
      "webhook values",
  ].filter((words) => words !== false);
  return found.length > 0 ? list(found) : "passwords or webhook values";
}
