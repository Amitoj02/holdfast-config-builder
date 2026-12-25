import type { Round } from "../../core/types";
import { useActions, useEditor } from "../state/context";
import type { MenuItem } from "../ui";

/** What can be done with a round as a whole. `move` puts it one place up or down. */
export function useRoundMenu(
  { id, number }: Round,
  move: (by: -1 | 1) => void,
): readonly MenuItem[] {
  const { openDialog, removeRound } = useActions();
  const count = useEditor(({ config }) => config.rounds.length);
  return [
    {
      icon: "rules",
      name: "Copy rules to other rounds",
      isOff: count < 2,
      onPick: () => openDialog({ type: "copy-rules", round: id }),
    },
    { icon: "up", name: "Move up", isOff: number === 1, onPick: () => move(-1) },
    { icon: "dn", name: "Move down", isOff: number === count, onPick: () => move(1) },
    { icon: "trash", name: "Remove", isBad: true, onPick: () => removeRound(id) },
  ];
}
