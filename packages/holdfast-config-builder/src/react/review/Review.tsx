import { useEffect, useRef } from "react";

import { plural } from "../../core/words";
import { PageSlot } from "../editor/PageSlot";
import { useActions, useEditor, useHost } from "../state/context";
import { isDirty } from "../state/select";
import type { Snapshot } from "../state/snapshot";
import { Button, cx, Icon } from "../ui";
import { ExportPanel } from "./ExportPanel";
import { Plan } from "./Plan";
import { ProblemItem } from "./ProblemItem";
import { SavePanel } from "./SavePanel";

/** The last look at a config: what is wrong, what players get, what changed, and the way out. */
export function Review() {
  const { leaveReview } = useActions();
  const { baseline, changesTitle, finish, reviewActions } = useHost();
  const state = useEditor();
  const { changes, doc, problems } = state;
  const mustFix = problems.filter(({ level }) => level === "block");
  const worthALook = problems.filter(({ level }) => level === "warn");
  const isSaving = finish === "save";

  const title = useRef<HTMLHeadingElement>(null);
  useEffect(() => title.current?.focus({ preventScroll: true }), []);
  // The button that fixed a problem is gone with it. From the heading, the next one isn't far.
  useEffect(() => {
    if (document.activeElement === document.body) title.current?.focus({ preventScroll: true });
    // oxlint-disable-next-line react/exhaustive-effect-dependencies -- the focus is only lost with a problem
  }, [problems]);

  return (
    <div className={cx("rev")}>
      <div className={cx("rev-h")}>
        <Button icon="left" kind="ghost" onClick={leaveReview}>
          Back to editing
        </Button>
        <h2 tabIndex={-1} ref={title}>
          {isSaving ? "Review and save" : "Review and export"}
        </h2>
      </div>
      <div className={cx("rev-g")}>
        <div className={cx("rev-m", "rev-1")}>
          <div>
            <p className={cx("verdict", mustFix.length > 0 && "bad")}>
              <Icon name={mustFix.length > 0 ? "stop" : "check"} size={22} />
              <b>{verdictOf(mustFix.length, isSaving, isDirty(state))}</b>
            </p>
            {problems.length === 0 && <p className={cx("hint")}>No problems found.</p>}
          </div>
          <Problems title="Must fix" problems={mustFix} />
          <Problems title="Worth a look" problems={worthALook} />
        </div>
        <div className={cx("rev-m", "rev-2")}>
          <Plan />
          <section>
            <h3>{changesTitle ?? "What you changed"}</h3>
            {changes.length > 0 ? (
              <ul className={cx("chg")}>
                {changes.map(({ title, text }) => (
                  <li key={`${title} ${text}`}>
                    <b>{title}</b>
                    <span>{text}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className={cx("hint")}>{nothingYet(doc.isNew, baseline !== undefined)}</p>
            )}
          </section>
        </div>
        <section className={cx("rev-s")} aria-label={isSaving ? "Save" : "Export"}>
          {isSaving ? (
            <SavePanel mustFix={mustFix.length} />
          ) : (
            <ExportPanel mustFix={mustFix.length} />
          )}
          <PageSlot content={reviewActions} />
        </section>
      </div>
    </div>
  );
}

function Problems({ title, problems }: { title: string; problems: Snapshot["problems"] }) {
  if (problems.length === 0) return null;
  return (
    <section>
      <h3>{title}</h3>
      <ul>
        {problems.map((problem) => (
          <ProblemItem key={problem.id} problem={problem} />
        ))}
      </ul>
    </section>
  );
}

function verdictOf(mustFix: number, isSaving: boolean, isUnsaved: boolean): string {
  if (mustFix === 0) {
    return !isSaving ? "Ready to export" : isUnsaved ? "Ready to save" : "Nothing to save";
  }
  return `${plural(mustFix, "problem")} to fix ${isSaving ? "before this can go live" : "before you export"}`;
}

function nothingYet(isNew: boolean, hasBaseline: boolean): string {
  if (hasBaseline) return "Nothing yet. Every line is as it was.";
  return `Nothing yet. This is ${isNew ? "the starting point" : "the file as you opened it"}.`;
}
