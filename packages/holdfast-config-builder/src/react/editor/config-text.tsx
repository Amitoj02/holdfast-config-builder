import { useEffect, useMemo, useRef, useState, type CSSProperties, type RefObject } from "react";

import { editText } from "../../core/text-edit";
import { useActions, useEditor } from "../state/context";
import { Button, cx, isTouchScreen } from "../ui";

interface ConfigTextProps {
  /** Where the file was scrolled to, and where it is when typing ends. */
  topRef: RefObject<{ file: string; at: number } | null>;
  /** Asks whether the typed text can be thrown away. */
  isLeaving: boolean;
  onCancel(): void;
  onStay(): void;
  onLeave(): void;
}

/** A file as a text box, for everything that has no control. */
export function ConfigText({ topRef, isLeaving, onCancel, onStay, onLeave }: ConfigTextProps) {
  const { finishText, typeText } = useActions();
  const { config, configView, doc } = useEditor();
  const { file, text } = configView;
  const typed = text?.typed ?? "";
  const [error, setError] = useState<string | null>(null);
  const box = useRef<HTMLTextAreaElement>(null);
  const numbers = useRef<HTMLPreElement>(null);

  const brokenLine = config.broken?.place.file === file ? config.broken.place.line : null;
  useEffect(() => {
    const area = box.current;
    if (!area) return;
    if (brokenLine !== null) return showLine(area, brokenLine);
    const at = topRef.current?.file === file ? topRef.current.at : 0;
    placeCaret(area, Math.round(at / lineHeightOf(area)) || 0);
    if (!isTouchScreen()) area.focus({ preventScroll: true });
    area.scrollTop = at;
  }, [brokenLine, file, topRef]);

  // The button that had the focus is gone with the question.
  useEffect(() => {
    const area = box.current;
    if (isLeaving) return () => area?.focus({ preventScroll: true });
  }, [isLeaving]);

  const count = useMemo(() => typed.split("\n").length, [typed]);
  const allNumbers = useMemo(
    () => Array.from({ length: count }, (_, index) => index + 1).join("\n"),
    [count],
  );

  const finish = () => {
    const result = editText(doc, file, typed);
    if (result.kind !== "refused") return void finishText();
    setError(result.why);
    const line = /^Line (\d+):/.exec(result.why)?.[1];
    if (line !== undefined && box.current) showLine(box.current, Number(line) - 1);
  };

  return (
    <>
      <div className={cx("type")} style={{ "--hcb-digits": String(count).length } as CSSProperties}>
        <pre aria-hidden="true" ref={numbers}>
          {allNumbers}
        </pre>
        <textarea
          ref={box}
          aria-label={`Text of ${file}`}
          value={typed}
          spellCheck={false}
          autoComplete="off"
          autoCapitalize="off"
          autoCorrect="off"
          onChange={(event) => {
            typeText(event.target.value);
            setError(null);
            onStay();
          }}
          onScroll={({ currentTarget: { scrollTop } }) => {
            if (numbers.current) numbers.current.scrollTop = scrollTop;
            topRef.current = { file, at: scrollTop };
          }}
        />
      </div>
      <footer>
        {error && (
          <p className={cx("msg", "bad")} role="alert">
            {error}
          </p>
        )}
        {isLeaving ? (
          <>
            <p role="alert">Throw away what you typed?</p>
            <Button ref={focusIt} onClick={onStay}>
              Keep typing
            </Button>
            <Button onClick={onLeave}>Throw it away</Button>
          </>
        ) : (
          <>
            <Button onClick={onCancel}>Cancel</Button>
            <Button kind="pri" onClick={finish}>
              Done
            </Button>
          </>
        )}
      </footer>
    </>
  );
}

const focusIt = (button: HTMLButtonElement | null) => button?.focus();

function lineHeightOf(area: HTMLTextAreaElement): number {
  return parseFloat(getComputedStyle(area).lineHeight);
}

/** Selects a line, counted from 0. */
function placeCaret(area: HTMLTextAreaElement, line: number, isSelected = false): void {
  const lines = area.value.split("\n");
  const start = lines.slice(0, line).join("\n").length + (line > 0 ? 1 : 0);
  area.setSelectionRange(start, start + (isSelected ? (lines[line]?.length ?? 0) : 0));
}

function showLine(area: HTMLTextAreaElement, line: number): void {
  placeCaret(area, line, true);
  area.focus({ preventScroll: true });
  area.scrollTop = Math.max(0, line - 2) * lineHeightOf(area) || 0;
}
