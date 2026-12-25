import { useActions, useEditor } from "../state/context";
import { cx, IconButton } from "../ui";

/** Undo and redo, which say what they would take back. */
export function History() {
  const { undo, redo } = useActions();
  const last = useEditor(({ past }) => past.at(-1)?.label);
  const next = useEditor(({ future }) => future.at(-1)?.label);
  return (
    <span className={cx("pair")}>
      <IconButton
        icon="undo"
        kind="ghost"
        label={last === undefined ? "Nothing to undo" : `Undo: ${last}`}
        disabled={last === undefined}
        onClick={undo}
      />
      <IconButton
        icon="redo"
        kind="ghost"
        label={next === undefined ? "Nothing to redo" : `Redo: ${next}`}
        disabled={next === undefined}
        onClick={redo}
      />
    </span>
  );
}
