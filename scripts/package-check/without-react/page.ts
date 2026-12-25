/** A page without React that uses everything the editor offers. It is compiled and never run. */
import {
  mountConfigBuilder,
  sampleConfig,
  type ConfigBuilderProps,
  type EditorState,
  type MountedConfigBuilder,
  type SavedDraft,
  type Slot,
} from "holdfast-config-builder/standalone";
import "holdfast-config-builder/style.css";
// @ts-expect-error React is not here, and the types of the package must not need it.
import "react";

const { name, files } = sampleConfig();
const saved: SavedDraft = { savedAt: new Date() };
const fill: Slot = (element) => {
  element.textContent = "The club";
  return () => element.remove();
};

/** With `Required`, a new property has to be added here as well. */
const settings: Required<ConfigBuilderProps> = {
  files,
  documentKey: "friday",
  baseline: { ...files, name: "Friday" },
  changesTitle: "Different from the server",
  name,
  showName: false,
  finish: "save",
  fileActions: true,
  saveTarget: { title: "Save the draft", text: "The club keeps it." },
  reviewActions: fill,
  brand: "The club",
  sharedWith: { "shared/rules.txt": ["Sunday Siege"] },
  replacedAtStart: ["server_port"],
  mapImage: (map, size) => (size === "large" ? `/maps/${map}.jpg` : undefined),
  onSave: async (config) => (config.files.length > 1 ? saved : undefined),
  onReveal: async (mark) => mark.toLowerCase(),
  onChange: ({ name, changes, mustFix }: EditorState) => {
    document.title = `${name}: ${changes + mustFix}`;
  },
  className: "club",
};

const editor = mountConfigBuilder(document.body, settings);

export const buttons: Record<keyof MountedConfigBuilder, () => unknown> = {
  isDirty: () => !editor.isDirty(),
  getFiles: () => editor.getFiles({ withoutSecrets: true }).entry.toUpperCase(),
  getBaseline: () => editor.getBaseline({ withoutSecrets: true }).entry.toUpperCase(),
  replaceFiles: () => editor.replaceFiles(files, { undoName: "go back to Friday" }),
  save: async () => !(await editor.save()),
  openReview: () => editor.openReview(),
  undo: () => editor.undo(),
  redo: () => editor.redo(),
  update: () => editor.update({ brand: fill, onSave: async () => {} }),
  unmount: () => editor.unmount(),
};

// Without these errors, the types were not found.
// @ts-expect-error A property that does not exist.
editor.update({ unknown: true });
// @ts-expect-error Neither a text nor a function that fills an element.
export const wrongSlot: Slot = { type: "div" };
