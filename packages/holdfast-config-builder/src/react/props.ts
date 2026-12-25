import type { CSSProperties, ReactNode } from "react";

import type { ConfigFiles } from "../core/files";

/** A React node, or a function that fills an element and may return what cleans up after it. */
export type Slot = ReactNode | ((element: HTMLElement) => void | (() => void));

export interface SavedDraft {
  /** When the page saved it. */
  readonly savedAt: Date;
  /** Who saved it, if the page wants to show that. */
  readonly savedBy?: string;
}

/** What the page around the editor may want to show. It never holds text from the config. */
export interface EditorState {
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

export interface ConfigBuilderProps {
  /** The main file and every file that it imports. Without it, the editor opens a sample. */
  readonly files?: ConfigFiles;
  /** `files` is only read again when this changes, so a new object with the same key keeps all edits. */
  readonly documentKey?: string | number;
  /** What the review compares with. Without it, the files as they were opened. */
  readonly baseline?: ConfigFiles;
  /** The name of the config, if it isn't the name of its file. */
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
  /** Settings that the host of the server replaces at every start, by their name in the file. */
  readonly replacedAtStart?: readonly string[];
  /** The address of a map's picture, or nothing for a neutral one. */
  readonly mapImage?: (map: string, size: "small" | "large") => string | undefined;

  /** Stores the files. When it fails, the editor shows the message of the error and keeps every edit. */
  readonly onSave?: (files: ConfigFiles) => Promise<SavedDraft>;
  /** Gets a value that the page kept back. The editor shows it and forgets it again. */
  readonly onReveal?: (mark: string) => Promise<string>;
  /** Called after every change, and once after opening. */
  readonly onChange?: (state: EditorState) => void;

  readonly className?: string;
  readonly style?: CSSProperties;
}

export interface ConfigBuilderHandle {
  isDirty(): boolean;
  getFiles(options?: { readonly withoutSecrets?: boolean }): ConfigFiles;
  /** Puts other files into the editor, as one step that can be undone. */
  replaceFiles(files: ConfigFiles, options: { readonly undoName: string }): void;
  /** The same as the save button. Resolves with false when it didn't work. */
  save(): Promise<boolean>;
  openReview(): void;
  undo(): void;
  redo(): void;
}
