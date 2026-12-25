import { useState, type KeyboardEvent, type ReactNode } from "react";

import type { SimpleServerField } from "../../core/edit/rules";
import type { ServerValues, Value } from "../../core/types";
import { labelOf } from "../../core/words";
import { SERVER_DEFAULTS } from "../../core/write";
import { useActions, useEditor } from "../state/context";
import { Select, Stepper, Switch, TextField, useWaiting, type SelectOption } from "../ui";
import { FieldRow, isShared } from "./FieldRow";

type FieldOf<T> = {
  [F in SimpleServerField]: ServerValues[F] extends T ? F : never;
}[SimpleServerField];

/** Nobody has documented how long a text may be, so this only stops a whole page that was pasted. */
const LONGEST_TEXT = 1_000;

/** Something that the file doesn't say and that still has a control. */
export function asSet<T>(value: T): Value<T> {
  return { state: "set", value, raw: "", places: [], shared: null };
}

interface NumberRowProps {
  field: Exclude<FieldOf<number>, `population_${string}`>;
  note?: string;
  min?: number;
  max?: number;
  step?: number;
  unit?: string;
}

export function NumberRow({ field, note, ...limits }: NumberRowProps) {
  const { setServer } = useActions();
  const value = useEditor(({ config }) => config.server[field]);
  return (
    <FieldRow
      field={field}
      value={value}
      note={note}
      onSetHere={() => setServer(field, SERVER_DEFAULTS[field])}
    >
      {(number, describedBy) => (
        <Stepper
          label={labelOf(field)}
          value={number}
          onChange={(next, isQuick) => setServer(field, next, isQuick)}
          isWaiting={isShared(value)}
          describedBy={describedBy}
          {...limits}
        />
      )}
    </FieldRow>
  );
}

interface SwitchRowProps {
  field: Exclude<FieldOf<boolean>, "frontlines_mode">;
  note?: (isOn: boolean) => string;
  /** Settings that belong to it, below the row. */
  more?: ReactNode;
}

export function SwitchRow({ field, note, more }: SwitchRowProps) {
  const { setServer } = useActions();
  const value = useEditor(({ config }) => config.server[field]);
  return (
    <FieldRow
      field={field}
      value={value}
      note={note}
      more={more}
      onSetHere={() => setServer(field, SERVER_DEFAULTS[field])}
    >
      {(isOn, describedBy) => (
        <Switch
          label={labelOf(field)}
          isOn={isOn}
          onChange={(next) => setServer(field, next)}
          describedBy={describedBy}
        />
      )}
    </FieldRow>
  );
}

interface ChoiceRowProps {
  field: "server_region" | "network_broadcast_mode";
  note?: (choice: string) => string | undefined;
  options: readonly SelectOption[];
  /** What to say next to a value that isn't one of the options. */
  sayOther: string;
  width: number;
}

export function ChoiceRow({ field, note, options, sayOther, width }: ChoiceRowProps) {
  const { setServer } = useActions();
  const value = useEditor(({ config }) => config.server[field]);
  const now = value.state === "set" ? value.value : null;
  const other =
    now !== null && !options.some((option) => option.value === now)
      ? [{ value: now, name: now, off: sayOther }]
      : [];
  const list = (
    <Select<string | null>
      label={labelOf(field)}
      value={now}
      options={[...options, ...other]}
      onChange={(next) => next !== null && setServer(field, next)}
      width={width}
    />
  );
  return (
    // Without a value, people pick one themselves, because no choice is right for every server.
    <FieldRow field={field} value={value} note={note} unset={list} onSetHere={() => {}}>
      {() => list}
    </FieldRow>
  );
}

interface TextRowProps {
  field: "server_name" | "server_welcome_message";
  note?: string;
  placeholder: string;
  /** What to say when the box is empty and the setting can't be. */
  whyNeeded?: string;
}

export function TextRow({ field, note, placeholder, whyNeeded }: TextRowProps) {
  const { setServer, takeBack } = useActions();
  const value = useEditor(({ config }) => config.server[field]);
  const typed = useTypedText({
    text: value.state === "set" ? value.value : "",
    isShared: isShared(value),
    isNeeded: whyNeeded !== undefined,
    onType: (text, isQuick) => setServer(field, text, isQuick),
    onEmpty: () => takeBack(field),
  });
  const box = (describedBy?: string) => (
    <TextField
      label={labelOf(field)}
      placeholder={placeholder}
      maxLength={LONGEST_TEXT}
      aria-describedby={describedBy}
      {...typed}
    />
  );
  return (
    <FieldRow
      field={field}
      value={value}
      note={note}
      problem={typed.value.trim() === "" && whyNeeded}
      isStacked
      unset={box()}
      onSetHere={() => {}}
    >
      {(_, describedBy) => box(describedBy)}
    </FieldRow>
  );
}

interface TypedTextOptions {
  /** What the file says. */
  text: string;
  /** Every edit of a shared file asks a question, so what is typed waits until the box is left. */
  isShared: boolean;
  /** An empty box isn't written. It fills again when it is left. */
  isNeeded?: boolean;
  onType(text: string, isQuick: boolean): void;
  /**
   * The box is empty, and another text may follow. An empty box is only written once it is left,
   * because the line would lose its place when somebody replaces the text.
   */
  onEmpty(): void;
}

/**
 * What a text box shows while somebody types. The file never has a blank at the end of a value, so
 * without this, the blank between two words would be gone before the second one is typed.
 */
export function useTypedText({ text, isShared, isNeeded, onType, onEmpty }: TypedTextOptions) {
  const [draft, setDraft] = useState<string | null>(null);
  const isEmpty = draft?.trim() === "";
  const isWritten = draft?.trim() === text;
  const isWaiting = isShared || isEmpty;
  const isUnwritten = draft !== null && isWaiting && !isWritten && !(isNeeded && isEmpty);
  const finish = () => {
    setDraft(null);
    if (isUnwritten) onType(draft, false);
  };
  useWaiting(isUnwritten ? finish : null);
  return {
    // A text that the file can't have, such as one with a letter it can't write, isn't shown either.
    value: draft !== null && (isWritten || isWaiting) ? draft : text,
    onChange: (typed: string) => {
      setDraft(typed);
      if (isShared) return;
      if (typed.trim() === "") onEmpty();
      else onType(typed, true);
    },
    onBlur: () => {
      // Nobody has left the box when another window comes to the front.
      if (document.hasFocus()) finish();
    },
    onKeyDown: (event: KeyboardEvent) => {
      if (event.key !== "Enter") return;
      // The same key press would otherwise go on to a button of the question that opens now.
      event.preventDefault();
      finish();
    },
  };
}
