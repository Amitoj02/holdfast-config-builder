import { changesBetween } from "../../core/changes";
import { findProblems } from "../../core/checks";
import { renameDoc, replaceFiles } from "../../core/edit/files";
import { fileOf, type ConfigFiles } from "../../core/files";
import { sampleConfig } from "../../core/presets";
import { matchRounds } from "../../core/match-rounds";
import { openDoc, readConfig } from "../../core/read";
import { secretsOf } from "../../core/secret-parts";
import { allSecretsOf, coverSecrets, withoutSecrets } from "../../core/secrets";
import { editText } from "../../core/text-edit";
import type { Doc, EditResult, SharedChoice } from "../../core/types";
import { fileNameFor, titleComment } from "../../core/write";
import type { Baseline, ConfigBuilderProps, EditorState } from "../props";
import { isDirty, sameFiles } from "./select";
import type { Edit, Kept, RunOptions, Snapshot, Step } from "./snapshot";

/** Quick edits of one control are one step when no more than this many milliseconds are between them. */
const SAME_STEP_TIME = 1_500;
const MOST_STEPS = 200;

export const DRAFT_SAVED = "Draft saved. The running server has not changed.";

/** What the page has set, with the end of the review filled in. */
export interface Host extends ConfigBuilderProps {
  readonly finish: "export" | "save";
}

interface CommitOptions {
  readonly key?: string;
  /** Set when the step opens other files. */
  readonly opened?: { readonly base: Doc; readonly kept: Kept };
}

/** The state of one editor. A page with two editors has two of these. */
export class EditorStore {
  #host: Host;
  #state: Snapshot;
  #baseline: Baseline | undefined;
  #saving: Promise<boolean> | null = null;
  /** Writes what is typed in a box and waits there. Only the box with the focus can have that. */
  #waiting: (() => void) | null = null;
  #isTelling = false;
  /** The secrets of every version that is outside of this editor as well. They stay hidden. */
  #oldSecrets: ReadonlySet<string> = new Set();
  /** Those that were only ever in here. They can be seen again, but no page may keep them. */
  readonly #formerSecrets = new Set<string>();
  #count = 0;
  readonly #listeners = new Set<() => void>();

  constructor(host: Host) {
    const { files, name } = host.files
      ? { files: host.files, name: host.name }
      : { ...sampleConfig(), ...(host.name !== undefined && { name: host.name }) };
    // A page that kept a config from here for later brings it back with its name.
    const isNew = !host.files || (name !== undefined && isFromHere(files, name));
    const doc = openDoc(files, { ...(name !== undefined && { name }), isNew });
    this.#host = host;
    this.#baseline = host.baseline;
    this.#state = this.#hideOldSecrets({
      ...read(doc, host.baseline ? withIdsOf(doc, host.baseline) : doc),
      past: [],
      future: [],
      kept: { how: "opened", files, at: new Date() },
      isSaving: false,
      saveError: null,
      selected: doc.rounds[0]?.id ?? null,
      view: "round",
      pane: "list",
      size: "wide",
      isRoomy: true,
      players: 60,
      openGroups: new Set(["conquest", "ships", "arena"]),
      startedLimits: new Set(),
      configView: { isOpen: false, file: files.entry, lit: [], text: null },
      dialog: null,
      message: null,
      announcement: { id: 0, text: "" },
      flash: null,
      jump: null,
      cameFromReview: false,
    });
  }

  readonly get = (): Snapshot => this.#state;

  /** The listener is called before React draws, so it can still measure what is on the screen. */
  readonly subscribe = (listener: () => void): (() => void) => {
    this.#listeners.add(listener);
    return () => this.#listeners.delete(listener);
  };

  /** Changes what is shown. The config itself only changes through `run`, `open`, undo and redo. */
  set(changes: Partial<Omit<Snapshot, "doc" | "base" | "config" | "problems" | "changes">>): void {
    this.#put(changes);
  }

  #put(changes: Partial<Snapshot>, secrets?: ReadonlySet<string>): void {
    this.#state = this.#hideOldSecrets({ ...this.#state, ...changes }, secrets);
    for (const listener of this.#listeners) listener();
  }

  /** Hides what other versions have, because an edit, an undo or a new baseline can uncover it. */
  #hideOldSecrets(state: Snapshot, more: ReadonlySet<string> = new Set()): Snapshot {
    const { doc, base, past, future, configView } = state;
    const all = new Set([...this.#oldSecrets, ...doc.oldSecrets, ...base.oldSecrets, ...more]);
    const isMore = all.size > this.#oldSecrets.size;
    this.#oldSecrets = all;
    // The name of a step can have a word in it that became a password later.
    const cover = (step: Step): Step => ({
      ...step,
      label: coverSecrets(step.label, { entry: "", files: [] }, all),
    });
    const named = isMore ? { ...state, past: past.map(cover), future: future.map(cover) } : state;

    const hidden = allSecretsOf(doc);
    const isHidden = [...all].every((secret) => hidden.has(secret));
    // Text that is being typed has numbers for the hidden values, and they have to stay the same.
    if (isHidden || configView.text !== null) return named;
    return { ...named, ...read({ ...doc, oldSecrets: all }, base) };
  }

  /** Shows another version of the config, after an edit or an undo. */
  #show(doc: Doc, base: Doc, changes: Partial<Snapshot>, isTyping = false): void {
    // Only the longest counts. What is there on the way to it and back is an ordinary word.
    const longer = isTyping ? [...secretsOf(doc.files), ...this.#formerSecrets] : [];
    for (const secret of secretsOf(this.#state.doc.files)) {
      if (!longer.some((other) => other.startsWith(secret))) this.#formerSecrets.add(secret);
    }
    const { files } = changes.kept ?? this.#state.kept;
    // The reason why a save failed is of no use when nothing is left to save.
    const isSaved = sameFiles(doc.files, files);
    this.#put({ ...read(doc, base), ...changes, ...(isSaved && { saveError: null }) });
  }

  /** A number that this editor hasn't used yet. */
  nextId(): number {
    this.#count += 1;
    return this.#count;
  }

  announce(text: string): void {
    this.set({ announcement: { id: this.nextId(), text } });
  }

  showMessage(text: string, { hasUndo = false, time = 6_000, isHidden = false } = {}): void {
    this.set({ message: { id: this.nextId(), text, hasUndo, time, isHidden } });
    this.announce(text);
  }

  // ── Editing ──

  /** Makes one edit, or asks first when it would change a shared file. */
  run(edit: Edit, options: RunOptions = {}): EditResult["kind"] {
    return this.#take(edit(this.#state.doc), edit, options);
  }

  /** Repeats the edit that waits for an answer. */
  answer(choice: SharedChoice): void {
    const { dialog, doc } = this.#state;
    if (dialog?.type !== "shared") return;
    this.set({ dialog: null });
    // An answer is a step of its own, also when it follows another one quickly.
    this.#take(dialog.edit(doc, choice), dialog.edit, { ...dialog.options, key: undefined });
  }

  #take(result: EditResult, edit: Edit, options: RunOptions): EditResult["kind"] {
    if (result.kind === "done") {
      this.#commit(result.doc, result.label, { key: options.key });
      options.onDone?.(result);
    } else if (result.kind === "refused") {
      this.showMessage(result.why);
    } else if (result.kind === "ask") {
      const { files, rounds } = result;
      const everywhere = edit(this.#state.doc, "everywhere");
      const after = everywhere.kind === "done" ? everywhere.doc : null;
      this.set({ dialog: { type: "shared", files, rounds, after, edit, options }, message: null });
    }
    return result.kind;
  }

  /** Takes back the quick edits of a control that are one step so far, as if nobody had made them. */
  takeBack(key: string): void {
    const step = this.#openStep(key);
    if (step) this.#commit(step.doc, step.label, { key });
  }

  /** The last step, if one more quick edit of the same control still belongs to it. */
  #openStep(key: string): Step | undefined {
    const { past, future } = this.#state;
    const last = past.at(-1);
    if (last?.key !== key || future.length > 0) return undefined;
    return Date.now() - last.at < SAME_STEP_TIME ? last : undefined;
  }

  #commit(doc: Doc, label: string, { key, opened }: CommitOptions): void {
    const before = this.#state;
    const { base, selected, view, message } = before;
    const at = Date.now();
    const last = key === undefined ? undefined : this.#openStep(key);
    const step: Step = last
      ? { ...last, label, at }
      : {
          id: this.nextId(),
          label,
          doc: before.doc,
          base,
          selected,
          view,
          key,
          at,
          kept: opened && opened.kept !== before.kept ? before.kept : null,
        };
    const past = last ? before.past.slice(0, -1) : before.past;
    // Typing a letter and taking it back leaves nothing to undo.
    const isBack = last && step.doc.name === doc.name && sameFiles(step.doc.files, doc.files);
    const changes = {
      ...(opened && { kept: opened.kept }),
      past: isBack ? past : [...past, step].slice(-MOST_STEPS),
      future: [],
      selected: selectedAfter(before, doc),
      configView: this.#configViewFor(doc),
      // Its Undo would take back this edit and not the one that it talks about.
      message: message?.hasUndo ? null : message,
    };
    this.#show(isBack ? step.doc : doc, opened?.base ?? base, changes, last !== undefined);
  }

  /** Puts other files in the place of the config, as one step. */
  open(files: ConfigFiles, options: { label: string; name?: string; isNew?: boolean }): boolean {
    this.finishBox();
    if (!this.finishText()) return false;
    const result = replaceFiles(this.#state.doc, files, options);
    if (result.kind === "refused") this.showMessage(result.why);
    if (result.kind === "done") {
      const { doc, label } = result;
      const { base, kept } = this.#state;
      this.#commit(doc, label, {
        // For a page that saves, it is still the same config with another text.
        opened:
          this.host.finish === "save"
            ? { base: withIdsOf(doc, base.files), kept }
            : { base: doc, kept: { how: "opened", files: doc.files, at: new Date() } },
      });
    }
    this.set({
      selected: this.#state.doc.rounds[0]?.id ?? null,
      view: "round",
      pane: "list",
      dialog: null,
      flash: null,
      cameFromReview: false,
    });
    return result.kind !== "refused";
  }

  readonly undo = (): void => this.#step("past", "future", "Undone");
  readonly redo = (): void => this.#step("future", "past", "Redone");

  #step(from: "past" | "future", to: "past" | "future", word: string): void {
    // What is being typed becomes a step of its own, so that it can come back as well.
    if (!this.finishBox() || !this.finishText()) return;
    const before = this.#state;
    const step = before[from].at(-1);
    if (!step) return;
    const { doc, base } = step;
    const back = { doc: before.doc, base: before.base, selected: before.selected };
    // The review lists all changes, so it stays open and shows what an undo does to them.
    const view = before.view === "review" || step.view === "review" ? before.view : step.view;
    const isIn = ({ rounds }: Doc, id: string | null) => rounds.some((round) => round.id === id);
    const isOtherConfig = base !== before.base;
    const returned = isOtherConfig ? [] : doc.rounds.filter(({ id }) => !isIn(before.doc, id));
    const wanted = (returned.find(({ id }) => id === step.selected) ?? returned[0])?.id;
    const others =
      isOtherConfig || view !== before.view
        ? [step.selected, before.selected]
        : [before.selected, step.selected];
    this.#show(doc, base, {
      [from]: before[from].slice(0, -1),
      [to]: [...before[to], { ...step, ...back, kept: step.kept && before.kept }],
      kept: step.kept ?? before.kept,
      selected: wanted ?? others.find((id) => isIn(doc, id)) ?? doc.rounds[0]?.id ?? null,
      view,
      configView: this.#configViewFor(doc),
      dialog: null,
      flash: wanted === undefined ? before.flash : { id: this.nextId(), rounds: [wanted] },
    });
    this.showMessage(`${word}: ${step.label}`, { time: 2_600 });
  }

  /** The panel with the files after a change: the lit lines may be others now. */
  #configViewFor({ files }: Doc): Snapshot["configView"] {
    const { isOpen, file } = this.#state.configView;
    const isThere = files.files.some(({ name }) => name === file);
    return { isOpen, file: isThere ? file : files.entry, lit: [], text: null };
  }

  /** Ends typing in the text box. False when the text can't be used, which then stays there. */
  finishText(): boolean {
    const { configView } = this.#state;
    const { file, text } = configView;
    if (text === null) return true;
    const kind =
      text.typed === text.before ? "same" : this.run((doc) => editText(doc, file, text.typed));
    if (kind === "same") this.set({ configView: { ...configView, text: null } });
    return kind !== "refused";
  }

  /** For a box that writes what is typed only when it is left. Gives a function that ends it. */
  readonly wait = (write: () => void): (() => void) => {
    this.#waiting = write;
    return () => {
      if (this.#waiting === write) this.#waiting = null;
    };
  };

  /** Something isn't written yet: it waits in a box, or for the answer about a shared file. */
  get hasUnwritten(): boolean {
    return this.#waiting !== null || this.#state.dialog?.type === "shared";
  }

  /** Writes what waits in a box, as if the box had been left. False while a question is open. */
  finishBox(): boolean {
    const write = this.#isTelling ? null : this.#waiting;
    if (write) {
      this.#waiting = null;
      write();
    }
    return this.#state.dialog?.type !== "shared";
  }

  // ── The page around the editor ──

  /** The page can get the files in `onChange`. Half of a number that somebody types isn't in them. */
  tellPage(state: EditorState): void {
    this.#isTelling = true;
    try {
      this.#host.onChange?.(state);
    } finally {
      this.#isTelling = false;
    }
  }

  /** What the page has set last. */
  get host(): Host {
    return this.#host;
  }

  setHost(host: Host): void {
    this.#host = host;
  }

  /**
   * One version of the files for a place that must not have a secret, such as the storage of the
   * browser. A comment of the baseline can have what somebody types as a password only now.
   */
  withoutSecrets(files = this.#state.doc.files): ConfigFiles {
    return withoutSecrets(files, this.#everySecret);
  }

  /** The same for a whole config. The file of one from here has its name, so both are covered. */
  toKeep(doc: Doc): Doc {
    const name = this.cover(doc.name);
    const isInEntry = [...this.#everySecret].some((secret) =>
      doc.files.entry.includes(fileNameFor(secret).slice(0, -".txt".length)),
    );
    const named = renameDoc(doc, doc.isNew && isInEntry ? freeNameFor(doc, name) : name);
    const safe = named.kind === "done" ? named.doc : doc;
    return { ...safe, name, files: this.withoutSecrets(safe.files) };
  }

  /** Covers every secret in a text that the page gets, because it may keep that as well. */
  cover(text: string): string {
    return coverSecrets(text, this.#state.doc.files, this.#everySecret);
  }

  /** Whatever was a secret since the editor was opened. */
  get #everySecret(): ReadonlySet<string> {
    const typed = secretsOf(this.#state.doc.files);
    return new Set([...typed, ...this.#oldSecrets, ...this.#formerSecrets]);
  }

  /** To be called with each version that leaves the editor. Its secrets stay in use out there. */
  remember(files: ConfigFiles): void {
    this.#put({}, secretsOf(files));
  }

  /** Compares the changes with other files, for example after the draft was put on the server. */
  setBaseline(files: Baseline): void {
    const last = this.#baseline;
    if (last && last.name === files.name && sameFiles(last, files)) return;
    this.#baseline = files;
    const { doc, base, past, future, kept, message } = this.#state;
    const isLive = sameFiles(kept.files, files);
    // All steps with the same base know its rounds by the same ids.
    const bases = new Map([[base, withIdsOf(doc, files)]]);
    const withNewBase = (step: Step): Step => {
      const base = bases.get(step.base) ?? withIdsOf(step.doc, files);
      bases.set(step.base, base);
      return { ...step, base };
    };
    this.#put({
      ...read(doc, bases.get(base)!),
      past: past.map(withNewBase),
      future: future.map(withNewBase),
      // What was saved is what the changes start from now, and not a draft next to it any more.
      ...(isLive && { kept: { ...kept, how: "opened" } }),
      // The review has nothing to say about it any more.
      ...(isLive &&
        message?.text === DRAFT_SAVED && {
          message: { ...message, text: "Draft saved.", isHidden: false },
        }),
    });
  }

  /** Hands the files to the page. What is typed in the meantime doesn't count as saved. */
  async save(): Promise<boolean> {
    this.finishBox();
    // One at a time, because the page may refuse a save that doesn't know the one before.
    while (this.#saving) {
      if ((await this.#saving) && !isDirty(this.#state)) return true;
    }
    const { onSave } = this.host;
    if (!onSave || !this.finishText()) return false;
    const saving = this.#send(onSave);
    this.#saving = saving;
    const isSaved = await saving;
    this.#saving = null;
    return isSaved;
  }

  async #send(onSave: NonNullable<Host["onSave"]>): Promise<boolean> {
    const { doc, message, saveError } = this.#state;
    const { files } = doc;
    this.remember(files);
    this.set({
      isSaving: true,
      saveError: null,
      message: message?.text === saveError ? null : message,
    });
    try {
      const { savedAt = Date.now() } = (await onSave(files)) ?? {};
      this.set({ kept: { how: "saved", files, at: new Date(savedAt) } });
      // The review says it as well. On a phone the message would lie over what the page has below.
      const isInReview = this.#state.view === "review" && this.host.finish === "save";
      this.showMessage(DRAFT_SAVED, { isHidden: isInReview && !isDirty(this.#state) });
      return true;
    } catch (error) {
      if ((error as { name?: unknown } | null)?.name === "AbortError") return false;
      const why =
        error instanceof Error ? coverSecrets(error.message, files, this.#oldSecrets) : "";
      const saveError = why || "The draft could not be saved. Your edits are still here.";
      this.set({ saveError });
      // Only the review has a place for it.
      if (this.#state.view !== "review") this.showMessage(saveError, { time: 12_000 });
      return false;
    } finally {
      this.set({ isSaving: false });
    }
  }
}

function read(
  doc: Doc,
  base: Doc,
): Pick<Snapshot, "doc" | "base" | "config" | "problems" | "changes"> {
  const config = readConfig(doc);
  return {
    doc,
    base,
    config,
    problems: findProblems(config),
    changes: changesBetween(base, doc),
  };
}

/** Opens files for comparing them with `doc`: a round that is in both has the same id in both. */
function withIdsOf(doc: Doc, files: Baseline): Doc {
  const { isNew } = doc;
  const name = files.name ?? (isNew ? nameIn(files, doc) : doc.name);
  const other = openDoc(files, { name, isNew });
  const found = matchRounds(readConfig(doc), readConfig(other));
  const rounds = other.rounds.map((round, index) => {
    const at = found[index];
    return typeof at === "number" ? { id: doc.rounds[at]!.id } : round;
  });
  return { ...other, rounds };
}

/** A config from here gives its name to its file and has it in its first line. */
function isFromHere(files: ConfigFiles, name: string): boolean {
  return fileNameFor(name) === files.entry && titleOf(files) === titleComment(name);
}

/** What another version of a config from here is called. */
function nameIn(files: ConfigFiles, doc: Doc): string {
  const title = titleOf(files);
  if (title === titleOf(doc.files) || title === titleComment(doc.name)) return doc.name;
  const name = title.replace(/^# /, "");
  return fileNameFor(name) === files.entry ? name : doc.name;
}

/** A name that no shared file has yet. With one that is taken, the main file would keep its old one. */
function freeNameFor({ files: { entry, files } }: Doc, name: string): string {
  const taken = files.map((file) => file.name).filter((other) => other !== entry);
  let free = name;
  for (let number = 2; taken.includes(fileNameFor(free)); number++) free = `${name} ${number}`;
  return free;
}

function titleOf(files: ConfigFiles): string {
  return fileOf(files, files.entry)?.text.split(/\r?\n/, 1)[0] ?? "";
}

/** Stays on the selected round. When it was removed, the one that took its place is next. */
function selectedAfter({ doc: before, selected }: Snapshot, { rounds }: Doc): string | null {
  if (rounds.some(({ id }) => id === selected)) return selected;
  const at = before.rounds.findIndex(({ id }) => id === selected);
  return rounds[Math.min(Math.max(at, 0), rounds.length - 1)]?.id ?? null;
}
