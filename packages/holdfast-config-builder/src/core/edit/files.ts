/** Edits of a config as a whole: its name and the files that it is made of. */
import type { ConfigFile, ConfigFiles } from "../files";
import { matchRounds } from "../match-rounds";
import { openDoc, readConfig, sharedFileOf, textOf } from "../read";
import { secretsOf } from "../secret-parts";
import { allSecretsOf, coverOf } from "../secrets";
import type { Doc, EditResult } from "../types";
import { fileNameFor, titleComment } from "../write";
import { changeLines, textAt } from "./text";
import { refused, SAME } from "./work";

/** Changes the name, and the name of the file with it if the config was made here. */
export function renameDoc(doc: Doc, name: string): EditResult {
  if (name === doc.name) return SAME;
  const next = { ...(doc.isNew ? withFileFor(doc, name) : doc), name };
  const label = `rename to “${coverOf({ doc })(name)}”`;
  return { kind: "done", doc: next, label, touched: [] };
}

/** The main file under its new name, which also stands in its first line. */
function withFileFor(doc: Doc, name: string): Doc {
  const { entry } = doc.files;
  const at = { file: entry, line: 0 };
  const isTitled = textAt(readConfig(doc), at) === titleComment(doc.name);
  const titled = isTitled
    ? changeLines(doc, [{ kind: "line", at, text: titleComment(name) }])
    : doc;
  const next = fileNameFor(name);
  const { files } = titled.files;
  if (files.some((file) => file.name === next)) return titled;
  const renamed = files.map((file) => (file.name === entry ? { ...file, name: next } : file));
  return { ...titled, files: { entry: next, files: renamed } };
}

/** Adds a shared file that was missing. */
export function addSharedFile(doc: Doc, file: ConfigFile): EditResult {
  const { entry, files } = doc.files;
  const old = sharedFileOf(doc.files, file.name);
  if (old?.text === file.text && old.name !== entry) return SAME;
  if (old !== undefined) return refused(`${old.name} is here already.`);

  const next = {
    ...doc,
    files: { entry, files: [...files, file] },
    oldSecrets: new Set([...doc.oldSecrets, ...secretsOf({ entry: file.name, files: [file] })]),
  };
  const touched = readConfig(next).rounds.filter(({ imports }) =>
    imports.some((path) => sharedFileOf(next.files, path) === file),
  );
  return {
    kind: "done",
    doc: next,
    label: `add ${file.name}`,
    touched: touched.map(({ id }) => id),
  };
}

/** Puts other files in the place of these. Rounds that are still there keep their ids. */
export function replaceFiles(
  doc: Doc,
  files: ConfigFiles,
  options: { label: string; name?: string; isNew?: boolean },
): EditResult {
  const isSameFile = files.entry === doc.files.entry;
  const { label, name = isSameFile ? doc.name : undefined } = options;
  const { isNew = isSameFile && doc.isNew } = options;
  const opened = openDoc(files, { isNew, ...(name !== undefined && { name }) });
  const [before, after] = [readConfig(doc), readConfig(opened)];

  const touched: string[] = [];
  const matches = matchRounds(before, after);
  const rounds = opened.rounds.map((fresh, at) => {
    const index = matches[at] ?? null;
    if (index === null) {
      touched.push(fresh.id);
      return fresh;
    }
    const old = doc.rounds[index]!;
    if (textOf(before.rounds[index]!) === textOf(after.rounds[at]!)) return old;
    // Lines that were set aside belong to the text that is gone.
    touched.push(old.id);
    return { id: old.id };
  });

  // Undo brings back what somebody has typed here, so it stays a password for the new files too.
  const oldSecrets = new Set([...allSecretsOf(doc), ...opened.oldSecrets]);
  const next = { ...opened, rounds, oldSecrets };
  const isSame = isSameFile && next.name === doc.name && isNew === doc.isNew;
  return isSame && hasSameFiles(files, doc.files)
    ? SAME
    : { kind: "done", doc: next, label, touched };
}

function hasSameFiles(one: ConfigFiles, other: ConfigFiles): boolean {
  return (
    one.files.length === other.files.length &&
    one.files.every(({ name, text, encoding }) =>
      other.files.some(
        (file) => file.name === name && file.text === text && file.encoding === encoding,
      ),
    )
  );
}
