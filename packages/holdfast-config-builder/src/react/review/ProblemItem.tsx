import { useId } from "react";

import type { Problem } from "../../core/types";
import { plural } from "../../core/words";
import { useActions } from "../state/context";
import { Button, cx, Icon } from "../ui";

/** The most lines of the file that one problem shows. */
const MOST_LINES = 6;

/** A problem with what helps: a button that fixes it, and the way to the control. */
export function ProblemItem({ problem }: { problem: Problem }) {
  const { chooseSharedFile, editAsText, fix, openDialog, showProblem } = useActions();
  const { level, title, why, code = [], field, places, help, file } = problem;
  const titleId = useId();
  const isBlock = level === "block";
  const left = code.length - MOST_LINES;
  // Every problem has buttons with the same names, so they say which problem they are about.
  const helping = { kind: isBlock ? "line" : undefined, "aria-describedby": titleId } as const;
  return (
    <li className={cx("iss", level)}>
      <Icon name={isBlock ? "stop" : "warn"} size={20} />
      <div>
        <b id={titleId}>{title}</b>
        {code.length > 0 && <code>{code.slice(0, MOST_LINES).join("\n")}</code>}
        {left > 0 && <p>And {plural(left, "more line", "more lines")}.</p>}
        <p>{why}</p>
      </div>
      <span>
        {problem.fix && (
          <Button {...helping} onClick={() => fix(problem)}>
            {problem.fix.label}
          </Button>
        )}
        {help === "add-map" && (
          <Button aria-describedby={titleId} onClick={() => openDialog({ type: "add-maps" })}>
            Add map
          </Button>
        )}
        {help === "add-file" && file !== undefined && (
          <Button {...helping} onClick={() => chooseSharedFile(file)}>
            Add the file
          </Button>
        )}
        {help === "edit-text" && (
          <Button {...helping} onClick={() => editAsText(places[0]?.file)}>
            Edit as text
          </Button>
        )}
        {(field !== undefined || places.length > 0) && (
          <Button kind="ghost" aria-describedby={titleId} onClick={() => showProblem(problem)}>
            Show me
          </Button>
        )}
      </span>
    </li>
  );
}
