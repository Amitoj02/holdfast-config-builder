import type { RoundGroup } from "../../core/fields";
import type { ConfigFile, ConfigFiles } from "../../core/files";
import type {
  Change,
  Config,
  Doc,
  EditResult,
  Field,
  Place,
  Problem,
  SharedChoice,
} from "../../core/types";
import type { ChosenFiles } from "./chosen-files";

export type View = "round" | "server" | "review";
/** `narrow` has room for one thing at a time, `medium` for the list next to a round. */
export type Size = "narrow" | "medium" | "wide";
/** The parts of a round or of the server settings that open and close. */
export type Group = Exclude<RoundGroup, "top"> | "kept" | "imports" | "webhooks" | "server-kept";
/** What "Show me" can lead to: a control, lines without one, or the shared files of a round. */
export type Target = Field | "kept" | "imports";

/** Changes the config. It is called again with a choice when it has to ask about a shared file. */
export type Edit = (doc: Doc, shared?: SharedChoice) => EditResult;
export type Done = Extract<EditResult, { kind: "done" }>;

export interface RunOptions {
  /** Edits with the same key that follow quickly are one step, such as typing or clicks on plus. */
  readonly key?: string;
  /** The round and the control that are edited, for the question about a shared file. */
  readonly round?: string;
  readonly field?: Field;
  /** Called once the edit is made, which can be after that question. */
  readonly onDone?: (done: Done) => void;
}

/** One step of the history. */
export interface Step {
  readonly id: number;
  /** What was done, for the undo button. */
  readonly label: string;
  /** The config on the other side of the step, and what it was compared with. */
  readonly doc: Doc;
  readonly base: Doc;
  readonly selected: string | null;
  /** Where it was done. */
  readonly view: View;
  readonly key: string | undefined;
  readonly at: number;
  /** Only when the step opened other files. */
  readonly kept: Kept | null;
}

/** The files as they were opened, saved or downloaded last. */
export interface Kept {
  readonly how: "opened" | "saved" | "exported";
  readonly files: ConfigFiles;
  readonly at: Date;
}

export type Dialog =
  /** `search`: what is in its search field at first. */
  | { readonly type: "add-maps"; readonly search?: string }
  | { readonly type: "change-map"; readonly round: string }
  /** Ways to start. `preset` is the one to point at. */
  | { readonly type: "new"; readonly preset?: string }
  /** `chosen`: files that came already and that can't be opened yet. */
  | { readonly type: "open"; readonly chosen?: ChosenFiles }
  | FoundFiles
  | { readonly type: "copy-rules"; readonly round: string }
  | { readonly type: "find" }
  | SharedQuestion;

/** What was found in files that somebody chose, before they are opened. */
export interface FoundFiles {
  readonly type: "report";
  readonly files: ConfigFiles;
  /** The names of shared files that were added since the main file was chosen. */
  readonly added?: readonly string[];
  /** Why other chosen files are left out, as sentences. */
  readonly leftOut?: readonly string[];
  /** Shared files that are missing and at hand, because an example brings them along. */
  readonly spare?: readonly ConfigFile[];
}

/** Whether an edit changes shared files, or only this round. */
export interface SharedQuestion {
  readonly type: "shared";
  readonly files: readonly string[];
  /** The numbers of the rounds that read one of the files. Empty when the whole server does. */
  readonly rounds: readonly number[];
  /** The config if it is changed everywhere, for showing the new value. */
  readonly after: Doc | null;
  readonly edit: Edit;
  readonly options: RunOptions;
}

export interface Message {
  readonly id: number;
  readonly text: string;
  readonly hasUndo: boolean;
  /** How long it stays, in milliseconds. */
  readonly time: number;
  /** It would only repeat what stands somewhere else. */
  readonly isHidden: boolean;
}

/** The panel that shows the files. */
export interface ConfigView {
  readonly isOpen: boolean;
  /** The name of the file that it shows. */
  readonly file: string;
  /** Lines to scroll to and light, after "Show the line". */
  readonly lit: readonly Place[];
  /** The file as text to type in, or null while it is only shown. */
  readonly text: { readonly before: string; readonly typed: string } | null;
}

/** Everything that the editor shows. It never changes; every action makes a new one. */
export interface Snapshot {
  readonly doc: Doc;
  /** What `changes` compares with. Its rounds have the ids of the rounds in `doc`. */
  readonly base: Doc;
  readonly config: Config;
  readonly problems: readonly Problem[];
  readonly changes: readonly Change[];

  readonly past: readonly Step[];
  readonly future: readonly Step[];
  readonly kept: Kept;
  readonly isSaving: boolean;
  /** Why the last save failed. */
  readonly saveError: string | null;

  /** The id of the selected round. Null when there is no round. */
  readonly selected: string | null;
  readonly view: View;
  /** What a narrow editor shows. */
  readonly pane: "list" | "detail";
  readonly size: Size;
  /** There is room for the list, a round and the files side by side. */
  readonly isRoomy: boolean;
  /** The number of players that is tried out. It never changes the config. */
  readonly players: number;
  readonly openGroups: ReadonlySet<Group>;
  /** Ids of rounds that show their class limits without having one. A file can't say that. */
  readonly startedLimits: ReadonlySet<string>;
  readonly configView: ConfigView;
  readonly dialog: Dialog | null;
  readonly message: Message | null;
  /** Said to people who use a screen reader. */
  readonly announcement: { readonly id: number; readonly text: string };
  /** Rounds that light up for a moment, because they are new or were moved. */
  readonly flash: { readonly id: number; readonly rounds: readonly string[] } | null;
  /** A control to scroll to. `isQuiet` leaves out the light around it. */
  readonly jump: { readonly id: number; readonly target: Target; readonly isQuiet: boolean } | null;
  /** Somebody came here from the review and can go back to it. */
  readonly cameFromReview: boolean;
}
