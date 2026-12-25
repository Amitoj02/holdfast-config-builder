import { ROUND_FIELDS } from "../../core/fields";
import { fileOf } from "../../core/files";
import { editableText } from "../../core/text-edit";
import type { Place, Problem } from "../../core/types";
import type { Dialog, Group, Target } from "./snapshot";
import type { EditorStore } from "./store";

/** What changes the screen and never the config. */
export function createViewActions(store: EditorStore) {
  /** Where there is no room next to a round, the files make place for it. */
  const makeRoom = () => {
    const { isRoomy, configView } = store.get();
    return isRoomy ? {} : { configView: { ...configView, isOpen: false } };
  };
  const showFile = (file: string, lit: readonly Place[] = []) =>
    store.set({ configView: { isOpen: true, file, lit, text: null } });

  /** Opens the exact control and moves the focus there. Without `round` it is a server setting. */
  function goTo(to: {
    readonly target: Target;
    readonly round?: string;
    /** Offers a way back to the review. */
    readonly isFromReview?: boolean;
    readonly isQuiet?: boolean;
  }): void {
    const { cameFromReview, openGroups } = store.get();
    const group = groupOf(to.target, to.round !== undefined);
    store.set({
      ...(to.round === undefined ? { view: "server" } : { view: "round", selected: to.round }),
      pane: "detail",
      dialog: null,
      cameFromReview: to.isFromReview ?? cameFromReview,
      openGroups: group === null ? openGroups : new Set(openGroups).add(group),
      jump: { id: store.nextId(), target: to.target, isQuiet: to.isQuiet ?? false },
      ...makeRoom(),
    });
  }

  function editAsText(file = store.get().configView.file): void {
    const { doc, message } = store.get();
    if (!fileOf(doc.files, file)) return;
    const text = editableText(doc, file);
    store.set({
      configView: { isOpen: true, file, lit: [], text: { before: text, typed: text } },
      // Its Undo would take back what is typed and not the edit that it talks about.
      message: message?.hasUndo ? null : message,
    });
  }

  return {
    goTo,

    /** `isStaying` keeps a narrow editor on the list. */
    select(round: string, isStaying = false): void {
      store.set({
        selected: round,
        view: "round",
        ...(!isStaying && { pane: "detail" as const }),
      });
    },
    openServer: () => store.set({ view: "server", pane: "detail" }),
    /** The way back from a round to the list in a narrow editor. */
    showList: () => store.set({ pane: "list" }),
    openReview: () => {
      // Its button is off while somebody types the text of a file, and a page can't press it either.
      const { isOpen, text } = store.get().configView;
      if (isOpen && text !== null) return;
      // The question about a shared file comes first, as it does when the button takes the focus.
      if (!store.finishBox()) return;
      store.set({
        view: "review",
        cameFromReview: false,
        dialog: null,
        message: null,
        flash: null,
        ...makeRoom(),
      });
    },
    leaveReview: () => {
      const { selected } = store.get();
      store.set({
        view: selected === null ? "server" : "round",
        pane: "list",
        cameFromReview: false,
      });
    },
    setPlayers: (players: number) =>
      store.set({ players: Math.max(0, Math.min(250, players || 0)) }),
    toggleGroup: (group: Group) => {
      const openGroups = new Set(store.get().openGroups);
      if (!openGroups.delete(group)) openGroups.add(group);
      store.set({ openGroups });
    },

    openDialog: (dialog: Dialog) => store.set({ dialog, message: null }),
    closeDialog: () => store.set({ dialog: null }),
    showMessage: store.showMessage.bind(store),
    closeMessage: () => store.set({ message: null }),
    announce: store.announce.bind(store),

    // ── The files ──

    /** Shows a file, the main one at first. */
    openConfigView: (file = store.get().configView.file) => showFile(file),
    /** Text that is being typed there is thrown away. */
    closeConfigView: () =>
      store.set({ configView: { ...store.get().configView, isOpen: false, lit: [], text: null } }),
    /** "Show the line": opens the file at the first of these lines and lights all of them. */
    showLines: (places: readonly Place[]) => {
      const [first] = places;
      if (first) showFile(first.file, places);
    },
    editAsText,
    typeText: (typed: string) => {
      const { configView } = store.get();
      const { text } = configView;
      if (text) store.set({ configView: { ...configView, text: { ...text, typed } } });
    },
    /** "Done". Text that can't be used stays there, and a message says why. */
    finishText: () => store.finishText(),
    /** "Cancel". */
    cancelText: () => store.set({ configView: { ...store.get().configView, text: null } }),

    /** The way to what a problem is about, with a way back to the review. */
    showProblem: ({ field, round, places }: Problem): void => {
      if (field !== undefined) {
        goTo({ target: field, isFromReview: true, ...(round !== undefined && { round }) });
      } else if (places[0]) {
        showFile(places[0].file, places);
      }
    },
  };
}

/** The part that has to be open for a control to be there. */
function groupOf(target: Target, isInRound: boolean): Group | null {
  if (target === "kept") return isInRound ? "kept" : "server-kept";
  if (target === "imports") return isInRound ? "imports" : null;
  const group = ROUND_FIELDS.find(({ id }) => id === target)?.group;
  if (group !== undefined) return group === "top" ? null : (group as Group);
  return target.startsWith("discord_webhook_") ? "webhooks" : null;
}
