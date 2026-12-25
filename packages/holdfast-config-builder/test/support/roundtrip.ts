/** What has to be true for a config that nobody has changed. */
import { changesBetween, describeChanges } from "../../src/core/changes";
import { findProblems } from "../../src/core/checks";
import { fileOf, readConfigFile, toBytes, type ConfigFiles } from "../../src/core/files";
import { openDoc, readConfig } from "../../src/core/read";
import { withoutSecrets } from "../../src/core/secrets";
import { sourceLines } from "../../src/core/source";
import { editableText, editText } from "../../src/core/text-edit";
import type { Doc } from "../../src/core/types";
import { showsSecret, type Failure } from "./prove";
import { settingIn, splitLines, withoutMark } from "./text";

type Found = Omit<Failure, "control">;

export function roundtripFailures(
  files: ConfigFiles,
  bytesOf: (name: string) => Uint8Array,
): readonly Failure[] {
  const doc = openDoc(files);
  const found = [
    ...files.files.flatMap(({ name }) => [...fileFailures(doc, name, bytesOf(name))]),
    ...configFailures(doc),
  ];
  return found.map((failure) => ({ control: "roundtrip", ...failure }));
}

function* fileFailures(doc: Doc, name: string, bytes: Uint8Array): Generator<Found> {
  const file = fileOf(doc.files, name)!;
  const written = toBytes(file);
  if (written.length !== bytes.length || written.some((byte, at) => byte !== bytes[at])) {
    yield { check: "is written with other bytes", detail: name };
  }

  const text = editableText(doc, name);
  const edited = editText(doc, name, text);
  if (edited.kind !== "same") yield { check: "is another text after typing nothing", detail: name };

  const lines = splitLines(file.text).map((line) => line.text);
  const texts: Record<string, readonly string[]> = {
    "the text to type in": splitLines(text).map((line) => line.text),
    "the shown lines": sourceLines(doc, name).map((line) => line.text),
    "the copy without passwords": splitLines(fileOf(withoutSecrets(doc.files), name)!.text).map(
      (line) => line.text,
    ),
  };
  for (const [where, shown] of Object.entries(texts)) {
    const secret = shown.find((line) => showsSecret(line, doc.files));
    if (secret !== undefined) yield { check: `shows a secret in ${where}`, detail: secret };
    const isOther = (line: string, at: number) =>
      withoutMark(line) !== withoutMark(lines[at] ?? "") && !/hidden|•|#?\w+ +<\w+>$/.test(line);
    if (shown.length !== lines.length || shown.some(isOther)) {
      yield { check: `has other lines in ${where}`, detail: name };
    }
  }
}

function* configFailures(doc: Doc): Generator<Found> {
  const config = readConfig(doc);
  const { files } = doc;
  if (changesBetween(doc, doc).length + describeChanges(files, files).length > 0) {
    yield { check: "has changes without an edit", detail: "" };
  }
  const again = files.files.map((file) => readConfigFile(file.name, toBytes(file)));
  if (describeChanges(files, { ...files, files: again }).length > 0) {
    yield { check: "reads its own bytes in another way", detail: "" };
  }

  const problems = findProblems(config);
  const shown = problems.flatMap(({ title, why, code = [] }) => [title, why, ...code]);
  const secret = shown.find((text) => showsSecret(text, files));
  if (secret !== undefined) yield { check: "shows a secret in the review", detail: secret };

  if (config.broken) return;
  const rules = sourceLines(doc, files.entry).filter(
    ({ kind }) => kind === "setting" || kind === "other",
  );
  for (const { text, field } of rules) {
    if (field === undefined)
      yield { check: "has a line that nobody sees", detail: settingIn(text) };
  }
}
