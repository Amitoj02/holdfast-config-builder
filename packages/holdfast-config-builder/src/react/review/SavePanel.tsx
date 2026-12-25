import { useEffect, useRef } from "react";

import { useActions, useEditor, useHost } from "../state/context";
import { isDirty } from "../state/select";
import { DRAFT_SAVED } from "../state/store";
import { Button, cx, prefersLessMotion } from "../ui";

/** Hands the files to the page around the editor, which keeps them as a draft. */
export function SavePanel({ mustFix }: { mustFix: number }) {
  const { save } = useActions();
  const { saveTarget } = useHost();
  const state = useEditor();
  const { isSaving, kept, saveError } = state;
  const isUnsaved = isDirty(state);
  const isSaved = kept.how === "saved" && !isUnsaved && !isSaving;
  const isOff = isSaving || !isUnsaved;

  // On a phone the button can be the last thing in sight, and this stands below it.
  const outcome = useRef<HTMLParagraphElement>(null);
  const wasSaving = useRef(false);
  useEffect(() => {
    if (wasSaving.current && !isSaving) {
      const behavior = prefersLessMotion() ? "auto" : "smooth";
      outcome.current?.scrollIntoView({ block: "nearest", behavior });
    }
    wasSaving.current = isSaving;
  }, [isSaving]);
  return (
    <>
      <h3>{saveTarget?.title ?? "Save the draft"}</h3>
      <p>
        {saveTarget?.text ?? "The running server stays as it is until someone puts the draft live."}
      </p>
      {/* A button that is disabled loses the focus. */}
      <Button
        kind="pri"
        isWide
        aria-disabled={isOff}
        onClick={() => {
          if (!isOff) void save();
        }}
      >
        {isSaving ? "Saving" : "Save draft"}
      </Button>
      {mustFix > 0 && isUnsaved && (
        <p className={cx("hint")}>You can save with a problem open and fix it later.</p>
      )}
      <p ref={isSaved ? outcome : null} className={cx("msg")} role="status">
        {isSaved && DRAFT_SAVED}
      </p>
      <p ref={saveError ? outcome : null} className={cx("msg", "bad")} role="alert">
        {saveError}
      </p>
    </>
  );
}
