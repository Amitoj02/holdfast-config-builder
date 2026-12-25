import { sampleConfig, type ConfigBuilderHandle, type EditorState } from "holdfast-config-builder";

import { parseDraft, type Draft } from "./draft";

const KEY = "holdfast-config-builder:draft";
/** How long a change waits, so that typing doesn't save every letter by itself. */
const PAUSE = 500;

/** `not-kept`: the browser stores nothing. `other-tab`: another tab saved something else. */
export type Trouble = "not-kept" | "other-tab";

/**
 * Keeps what is in the editor on this device. There is one draft for all tabs. A tab only replaces
 * what it read or wrote itself, and says so when another tab was faster.
 */
export class DraftKeeper {
  /** What an earlier visit left. */
  readonly found: Draft | null;

  /** What the storage held when this tab last looked. */
  #stored: string | null = null;
  /** What is in the editor, as it would be stored. */
  #current: string;
  #isDirty = false;
  #isKept = true;
  #timer: ReturnType<typeof setTimeout> | undefined;
  #trouble: Trouble | null = null;
  readonly #listeners = new Set<() => void>();

  constructor() {
    try {
      this.#stored = localStorage.getItem(KEY);
    } catch {
      // The browser lets this page store nothing. The first change says so.
    }
    this.found = parseDraft(this.#stored);
    // Somebody can be faster than the first message of the editor, so what it opens is known here.
    const sample = sampleConfig();
    this.#current = toText(this.found ?? { ...sample, baseline: sample.files, lostSecrets: false });
  }

  readonly trouble = (): Trouble | null => this.#trouble;

  readonly subscribe = (listener: () => void): (() => void) => {
    this.#listeners.add(listener);
    return () => this.#listeners.delete(listener);
  };

  /** Watches the page until the returned function is called. */
  readonly watch = (): (() => void) => {
    const stop = new AbortController();
    const { signal } = stop;
    document.addEventListener("visibilitychange", () => document.hidden && this.#save(), {
      signal,
    });
    window.addEventListener("pagehide", () => this.#save(), { signal });
    window.addEventListener("storage", (event) => this.#hear(event), { signal });
    window.addEventListener("beforeunload", (event) => this.#leave(event), { signal });
    return () => {
      stop.abort();
      this.#save();
    };
  };

  /** Takes over what is in the editor. To be called after every change and once at the start. */
  update(state: EditorState, editor: ConfigBuilderHandle): void {
    this.#isDirty = state.isDirty;
    const files = editor.getFiles({ withoutSecrets: true });
    const { found } = this;
    // What was left out before is missing until another config takes the place of that draft.
    const isStillFound = found !== null && editor.getBaseline() === found.baseline;
    const text = toText({
      name: state.name,
      files,
      // Asked for every time, because a new password can stand in a comment of both.
      baseline: editor.getBaseline({ withoutSecrets: true }),
      lostSecrets:
        (isStillFound && found.lostSecrets) ||
        JSON.stringify(files) !== JSON.stringify(editor.getFiles()),
    });
    // A sample that nobody touched is no draft.
    if (text === this.#current) return;
    this.#current = text;
    this.#isKept = false;
    this.#timer ??= setTimeout(() => this.#save(), PAUSE);
  }

  /** Ends a conflict between two tabs in favor of this one. */
  keepThisTab(): void {
    try {
      this.#stored = localStorage.getItem(KEY);
    } catch {
      // Saving finds the same trouble and tells it.
    }
    this.#isKept = false;
    this.#save();
  }

  hasDraft(): boolean {
    return this.#stored !== null || !this.#isKept;
  }

  /** Removes the draft from this device. */
  throwAway(): void {
    this.#isKept = true;
    try {
      localStorage.removeItem(KEY);
    } catch {
      // Then nothing was stored either.
    }
  }

  #save(): void {
    clearTimeout(this.#timer);
    this.#timer = undefined;
    if (this.#isKept) return;
    try {
      const stored = localStorage.getItem(KEY);
      if (stored !== this.#stored && parseDraft(stored)) return this.#report("other-tab");
      localStorage.setItem(KEY, this.#current);
    } catch {
      return this.#report("not-kept");
    }
    this.#stored = this.#current;
    this.#isKept = true;
    this.#report(null);
  }

  /** Another tab stored something. */
  #hear({ key, newValue }: StorageEvent): void {
    if ((key !== null && key !== KEY) || newValue === this.#stored) return;
    if (parseDraft(newValue)) return this.#report("other-tab");
    // The other tab threw the draft away, so there is nothing left to choose from.
    this.#stored = null;
    this.#report(null);
    this.#save();
  }

  #leave(event: BeforeUnloadEvent): void {
    this.#save();
    if (this.#isKept || !this.#isDirty) return;
    event.preventDefault();
    // Chrome asks because of this one until version 118.
    event.returnValue = true;
  }

  #report(trouble: Trouble | null): void {
    if (this.#trouble === trouble) return;
    this.#trouble = trouble;
    for (const listener of this.#listeners) listener();
  }
}

/** Picks every part by itself, so that nothing else can get into the storage. */
const toText = ({ name, files, baseline, lostSecrets }: Draft) =>
  JSON.stringify({ name, files, baseline, lostSecrets } satisfies Draft);
