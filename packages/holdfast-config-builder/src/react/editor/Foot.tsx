import { useActions, useEditor, useHost } from "../state/context";
import { Button, cx } from "../ui";
import { inert } from "./inert";

/** The two buttons at the bottom of a narrow editor. */
export function Foot({ isCovered }: { isCovered: boolean }) {
  const { openDialog, openReview, showList } = useActions();
  const { finish } = useHost();
  const isPage = useEditor(({ pane }) => pane === "detail");
  return (
    <footer className={cx("foot")} {...inert(isCovered)}>
      {/* With the same key, the focus would go from the one to the other and not to the list. */}
      {isPage ? (
        <Button key="back" icon="left" onClick={showList}>
          Back to list
        </Button>
      ) : (
        <Button key="add" icon="plus" onClick={() => openDialog({ type: "add-maps" })}>
          Add map
        </Button>
      )}
      <Button kind="pri" onClick={openReview}>
        {finish === "save" ? "Review & save" : "Review & export"}
      </Button>
    </footer>
  );
}
