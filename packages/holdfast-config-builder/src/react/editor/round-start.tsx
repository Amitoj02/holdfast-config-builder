/** What stands in the place of a round when there is none to show. */
import { useActions, useEditor, useHost } from "../state/context";
import { Button, cx } from "../ui";

export function EmptyRotation() {
  const { openDialog } = useActions();
  const { fileActions } = useHost();
  return (
    <div className={cx("empty")}>
      <h2>Your rotation is empty</h2>
      <p>
        Add a map to set up the first round
        {fileActions ? ", or begin with a ready-made rotation" : ""}.
      </p>
      <div>
        <Button kind="pri" icon="plus" onClick={() => openDialog({ type: "add-maps" })}>
          Add map
        </Button>
        {fileActions && (
          <Button onClick={() => openDialog({ type: "new" })}>See starting points</Button>
        )}
      </div>
    </div>
  );
}

/** The markers of the rounds don't fit together, so only the text itself can be edited. */
export function BrokenRounds() {
  const { editAsText, showLines } = useActions();
  const place = useEditor(({ config }) => config.broken?.place);
  const problem = useEditor(({ problems }) => problems.find(({ help }) => help === "edit-text"));
  if (!place || !problem) return null;
  return (
    <div className={cx("empty")}>
      <h2>The rounds can't be told apart</h2>
      <p>
        <b>{problem.title}.</b> {problem.why}
      </p>
      {problem.code?.map((line, index) => (
        <code key={index}>{line}</code>
      ))}
      <div>
        <Button kind="pri" icon="edit" onClick={() => editAsText(place.file)}>
          Edit as text
        </Button>
        <Button onClick={() => showLines([place])}>Show the line</Button>
      </div>
    </div>
  );
}
