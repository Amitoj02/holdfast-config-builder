import type { ConfigFile, ConfigFiles } from "../../core/files";
import { openDoc, readConfig } from "../../core/read";
import { plural } from "../../core/words";
import type { Actions } from "../state/actions";
import type { ChosenFiles } from "../state/chosen-files";
import { isDirty } from "../state/select";
import type { FoundFiles, Snapshot } from "../state/snapshot";
import { hasRounds, sortFiles } from "../state/sort-files";
import { findingsIn } from "./findings";

/** More files than these are only counted. */
const MOST_NAMES = 3;

/** Opens files from this device, or shows what there is to know or to decide first. */
export function takeFiles(actions: Actions, chosen: ChosenFiles, main?: ConfigFile): void {
  const { files, refused } = chosen;
  const sorted = files.length > 0 ? sortFiles(files, main) : null;
  if (sorted?.kind !== "config") {
    const why = sorted?.kind === "none" ? [sorted.why] : [];
    const open = sorted?.kind === "ask" ? files : [];
    actions.openDialog({ type: "open", chosen: { files: open, refused: [...refused, ...why] } });
    return;
  }
  // Somebody who was asked for the main file knows about the others.
  const unused = sorted.leftOut.filter((file) => main === undefined || !hasRounds(file));
  const leftOut = [...refused, ...sayLeftOut(unused.map(({ name }) => name))];
  const found: FoundFiles = { type: "report", files: sorted.files, leftOut };
  if (leftOut.length > 0 || findingsIn(sorted.files).isOdd) actions.openDialog(found);
  else openFound(actions, sorted.files);
}

/** Puts the files in the place of the config. */
export function openFound({ openFiles }: Actions, files: ConfigFiles): void {
  const { entry } = files;
  openFiles(files, { label: `open ${entry}`, message: sayOpened(files), isNew: false });
}

function sayOpened(files: ConfigFiles): string {
  const { missing, rounds } = readConfig(openDoc(files));
  const opened = `Opened ${files.entry}`;
  if (missing.length === 0)
    return files.files.length > 1 ? `${opened} with its shared rules` : opened;
  const waiting = rounds.filter(({ lines }) =>
    lines.some(({ content }) => content.kind === "import"),
  );
  const who = waiting.length > 0 ? plural(waiting.length, "round") : "The server settings";
  const need = waiting.length === 1 ? "needs" : "need";
  return `${opened}. ${who} still ${need} ${missing.length === 1 ? "the shared file" : "shared files"}.`;
}

function sayLeftOut(paths: readonly string[]): readonly string[] {
  if (paths.length > MOST_NAMES) {
    return [`${paths.length} other files stay out, because this config doesn't read them.`];
  }
  return paths.map((path) => `${path} stays out, because this config doesn't read it.`);
}

/** Whether other files would take the place of edits that are nowhere else than here. */
export function hasOwnEdits(state: Snapshot): boolean {
  return state.changes.length > 0 && isDirty(state);
}
