import {
  memo,
  useCallback,
  useEffect,
  useRef,
  type CSSProperties,
  type KeyboardEvent,
  type RefObject,
} from "react";

import { SERVER_FIELDS } from "../../core/fields";
import type { Config, Place, RoundField, SourceLine } from "../../core/types";
import { useActions, useEditor, useStore } from "../state/context";
import { hasControl, readersOf } from "../state/select";
import type { Snapshot, Target } from "../state/snapshot";
import { cx, Icon, prefersLessMotion } from "../ui";
import { rowOf } from "./round-rows";

/** An edit only draws the parts again that it changes. */
const LINES_IN_PART = 50;
/** From this many lines on, the browser only draws the parts that are in sight. */
const LONG = 500;

interface ConfigLinesProps {
  lines: readonly SourceLine[];
  /** Where a file was scrolled to last. */
  topRef: RefObject<{ file: string; at: number } | null>;
}

/** The lines of one file. Those that have a control lead to it. */
export function ConfigLines({ lines, topRef }: ConfigLinesProps) {
  const { goTo } = useActions();
  const store = useStore();
  const { config, configView, selected, view } = useEditor();
  const { file, lit } = configView;
  const round = view === "round" ? selected : null;
  const number = config.rounds.find(({ id }) => id === round)?.number;
  const boxRef = useRef<HTMLDivElement>(null);
  useFollow(boxRef, { lines, lit, round, place: `${round} ${number}` }, file, topRef);

  const pick = useCallback(
    (line: SourceLine) => {
      if (!line.field) return;
      const { config } = store.get();
      const round = line.round ?? readerOf(store.get(), line.field);
      const own = config.rounds.find(({ id }) => id === round);
      const target = own ? rowOf(own, line.field as RoundField) : serverRowOf(config, line.field);
      goTo({ target, ...(round !== undefined && { round }) });
    },
    [store, goTo],
  );

  const parts: (readonly SourceLine[])[] = [];
  for (let at = 0; at < lines.length; at += LINES_IN_PART) {
    parts.push(lines.slice(at, at + LINES_IN_PART));
  }
  const sizes = {
    "--hcb-columns": lines.reduce(
      (most, line) => Math.max(most, line.text.length + noteOf(line).length),
      0,
    ),
    "--hcb-digits": String(lines.length).length,
  } as CSSProperties;
  return (
    <div
      className={cx("lines")}
      role="region"
      aria-label="Config text"
      tabIndex={0}
      ref={boxRef}
      onScroll={(event) => {
        topRef.current = { file, at: event.currentTarget.scrollTop };
      }}
      onKeyDown={moveFocus}
    >
      {lines.length === 0 && <p className={cx("none")}>This file is empty.</p>}
      <div className={cx("src", lines.length >= LONG && "long")} style={sizes}>
        {parts.map((part, at) => (
          <Part
            key={at}
            lines={part}
            round={part.some((line) => line.round === round) ? round : null}
            lit={litIn(part, lit, file)}
            // Until the rounds can be told apart, there are no controls that a line could lead to.
            onPick={config.broken ? null : pick}
          />
        ))}
      </div>
    </div>
  );
}

interface PartProps {
  lines: readonly SourceLine[];
  /** The selected round, if some of its lines are here. */
  round: string | null;
  /** The numbers of the lines that somebody asked to see. */
  lit: string;
  onPick: ((line: SourceLine) => void) | null;
}

const Part = memo(
  function Part({ lines, round, lit, onPick }: PartProps) {
    const numbers = lit.split(" ");
    return (
      <div className={cx("src-p")} style={{ "--hcb-count": lines.length } as CSSProperties}>
        {lines.map((line) => {
          const { number, text, kind, valueAt, valueEnd } = line;
          const note = noteOf(line);
          const className = cx(
            "ln",
            round !== null && line.round === round && "in",
            numbers.includes(String(number)) && "lit",
            line.isChanged && "chg",
            kind === "comment" && "com",
            (kind === "start" || kind === "end") && "mrk",
            line.isUnknown && "unk",
          );
          const content = (
            <>
              <i>{number}</i>
              <span>
                {text.slice(0, valueAt)}
                {valueEnd > valueAt && (
                  <span className={cx("v")}>{text.slice(valueAt, valueEnd)}</span>
                )}
                {text.slice(valueEnd) || (text === "" && " ")}
                {note && (
                  <>
                    {" "}
                    <em>
                      {line.isSecret && <Icon name="lock" size={12} />}
                      {note}
                    </em>
                  </>
                )}
              </span>
            </>
          );
          // With its text in the key, a line that changes twice lights up twice.
          const key = `${number} ${text}`;
          return line.field && onPick ? (
            <button
              type="button"
              className={className}
              key={key}
              // The arrow keys move between the lines. Hundreds of stops would be in the way.
              tabIndex={-1}
              onClick={() => onPick(line)}
            >
              {content}
            </button>
          ) : (
            <div className={className} key={key}>
              {content}
            </div>
          );
        })}
      </div>
    );
  },
  (a, b) =>
    a.round === b.round &&
    a.lit === b.lit &&
    a.onPick === b.onPick &&
    a.lines.length === b.lines.length &&
    a.lines.every((line, at) => isSame(line, b.lines[at]!)),
);

function isSame(a: SourceLine, b: SourceLine): boolean {
  const names = Object.keys(a) as (keyof SourceLine)[];
  return names.length === Object.keys(b).length && names.every((name) => a[name] === b[name]);
}

function noteOf({ isSecret, isUnknown }: SourceLine): string {
  if (isSecret) return "hidden";
  return isUnknown ? "kept as written" : "";
}

function litIn(part: readonly SourceLine[], lit: readonly Place[], file: string): string {
  const numbers = lit.filter((place) => place.file === file).map(({ line }) => line + 1);
  return numbers
    .filter((number) => number >= part[0]!.number && number <= part.at(-1)!.number)
    .join(" ");
}

/** While nobody votes, the settings of the vote are under the switch that starts it. */
const serverRowOf = (config: Config, field: Target): Target =>
  hasControl(field, config) ? field : "map_voting_enabled";

/** The round that a line of a shared file leads to. Undefined for the settings of the server. */
function readerOf({ config, configView, selected }: Snapshot, field: Target): string | undefined {
  if (configView.file === config.doc.files.entry) return undefined;
  if (SERVER_FIELDS.some(({ id }) => id === field)) return undefined;
  const readers = readersOf(config, configView.file).map((number) => config.rounds[number - 1]!.id);
  return readers.find((id) => id === selected) ?? readers[0];
}

/** The arrow keys go from one line that has a control to the next. */
function moveFocus(event: KeyboardEvent<HTMLDivElement>): void {
  const step = event.key === "ArrowDown" ? 1 : event.key === "ArrowUp" ? -1 : 0;
  if (step === 0 || event.altKey || event.ctrlKey || event.metaKey) return;
  const box = event.currentTarget;
  const lines = [...box.querySelectorAll("button")];
  const at = lines.findIndex((line) => line === document.activeElement);
  const edge = box.getBoundingClientRect().top;
  const next =
    at < 0 ? lines.find((line) => line.getBoundingClientRect().top >= edge) : lines[at + step];
  if (!next) return;
  event.preventDefault();
  next.focus();
}

interface Shown {
  readonly lines: readonly SourceLine[];
  /** Lines that somebody asked to see. */
  readonly lit: readonly Place[];
  /** The selected round, and where it is. */
  readonly round: string | null;
  readonly place: string;
}

/** Keeps in sight what somebody asked to see, the selected round, and what an edit changed. */
function useFollow(
  boxRef: RefObject<HTMLDivElement | null>,
  { lines, lit, round, place }: Shown,
  file: string,
  topRef: RefObject<{ file: string; at: number } | null>,
): void {
  const shown = useRef<Shown | null>(null);
  // Strict mode mounts everything twice, and the second time has to start from nothing as well.
  useEffect(
    () => () => {
      shown.current = null;
    },
    [],
  );
  useEffect(() => {
    const view = boxRef.current;
    if (!view) return;
    const before = shown.current;
    shown.current = { lines, lit, round, place };
    if (!before && lit.length === 0 && topRef.current?.file === file) {
      view.scrollTop = topRef.current.at;
      return;
    }

    const isAsked = lit.length > 0 && lit !== before?.lit;
    const isMoved = place !== before?.place;
    const at = isAsked
      ? lit.find((place) => place.file === file)?.line
      : lines.findIndex((line) => (isMoved ? line.round === round : line.isChanged));
    const line = view.querySelectorAll<HTMLElement>(".hcb-ln")[at ?? -1];
    if (!line) return;
    const from = line.getBoundingClientRect().top - view.getBoundingClientRect().top;
    const isInSight = from >= 0 && from <= view.clientHeight - 60;
    if (isAsked || isMoved || !isInSight) {
      view.scrollTo({
        top: Math.max(0, view.scrollTop + from - 40),
        // Somebody who just opened the file hasn't seen another place that this could start from.
        behavior: before && !prefersLessMotion() ? "smooth" : "auto",
      });
    }
    if (isAsked) (line.matches("button") ? line : view).focus({ preventScroll: true });
  }, [boxRef, lines, lit, round, place, file, topRef]);
}
