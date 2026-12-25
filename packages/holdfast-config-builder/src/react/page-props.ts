/**
 * What the editor and the page around it give each other. Pages without React read these types too,
 * and React has none for them, so nothing here may import it.
 */
import type { ConfigFiles } from "../core/files";

/** Fills an element, and may return a function that cleans up after it. */
export type FillElement = (element: HTMLElement) => void | (() => void);

export interface SavedDraft {
  /** When the page saved it. Without it, the time at which the answer came. */
  readonly savedAt?: Date;
}

/** A version of the files that the review compares with. */
export interface Baseline extends ConfigFiles {
  /** What the config was called then, if that is another name than now. */
  readonly name?: string;
}

/** What the page around the editor may want to show. It never holds text from the files. */
export interface EditorState {
  /** The name of the config, which people can change when the editor shows it. */
  readonly name: string;
  /** The files differ from what was opened, saved or downloaded last. */
  readonly isDirty: boolean;
  /** How many changes the review lists. */
  readonly changes: number;
  /** Problems that have to be fixed first. */
  readonly mustFix: number;
  /** Those among them that `baseline` doesn't have. */
  readonly newMustFix: number;
  readonly worthALook: number;
  /** The names of the files that differ from `baseline`. */
  readonly changedFiles: readonly string[];
}

/** `Slot` is what the page can put into the parts of the editor that are its own. */
export interface PageProps<Slot> {
  /** The main file and every file that it imports. Without it, the editor opens a sample. */
  readonly files?: ConfigFiles;
  /** `files` is only read again when this changes, so a new object with the same key keeps all edits. */
  readonly documentKey?: string | number;
  /** What the review compares with. Without it, the files as they were opened. */
  readonly baseline?: Baseline;
  /**
   * The title of the list of changes in the review. Without it, "What you changed", which isn't right
   * when `baseline` can differ because of somebody else.
   */
  readonly changesTitle?: string;
  /**
   * The name of the config. When its file is called like it and has it in its first line, the config
   * was made here, and renaming it changes both.
   */
  readonly name?: string;
  /** Shows the name in the toolbar, where people can change it. */
  readonly showName?: boolean;

  /** What the review ends with: a download, or the page's own `onSave`. */
  readonly finish?: "export" | "save";
  /** Offers to start a new config and to open files from this device. */
  readonly fileActions?: boolean;
  /** The words above the save button. */
  readonly saveTarget?: { readonly title: string; readonly text: string };
  /** The page's own part of the review, below the save button. */
  readonly reviewActions?: Slot;
  /** Shown at the start of the toolbar. */
  readonly brand?: Slot;

  /** For each shared file, the names of the other configs that read it. */
  readonly sharedWith?: Readonly<Record<string, readonly string[]>>;
  /**
   * Settings that the host of the server replaces at every start, by their name in the file. Without
   * this list, the editor says that some hosting panels do it.
   */
  readonly replacedAtStart?: readonly string[];
  /** The address of a map's picture, or nothing for a neutral one. */
  readonly mapImage?: (map: string, size: "small" | "large") => string | undefined;

  /**
   * Stores the files. When it fails, the editor keeps every edit and shows the message of the error,
   * or nothing for an `AbortError`: then the page has said it already.
   */
  readonly onSave?: (files: ConfigFiles) => Promise<SavedDraft | void>;
  /** Gets a value that the page kept back. The editor shows it and forgets it again. */
  readonly onReveal?: (mark: string) => Promise<string>;
  /** Called after every change, and once after opening. */
  readonly onChange?: (state: EditorState) => void;

  /** Added to the outermost element of the editor. */
  readonly className?: string;
}

export interface ConfigBuilderHandle {
  /** Whether something isn't saved, also while it is typed. */
  isDirty(): boolean;
  /** Takes over what is typed first, as if somebody had left the box. */
  getFiles(options?: { readonly withoutSecrets?: boolean }): ConfigFiles;
  /**
   * What the review compares with now: `baseline`, or the files as they were opened. Without secrets
   * it is for keeping, and has the `name` from before when somebody renamed the config.
   */
  getBaseline(options?: { readonly withoutSecrets?: boolean }): Baseline;
  /** Puts other files into the editor, as one step that can be undone. */
  replaceFiles(files: ConfigFiles, options: { readonly undoName: string }): void;
  /** Saves the draft, also with nothing changed. Resolves with false when it didn't work. */
  save(): Promise<boolean>;
  openReview(): void;
  undo(): void;
  redo(): void;
}

/** The editor after a function has put it on the page. */
export interface Mounted<Props> extends ConfigBuilderHandle {
  /** Changes some of the settings and keeps the others. */
  update(props: Partial<Props>): void;
  /** Removes the editor from the page. */
  unmount(): void;
}
