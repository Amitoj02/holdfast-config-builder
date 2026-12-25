import { useLayoutEffect, useRef, useState, type KeyboardEvent, type RefObject } from "react";

import { list } from "../../core/words";
import { useActions, useEditor, useHost } from "../state/context";
import { readersOf } from "../state/select";
import { Button, cx, IconButton } from "../ui";
import { ConfigLines } from "./config-lines";
import { useSource } from "./config-source";
import { ConfigTabs } from "./config-tabs";
import { ConfigText } from "./config-text";

/** The files next to the settings: what every edit does to them, and a way to type in them. */
export function ConfigView() {
  const { cancelText, closeConfigView, editAsText } = useActions();
  const { config, configView, doc } = useEditor();
  const { file, text } = configView;
  const lines = useSource(doc, file);
  const isMissing = !doc.files.files.some(({ name }) => name === file);

  const boxRef = useRef<HTMLElement>(null);
  useReturnFocus(boxRef);
  /** Where the file was scrolled to, so that typing starts and ends at the same lines. */
  const topRef = useRef<{ file: string; at: number } | null>(null);
  /** What throws the typed text away, once somebody said that this is fine. */
  const [leaving, setLeaving] = useState<"cancel" | "close" | null>(null);

  const leave = (how: "cancel" | "close", isSure = false) => {
    const isTyped = text !== null && text.typed !== text.before;
    if (isTyped && !isSure) return setLeaving(how);
    setLeaving(null);
    if (how === "close") closeConfigView();
    else cancelText();
  };
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key !== "Escape" || text === null) return;
    event.preventDefault();
    if (leaving) setLeaving(null);
    else leave("cancel");
  };

  return (
    <section className={cx("drawer")} aria-label="Config file" ref={boxRef} onKeyDown={onKeyDown}>
      <header>
        <div>
          <h2>{file}</h2>
          <p>
            {text
              ? sayTyping(text.before)
              : isMissing
                ? "Add it to see its rules."
                : config.broken
                  ? "Read-only. Choose Edit as text to change it."
                  : "Read-only. Choose a line to find its setting."}
          </p>
          <SharedNote />
        </div>
        <IconButton
          icon="close"
          label="Close the config"
          kind="ghost"
          onClick={() => leave("close")}
        />
      </header>
      {text ? (
        <ConfigText
          topRef={topRef}
          isLeaving={leaving !== null}
          onCancel={() => leave("cancel")}
          onStay={() => setLeaving(null)}
          onLeave={() => leaving && leave(leaving, true)}
        />
      ) : (
        <>
          <ConfigTabs />
          {isMissing ? (
            <div className={cx("lines")} role="region" aria-label="Config text">
              <p className={cx("none")}>This file isn't here, so its rules are unknown.</p>
            </div>
          ) : (
            <>
              <ConfigLines key={file} lines={lines} topRef={topRef} />
              <footer>
                <Button icon="edit" isWide onClick={() => editAsText()}>
                  Edit as text
                </Button>
              </footer>
            </>
          )}
        </>
      )}
    </section>
  );
}

/** Gives the focus back when the panel goes away while the focus is in it. */
function useReturnFocus(boxRef: RefObject<HTMLElement | null>): void {
  useLayoutEffect(() => {
    const panel = boxRef.current;
    const from = document.activeElement;
    return () => {
      const isInside = panel?.contains(document.activeElement);
      if (isInside && from instanceof HTMLElement) from.focus({ preventScroll: true });
    };
  }, [boxRef]);
}

function sayTyping(text: string): string {
  return text.includes("(hidden-")
    ? "Passwords and webhook values show as (hidden-1). Leave that to keep a value, or type a new one."
    : "Type in the file, then choose Done. You can undo it.";
}

/** Who else reads the file. An edit in its text is for all of them, without a question. */
function SharedNote() {
  const { sharedWith } = useHost();
  const { config, configView, doc } = useEditor();
  const { file } = configView;
  if (file === doc.files.entry) return null;
  const rounds = readersOf(config, file).map(String);
  const others = sharedWith?.[file] ?? [];
  const words = [
    rounds.length > 0 && `Shared by ${rounds.length === 1 ? "round" : "rounds"} ${list(rounds)}.`,
    others.length > 0 && `Also read by ${list(others)}.`,
  ].filter(Boolean);
  return words.length > 0 && <p>{words.join(" ")}</p>;
}
