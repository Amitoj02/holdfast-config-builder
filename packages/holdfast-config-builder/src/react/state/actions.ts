import { addSharedFile, renameDoc } from "../../core/edit/files";
import {
  addRounds,
  applyChange,
  copyRules,
  duplicateRound,
  moveRound,
  planChange,
  removeRound,
  type ChangePlan,
} from "../../core/edit/rounds";
import {
  addRule,
  removeRule,
  setHere,
  setLimits,
  setRange,
  setRangeStart,
  setRule,
  setSecret,
  setServer,
  setShips,
  swapSides,
  type ExtraRule,
  type SimpleRoundField,
  type SimpleServerField,
} from "../../core/edit/rules";
import type { ConfigFile, ConfigFiles } from "../../core/files";
import { valueOf } from "../../core/read";
import type { SecretSetting } from "../../core/secrets";
import type {
  ClassLimit,
  PlayerRange,
  Problem,
  Round,
  RoundField,
  RoundValues,
  ServerValues,
  ShipLine,
} from "../../core/types";
import { list, nameOf, plural, sideDoes } from "../../core/words";
import { pickFiles } from "./chosen-files";
import { mapNameOf, readersOf, roundOf } from "./select";
import { filesFor } from "./sort-files";
import type { EditorStore } from "./store";
import { createViewActions } from "./view-actions";

/** The control that an added rule starts with. */
const FIRST_FIELD = {
  limits: "limits",
  sappers: "sappers_attacking_starting_materials",
  melee: "melee_weapons_only",
  label: "map_name_override",
} as const satisfies Record<ExtraRule, RoundField>;

/** What to say when somebody picks other files than the missing ones. */
export const NOT_MISSING = "None of these files is a missing one.";

export type Actions = ReturnType<typeof createActions>;

/** Everything that people can do. Nothing here needs to be kept in step by the caller. */
export function createActions(store: EditorStore) {
  const view = createViewActions(store);
  const roundNow = (id: string): Round | undefined => roundOf(store.get(), id);
  const nameNow = (id: string): string => {
    const round = roundNow(id);
    return round ? mapNameOf(round) : "";
  };
  const flash = (...rounds: readonly string[]) =>
    store.set({ flash: { id: store.nextId(), rounds } });
  const withUndo = (text: string) => store.showMessage(text, { hasUndo: true });
  /** The key for quick edits of one control. */
  const keyOf = (isQuick: boolean, ...parts: readonly string[]) =>
    isQuick ? { key: parts.join(" ") } : {};

  /** Whether a round shows its class limits when it has none. */
  const startLimits = (round: string, isStarted: boolean): void => {
    const startedLimits = new Set(store.get().startedLimits);
    if (isStarted) startedLimits.add(round);
    else startedLimits.delete(round);
    store.set({ startedLimits });
  };

  const addFile = (file: ConfigFile): void => {
    store.run((doc) => addSharedFile(doc, file), {
      onDone: () => {
        const readers = readersOf(store.get().config, file.name);
        const what = readers.length > 0 ? plural(readers.length, "round") : "The server settings";
        withUndo(`Added ${file.name}. ${what} can be read in full now.`);
      },
    });
  };

  return {
    ...view,
    undo: store.undo,
    redo: store.redo,
    save: () => store.save(),
    /** For an edit that has no action here. */
    run: store.run.bind(store),
    /** Answers the question about a shared file. */
    answer: store.answer.bind(store),
    /** Takes back what was just typed into a control: a setting, and the round that it is for. */
    takeBack: (...control: readonly string[]) => store.takeBack(control.join(" ")),

    // ── One round ──

    /** `isQuick` is for typing and for clicks on plus and minus. Picking the other side swaps them. */
    setRule<F extends SimpleRoundField>(
      round: string,
      field: F,
      value: RoundValues[F],
      isQuick = false,
    ): void {
      store.run((doc, shared) => setRule(doc, round, field, value, shared), {
        ...keyOf(isQuick, field, round),
        round,
        field,
      });
    },

    setHere(round: string, field: RoundField): void {
      store.run((doc) => setHere(doc, round, field), { round, field });
    },

    setRange(round: string, range: PlayerRange, isOn: boolean): void {
      store.run((doc, shared) => setRange(doc, round, range, isOn, shared), {
        round,
        field: "population",
      });
    },

    swapSides(round: string): void {
      store.run((doc, shared) => swapSides(doc, round, shared), {
        round,
        field: "faction_attacking",
        onDone: () => {
          const values = roundNow(round)?.values;
          const attacking = values && valueOf(values.faction_attacking);
          const defending = values && valueOf(values.faction_defending);
          if (attacking === undefined || defending === undefined) return;
          const both = [sideDoes(attacking, "attack"), sideDoes(defending, "defend")];
          store.announce(`Sides swapped. ${both.join(", ")}.`);
        },
      });
    },

    setLimits(round: string, limits: readonly ClassLimit[], label: string, isQuick = false): void {
      store.run((doc, shared) => setLimits(doc, round, limits, label, shared), {
        ...keyOf(isQuick, "limits", round),
        round,
        field: "limits",
        // Without the last one, there is still the button for another one.
        onDone: () => limits.length === 0 && startLimits(round, true),
      });
    },

    setShips(round: string, ships: readonly ShipLine[], isQuick = false): void {
      store.run((doc, shared) => setShips(doc, round, ships, shared), {
        ...keyOf(isQuick, "ships", round),
        round,
        field: "ships",
      });
    },

    addRule(round: string, rule: ExtraRule): void {
      const field = FIRST_FIELD[rule];
      const show = () => view.goTo({ round, target: field, isQuiet: true });
      if (rule === "limits") {
        startLimits(round, true);
        show();
      } else {
        store.run((doc) => addRule(doc, round, rule), { round, field, onDone: show });
      }
    },

    removeRule(round: string, rule: ExtraRule): void {
      if (rule === "limits") startLimits(round, false);
      store.run((doc, shared) => removeRule(doc, round, rule, shared), {
        round,
        field: FIRST_FIELD[rule],
        onDone: () => withUndo("Rule removed"),
      });
    },

    changeMode(round: string, mode: string): void {
      const plan = planChange(store.get().doc, round, { mode });
      store.run((doc, shared) => applyChange(doc, round, { mode }, shared), {
        round,
        field: "game_mode",
        onDone: () => {
          const more = whatElseChanged(plan);
          if (more !== "") withUndo(`${nameOf("mode", plan.mode)}. ${more}`);
        },
      });
    },

    changeMap(round: string, to: { map: string; mode?: string }): void {
      store.run((doc, shared) => applyChange(doc, round, to, shared), {
        round,
        field: "map_name",
        onDone: () => {
          store.set({ dialog: null });
          flash(round);
          const { number } = roundNow(round)!;
          withUndo(`Round ${number} is now ${nameNow(round)}`);
        },
      });
    },

    // ── The rotation ──

    /** The new rounds go to the end of the rotation. */
    addRounds(rounds: readonly { map: string; mode: string }[]): void {
      const before = new Set(store.get().doc.rounds.map(({ id }) => id));
      store.run((doc) => addRounds(doc, rounds), {
        onDone: ({ doc }) => {
          const added = doc.rounds.map(({ id }) => id).filter((id) => !before.has(id));
          const [first] = added;
          if (first === undefined) return;
          const isOne = added.length === 1;
          store.set({
            selected: first,
            view: "round",
            dialog: null,
            pane: isOne ? "detail" : "list",
          });
          flash(...added);
          const { number } = roundNow(first)!;
          withUndo(
            isOne
              ? `Added ${nameNow(first)} as round ${number}`
              : `Added ${added.length} maps as rounds ${number} to ${number + added.length - 1}`,
          );
        },
      });
    },

    duplicateRound(round: string): void {
      const before = roundNow(round);
      if (!before) return;
      store.run((doc) => duplicateRound(doc, round), {
        onDone: ({ doc }) => {
          const copy = doc.rounds[before.number]!.id;
          store.set({ selected: copy, view: "round" });
          flash(copy);
          const [from, to] = [before.number, before.number + 1];
          withUndo(
            `Copied ${mapNameOf(before)} to round ${to}. Changes to the copy leave round ${from} alone.`,
          );
        },
      });
    },

    /** Moves a round to a place that is counted from 1. */
    moveRound(round: string, to: number): void {
      const count = store.get().doc.rounds.length;
      const place = Math.max(1, Math.min(count, to));
      store.run((doc) => moveRound(doc, round, place), {
        onDone: () => {
          flash(round);
          store.announce(`${nameNow(round)} moved to position ${place} of ${count}`);
        },
      });
    },

    removeRound(round: string): void {
      const name = nameNow(round);
      store.run((doc) => removeRound(doc, round), {
        onDone: () => {
          store.set({ pane: "list" });
          withUndo(`Removed ${name}`);
        },
      });
    },

    /** `rules` are ids from `COPYABLE_RULES`. */
    copyRules(from: string, rules: readonly string[], to: readonly string[]): void {
      store.run((doc) => copyRules(doc, from, rules, to), {
        onDone: ({ touched }) => {
          store.set({ dialog: null });
          flash(...touched);
          withUndo(`Copied ${plural(rules.length, "rule")} to ${plural(touched.length, "round")}`);
        },
      });
    },

    // ── The whole server ──

    setServer<F extends SimpleServerField>(
      field: F,
      value: ServerValues[F],
      isQuick = false,
    ): void {
      store.run((doc, shared) => setServer(doc, field, value, shared), {
        ...keyOf(isQuick, field),
        field,
      });
    },

    /** Null takes the value away. */
    setSecret(setting: SecretSetting, value: string | null, isQuick = false): void {
      store.run((doc, shared) => setSecret(doc, setting, value, shared), {
        ...keyOf(isQuick, setting),
        field: setting,
      });
    },

    setRangeStart(range: "low" | "medium" | "high", players: number, isQuick = false): void {
      const field = `population_${range}_min_players` as const;
      store.run((doc, shared) => setRangeStart(doc, range, players, shared), {
        ...keyOf(isQuick, field),
        field,
      });
    },

    // ── Problems and files ──

    /** Uses the button that a problem offers. */
    fix({ fix, round, field }: Problem): void {
      if (!fix) return;
      store.run(fix.run, {
        ...(round !== undefined && { round }),
        ...(field !== undefined && field !== "kept" && field !== "imports" && { field }),
        onDone: () => store.announce(`${fix.label}. Done.`),
      });
    },

    rename(name: string): void {
      store.run((doc) => renameDoc(doc, name), { key: "name" });
    },

    addSharedFile: addFile,

    /** Lets somebody pick a missing shared file, and the other missing ones with it. */
    async chooseSharedFile(name: string): Promise<void> {
      const { missing } = store.get().config;
      const { files, refused } = await pickFiles({ isMultiple: missing.length > 1 });
      const known = filesFor(missing, files);
      const [first, ...more] = files;
      // A single file is the one that was asked for, unless its name says that it is another one.
      const isAsked = first !== undefined && more.length === 0 && known.length === 0;
      const wanted = isAsked ? [{ ...first, name }] : known;
      wanted.forEach(addFile);
      const why = refused[0] ?? (files.length > 0 && wanted.length === 0 && NOT_MISSING);
      if (why) store.showMessage(why);
    },

    /** Opens other files as one step. `label` is for the undo button, `message` for everybody. */
    openFiles(
      files: ConfigFiles,
      options: {
        readonly label: string;
        readonly message: string;
        readonly name?: string;
        readonly isNew?: boolean;
      },
    ): void {
      const { message, ...rest } = options;
      if (store.open(files, rest)) store.showMessage(message, { hasUndo: true, time: 9_000 });
    },

    /** Call this after a download that holds everything that was typed. */
    markExported(): void {
      const { files } = store.get().doc;
      store.set({ kept: { how: "exported", files, at: new Date() } });
    },
  };
}

/** What another mode did besides being another mode. Short, because it stands there for seconds. */
function whatElseChanged({ changes, aside, notes }: ChangePlan): string {
  const added = changes.filter(([, , after]) => after === "added").map(([what]) => what);
  const others = changes.filter(([what, , after]) => what !== "Mode" && after !== "added");
  const sentences = [
    ...others.map(([what, before, after]) => `${what}: ${before} became ${after}.`),
    // With a note, they have numbers that nobody has chosen for this round.
    added.length > 0 &&
      (notes.length > 0 ? `Check the new ${list(added).toLowerCase()}.` : `${list(added)} added.`),
    aside.length > 0 && `${list(aside)} set aside while this config is open.`,
  ];
  return sentences.filter(Boolean).join(" ");
}
