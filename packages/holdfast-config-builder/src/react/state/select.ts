/** What several parts of the editor ask about a snapshot. */
import { findProblems } from "../../core/checks";
import { fileOf, type ConfigFile, type ConfigFiles } from "../../core/files";
import { readConfig, sharedFileOf, valueOf } from "../../core/read";
import type { Config, Doc, Round, ServerField } from "../../core/types";
import { nameOf } from "../../core/words";
import type { EditorState } from "../props";
import type { Snapshot, Target } from "./snapshot";

/** The selected round, or the one with this id. */
export function roundOf(state: Snapshot, id = state.selected): Round | undefined {
  return state.config.rounds.find((round) => round.id === id);
}

/** The name of its map, for a sentence. */
export function mapNameOf(round: Round): string {
  const map = valueOf(round.values.map_name);
  return map === undefined ? `round ${round.number}` : nameOf("map", map);
}

/** The numbers of the rounds that read a shared file. */
export function readersOf({ doc, rounds }: Config, file: string): readonly number[] {
  return rounds
    .filter(({ imports }) => imports.some((path) => sharedFileOf(doc.files, path)?.name === file))
    .map(({ number }) => number);
}

/** The settings of a vote have a control while players vote, or when nobody can tell. */
export function hasControl(field: Target, { server }: Config): boolean {
  if (!field.startsWith("map_voting_") || field === "map_voting_enabled") return true;
  const { state } = server[field as ServerField];
  // The review can lead to a value that nobody can read, also while there is no vote.
  if (state === "unclear") return true;
  const vote = server.map_voting_enabled;
  return vote.state === "set" ? vote.value : state === "set";
}

export function sameFiles(a: ConfigFiles, b: ConfigFiles): boolean {
  return (
    a === b ||
    (a.entry === b.entry &&
      a.files.length === b.files.length &&
      a.files.every(({ name, text }) => fileOf(b, name)?.text === text))
  );
}

/** The files differ from what was opened, saved or downloaded last, or text is being typed. */
export function isDirty({ doc, kept, configView: { text } }: Snapshot): boolean {
  return !sameFiles(doc.files, kept.files) || (text !== null && text.typed !== text.before);
}

/** The files that differ from what the changes are compared with. */
export function changedFiles({ doc, base }: Snapshot): readonly ConfigFile[] {
  return doc.files.files.filter(({ name, text }) => fileOf(base.files, name)?.text !== text);
}

const mustFixByDoc = new WeakMap<Doc, ReadonlySet<string>>();

/** The problems that were there before anything was changed. */
function mustFixOf(base: Doc): ReadonlySet<string> {
  let ids = mustFixByDoc.get(base);
  if (ids === undefined) {
    const problems = findProblems(readConfig(base)).filter(({ level }) => level === "block");
    ids = new Set(problems.map(({ id }) => id));
    mustFixByDoc.set(base, ids);
  }
  return ids;
}

/** What the page around the editor may know, next to the name of the config. */
export function outlineOf(state: Snapshot): Omit<EditorState, "name"> {
  const mustFix = state.problems.filter(({ level }) => level === "block");
  const known = mustFixOf(state.base);
  return {
    isDirty: isDirty(state),
    changes: state.changes.length,
    mustFix: mustFix.length,
    newMustFix: mustFix.filter(({ id }) => !known.has(id)).length,
    worthALook: state.problems.length - mustFix.length,
    changedFiles: changedFiles(state).map(({ name }) => name),
  };
}
