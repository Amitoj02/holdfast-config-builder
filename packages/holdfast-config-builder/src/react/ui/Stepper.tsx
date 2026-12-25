import { useEffect, useRef, useState, type CSSProperties, type MouseEvent } from "react";
import { flushSync } from "react-dom";

import { Box } from "./Box";
import { cx } from "./cx";
import { Icon } from "./Icon";
import { finishTyping, isUndo } from "./keys";
import { useWaiting } from "./waiting";

/** How long a button is held before it repeats, and how long each repeat takes, in milliseconds. */
const HOLD_DELAY = 420;
const REPEAT_TIME = 70;

interface StepperProps {
  label: string;
  value: number;
  /** `isQuick`: typed or stepped, so that several in a row can count as one edit. */
  onChange(value: number, isQuick: boolean): void;
  /** Minus and plus stop here. A higher number can still be typed, and `isBad` marks it then. */
  max?: number;
  min?: number;
  /** Minus and plus go to the next multiple of it. */
  step?: number;
  /** The words before and after the number: `Every`, `seconds`. */
  prefix?: string;
  unit?: string;
  /** A value with a meaning of its own, such as no time limit. `back`: the number after it. */
  none?: { readonly value: number; readonly name: string; readonly back: number };
  isBad?: boolean;
  /**
   * What is typed waits until the box is left, because every change asks a question or moves other
   * numbers.
   */
  isWaiting?: boolean;
  /** The id of the text that explains the number, or what is wrong with it. */
  describedBy?: string;
}

/** A number with minus and plus, which can also be typed. */
export function Stepper(props: StepperProps) {
  const { label, value, onChange, min = 0, max = 99_999, step = 1, prefix, unit, none } = props;
  const { isBad = false, isWaiting = false, describedBy } = props;
  const isNone = none?.value === value;
  // What is being typed, which may be empty or too low for a moment. It is for one value, so that an
  // undo in the middle of it shows the number that came back.
  const [draft, setDraft] = useState<{ text: string; value: number } | null>(null);
  const typed = draft?.value === value ? draft.text : null;
  const isWritten = typed === null || (typed !== "" && Number(typed) === value);
  const isUnwritten = isWaiting && !!typed && !isWritten && Number(typed) >= min;
  const isFresh = useRef(false);
  const [lastNumber, setLastNumber] = useState(isNone ? none.back : value);
  if (!isNone && value !== lastNumber) setLastNumber(value);

  const go = (direction: 1 | -1) => {
    const now = isWaiting && typed ? Number(typed) : value;
    const next =
      direction > 0 ? (Math.floor(now / step) + 1) * step : (Math.ceil(now / step) - 1) * step;
    const limited = Math.max(min, Math.min(max, next));
    setDraft(null);
    // From a typed number above the limit, plus would go down.
    if ((limited - now) * direction > 0) onChange(limited, true);
  };

  const type = (text: string) => {
    const digits = text.replace(/\D/g, "").slice(0, 5);
    const isReady = !isWaiting && digits !== "" && Number(digits) >= min;
    setDraft({ text: digits, value: isReady ? Number(digits) : value });
    if (isReady) onChange(Number(digits), true);
  };

  const finish = () => {
    setDraft(null);
    if (isUnwritten) onChange(Number(typed), false);
  };
  useWaiting(isUnwritten ? finish : null);

  const shown = typed ?? String(value);
  const width: CSSProperties = { width: `${Math.max(2, shown.length) + 1.6}ch` };
  const name = label.toLowerCase();
  return (
    <div className={cx("num", isBad && "bad")} role="group" aria-label={label}>
      {!isNone && (
        <>
          {prefix && <span className={cx("num-p")}>{prefix}</span>}
          <span className={cx("num-b")}>
            <StepButton label={`Less ${name}`} isOff={value <= min} onStep={() => go(-1)} isLess />
            <input
              inputMode="numeric"
              autoComplete="off"
              aria-label={unit ? `${label}, ${unit}` : label}
              aria-invalid={isBad}
              aria-describedby={describedBy}
              value={shown}
              style={width}
              onChange={(event) => type(event.target.value)}
              onBlur={() => {
                // Nobody has left the box when another window comes to the front.
                if (document.hasFocus()) finish();
              }}
              onFocus={(event) => {
                // Coming back from another window, the next key goes on with half a number.
                if (typed !== null) return;
                isFresh.current = true;
                event.target.select();
              }}
              onMouseUp={(event) => {
                // The end of the click that gave it the focus would take the selection away in Safari.
                if (isFresh.current) event.preventDefault();
                isFresh.current = false;
              }}
              onKeyDown={(event) => {
                if (event.key === "ArrowUp" || event.key === "ArrowDown") {
                  event.preventDefault();
                  go(event.key === "ArrowUp" ? 1 : -1);
                }
                if (event.key === "Enter") {
                  event.preventDefault();
                  // The box shows its number before that is selected.
                  flushSync(finish);
                  finishTyping(event.currentTarget);
                }
                // The history of the editor doesn't have what isn't written yet.
                if (!isWritten && isUndo(event)) {
                  event.preventDefault();
                  flushSync(() => setDraft(null));
                  event.currentTarget.select();
                }
              }}
            />
            <StepButton label={`More ${name}`} isOff={value >= max} onStep={() => go(1)} />
          </span>
          {unit && <span className={cx("num-u")}>{unit}</span>}
        </>
      )}
      {none && (
        <button
          type="button"
          className={cx("num-n", isNone && "on")}
          aria-pressed={isNone}
          onClick={() => {
            setDraft(null);
            onChange(isNone ? lastNumber : none.value, false);
          }}
        >
          <Box isOn={isNone} />
          {none.name}
        </button>
      )}
    </div>
  );
}

interface StepButtonProps {
  label: string;
  /** At the limit. The button keeps the focus, so that the keyboard doesn't lose its place. */
  isOff: boolean;
  isLess?: boolean;
  onStep(): void;
}

/** Goes one step for a click, and keeps going while it is held. */
function StepButton({ label, isOff, isLess, onStep }: StepButtonProps) {
  const button = useRef<HTMLButtonElement>(null);
  const latest = useRef({ isOff, onStep });
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const hasRepeated = useRef(false);
  useEffect(() => {
    latest.current = { isOff, onStep };
  });

  const stop = () => {
    clearTimeout(timer.current);
    window.removeEventListener("pointerup", stop);
    window.removeEventListener("pointercancel", stop);
    window.removeEventListener("blur", stop);
  };
  const stopLatest = useRef(stop);
  useEffect(() => () => stopLatest.current(), []);

  const repeat = () => {
    // A step can open a question, which leaves everything behind it inert.
    if (latest.current.isOff || button.current?.closest("[inert]")) return stop();
    hasRepeated.current = true;
    latest.current.onStep();
    timer.current = setTimeout(repeat, REPEAT_TIME);
  };
  const hold = () => {
    stop();
    hasRepeated.current = false;
    stopLatest.current = stop;
    timer.current = setTimeout(repeat, HOLD_DELAY);
    window.addEventListener("pointerup", stop);
    window.addEventListener("pointercancel", stop);
    window.addEventListener("blur", stop);
  };
  const click = (event: MouseEvent) => {
    // The click that ends a long press is not one more step. A click from the keyboard has no detail.
    const isEndOfHold = hasRepeated.current && event.detail > 0;
    hasRepeated.current = false;
    if (!isOff && !isEndOfHold) onStep();
  };

  return (
    <button
      ref={button}
      type="button"
      aria-label={label}
      aria-disabled={isOff}
      onPointerDown={(event) => {
        if (event.button === 0) hold();
      }}
      onPointerLeave={stop}
      onContextMenu={(event) => {
        // A long press on a touch screen opens a menu otherwise.
        if (timer.current !== undefined) event.preventDefault();
      }}
      onClick={click}
    >
      <Icon name={isLess ? "minus" : "plus"} size={16} />
    </button>
  );
}
