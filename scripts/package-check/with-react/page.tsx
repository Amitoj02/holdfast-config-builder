/** A page with React that uses everything the editor offers. It is compiled and never run. */
import {
  ConfigBuilder,
  mountConfigBuilder,
  sampleConfig,
  type ConfigBuilderHandle,
  type ConfigBuilderProps,
  type EditorState,
  type MountedConfigBuilder,
  type SavedDraft,
  type Slot,
} from "holdfast-config-builder";
import "holdfast-config-builder/style.css";
import { useRef } from "react";

const { name, files } = sampleConfig();
const saved: SavedDraft = { savedAt: new Date() };
const link: Slot = <a href="/rules">The rules of the club</a>;

/** With `Required`, a new property has to be added here as well. */
const settings: Required<ConfigBuilderProps> = {
  files,
  documentKey: 3,
  baseline: { ...files, name: "Friday" },
  changesTitle: "Different from the server",
  name,
  showName: true,
  finish: "save",
  fileActions: false,
  saveTarget: { title: "Save the draft", text: "The club keeps it." },
  reviewActions: link,
  brand: (element) => {
    element.textContent = "The club";
    return () => element.remove();
  },
  sharedWith: { "shared/rules.txt": ["Sunday Siege"] },
  replacedAtStart: ["server_port"],
  mapImage: (map, size) => (size === "small" ? `/maps/${map}.jpg` : undefined),
  onSave: async (config) => (config.files.length > 1 ? saved : undefined),
  onReveal: async (mark) => mark.toLowerCase(),
  onChange: ({ name, changes, mustFix }: EditorState) => {
    document.title = `${name}: ${changes + mustFix}`;
  },
  className: "club",
  style: { minHeight: "80vh" },
};

type Buttons = Record<keyof ConfigBuilderHandle, () => unknown>;

const buttonsFor = (editor: ConfigBuilderHandle): Buttons => ({
  isDirty: () => !editor.isDirty(),
  getFiles: () => editor.getFiles({ withoutSecrets: true }).entry.toUpperCase(),
  getBaseline: () => editor.getBaseline({ withoutSecrets: true }).entry.toUpperCase(),
  replaceFiles: () => editor.replaceFiles(files, { undoName: "go back to Friday" }),
  save: async () => !(await editor.save()),
  openReview: () => editor.openReview(),
  undo: () => editor.undo(),
  redo: () => editor.redo(),
});

export function Page() {
  const editor = useRef<ConfigBuilderHandle>(null);
  const press = (name: keyof Buttons) => editor.current && buttonsFor(editor.current)[name]();
  return (
    <>
      <ConfigBuilder ref={editor} {...settings} />
      <button type="button" onClick={() => press("save")}>
        Save
      </button>
    </>
  );
}

export const mounted: MountedConfigBuilder = mountConfigBuilder(document.body, { brand: link });

// Without these errors, the types were not found.
// @ts-expect-error A property that does not exist.
export const unknownProperty = <ConfigBuilder unknown />;
// @ts-expect-error Neither something that React shows nor a function that fills an element.
export const wrongSlot: Slot = { text: "The club" };
