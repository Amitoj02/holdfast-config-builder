import { plural } from "../../core/words";
import { useActions, useEditor } from "../state/context";
import { Button, cx } from "../ui";

/** Leads back to the review after "Show me", and counts what is still to fix. */
export function WayBack() {
  const { openReview } = useActions();
  const left = useEditor(
    ({ problems }) => problems.filter(({ level }) => level === "block").length,
  );
  return (
    <div className={cx("backbar")}>
      <span>{left > 0 ? `${plural(left, "problem")} left to fix.` : "No problems left."}</span>
      <Button isSmall icon="left" onClick={openReview}>
        Back to review
      </Button>
    </div>
  );
}
