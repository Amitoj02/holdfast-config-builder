import { useEffect, useId, useRef, type ReactNode } from "react";

import { whyLocked } from "../../core/edit/locked";
import { ROUND_FIELDS, SERVER_FIELDS } from "../../core/fields";
import type { Config, Field, Value } from "../../core/types";
import { labelOf, list } from "../../core/words";
import { nameWithoutFolders } from "../download";
import { useActions, useEditor, useHost } from "../state/context";
import { readersOf } from "../state/select";
import { Button, cx, FOCUSABLE, Icon, isTouchScreen } from "../ui";

interface FieldRowProps<T> {
  field: Field;
  value: Value<T>;
  /** Writes the usual value, for a setting that nothing sets. */
  onSetHere(): void;
  /** What stands there instead of the button for that, such as a list to pick from. */
  unset?: ReactNode;
  label?: string;
  /** What the value means, in a sentence. */
  note?: string | undefined | ((value: T) => string | undefined);
  /** What is wrong with the value. */
  problem?: string | false | undefined;
  /** The control stands below the words, as wide as the row. */
  isStacked?: boolean;
  /** The row goes on with `more`, over its whole width. */
  isWide?: boolean;
  /** The setting that this one belongs to. The row stands below it and says what is different. */
  parent?: Value<unknown>;
  /** What belongs to the setting, below the row. */
  more?: ReactNode;
  /** The control. `describedBy` is the id of the text that explains the value. */
  children(value: T, describedBy: string | undefined): ReactNode;
}

/**
 * One setting with its name, a sentence about it and its control. When the file doesn't set it, or
 * nobody can say what it is, the row says so instead and never shows a value.
 */
export function FieldRow<T>(props: FieldRowProps<T>) {
  const { field, value, onSetHere, unset, label = labelOf(field), note, more, children } = props;
  const { isStacked, isWide, parent } = props;
  const id = useId();
  const config = useEditor((state) => state.config);
  const { replacedAtStart = [] } = useHost();
  const isSet = value.state === "set";
  const [row, startHere] = useFocusOnceSet(isSet);

  const problem = isSet && props.problem;
  const said = isSet
    ? typeof note === "function"
      ? note(value.value)
      : note
    : value.state === "unset"
      ? "This file does not set it."
      : whyLocked(config, field, value);
  const describedBy = problem ? `${id}-problem` : said ? `${id}-note` : undefined;
  const isReplaced = settingsOf(field).some((setting) => replacedAtStart.includes(setting));
  const isLikeParent =
    isSet && parent !== undefined && parent.state === "set" && parent.shared === value.shared;

  const className = cx(
    "set",
    isStacked && "stack",
    isWide && "wide",
    problem && "bad",
    !isSet && "none",
  );
  return (
    <div className={parent ? cx("sub") : className} data-field={field} ref={row}>
      <div className={cx("set-t")}>
        <span className={parent ? undefined : cx("set-n")}>{label}</span>
        {said && (
          <span className={cx("set-p")} id={`${id}-note`}>
            {said}
          </span>
        )}
        {isReplaced && <span className={cx("set-p")}>Your host replaces this at every start.</span>}
        {!isLikeParent && <SharedBy value={value} />}
        {problem && (
          <span className={cx("set-b")} id={`${id}-problem`}>
            <Icon name="stop" size={14} />
            {problem}
          </span>
        )}
        <ShowLines value={value} />
      </div>
      <div>
        {value.state === "set" ? (
          children(value.value, describedBy)
        ) : value.state === "unset" ? (
          (unset ?? (
            <Button
              isSmall
              aria-label={`Set it here: ${label}`}
              onClick={() => startHere(onSetHere)}
            >
              Set it here
            </Button>
          ))
        ) : (
          <span className={cx("unk")}>
            <Icon name="lock" size={15} />
            Unknown
          </span>
        )}
      </div>
      {more}
    </div>
  );
}

/** "Set it here" goes away once it is pressed, so the focus moves on to the control in its place. */
function useFocusOnceSet(isSet: boolean) {
  const row = useRef<HTMLDivElement>(null);
  const isPressed = useRef(false);
  useEffect(() => {
    if (!isSet || !isPressed.current) return;
    isPressed.current = false;
    const input = isTouchScreen() ? null : row.current?.querySelector<HTMLElement>("input");
    const control = input ?? row.current?.querySelector<HTMLElement>(FOCUSABLE);
    control?.focus({ preventScroll: true });
  }, [isSet]);
  const start = (onSetHere: () => void) => {
    isPressed.current = true;
    onSetHere();
  };
  return [row, start] as const;
}

function settingsOf(field: Field): readonly string[] {
  return [...ROUND_FIELDS, ...SERVER_FIELDS].find(({ id }) => id === field)?.settings ?? [];
}

/** Whether a value stands in a shared file, so that every change of it asks a question. */
export function isShared(value: Value<unknown>): boolean {
  return value.state === "set" && value.shared !== null;
}

/** Who else gets a value, when it stands in a shared file. */
export function SharedBy({ value }: { value: Value<unknown> }) {
  const config = useEditor((state) => state.config);
  const { sharedWith } = useHost();
  if (value.state !== "set" || value.shared === null) return null;
  return (
    <span className={cx("set-s")}>
      <Icon name="link" size={14} />
      <span>{sayShared(config, value.shared, sharedWith?.[value.shared])}</span>
    </span>
  );
}

/** `Shared by rounds 3 and 4 in event-rules.txt`. `others`: other configs that read the file. */
export function sayShared(config: Config, file: string, others: readonly string[] = []): ReactNode {
  const rounds = readersOf(config, file);
  const which = rounds.length === 1 ? "round" : "rounds";
  const who =
    rounds.length > 0
      ? `Shared by ${which} ${list(rounds.map(String))} in`
      : others.length > 0
        ? `Shared with ${list(others)} in`
        : "Comes from";
  return (
    <>
      {who} <span className={cx("fname")}>{nameWithoutFolders(file)}</span>
    </>
  );
}

/** Leads to the lines that nobody can be sure about. */
export function ShowLines({ value }: { value: Value<unknown> }) {
  const { showLines } = useActions();
  if (value.state !== "unclear") return null;
  const { places } = value;
  const which = places.length === 1 ? "the line" : places.length === 2 ? "both lines" : "the lines";
  return (
    <button type="button" className={cx("lnk")} onClick={() => showLines(places)}>
      Show {which}
    </button>
  );
}
