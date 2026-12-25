import { useRef, useState, type KeyboardEvent, type ReactNode } from "react";

import { cx } from "./cx";
import { Icon } from "./Icon";
import { entryForKey } from "./keys";
import { Popover } from "./Popover";

/** Letters typed within this time belong to one word, in milliseconds. */
const TYPING_TIME = 700;

export interface SelectOption<Value extends string | null = string> {
  readonly value: Value;
  readonly name: string;
  readonly about?: string;
  /** Can't be chosen. A text says why. */
  readonly off?: boolean | string;
  /** Stands before the name, such as a flag. */
  readonly icon?: ReactNode;
}

/** A line above the options that follow it. */
export interface SelectHeading {
  readonly heading: string;
}

interface SelectProps<Value extends string | null> {
  label: string;
  value: Value;
  options: readonly (SelectOption<Value> | SelectHeading)[];
  onChange(value: Value): void;
  /** What the button shows instead of the name. It has to name the choice too. */
  face?: ReactNode;
  /** `full`: as wide as its place. `mini`: for the middle of a sentence. */
  size?: "full" | "mini";
  className?: string;
  /** The width of the list. */
  width?: number;
  hasSearch?: boolean;
  disabled?: boolean;
}

const OPTIONS = "[role=option]:not([aria-disabled=true])";

/** A choice from a list. An option can be unavailable, with the reason next to it. */
export function Select<Value extends string | null>(props: SelectProps<Value>) {
  const { label, value, options, onChange, face, size, className, width, hasSearch } = props;
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  const [search, setSearch] = useState("");
  const list = useRef<HTMLDivElement>(null);
  const typed = useRef({ text: "", at: 0 });

  const current = options.find(
    (option): option is SelectOption<Value> => "value" in option && option.value === value,
  );
  const close = () => {
    setAnchor(null);
    setSearch("");
  };
  const choose = (option: SelectOption<Value>) => {
    if (option.off) return;
    typed.current.text = "";
    close();
    anchor?.focus({ preventScroll: true });
    onChange(option.value);
  };

  const pressKey = (event: KeyboardEvent<HTMLElement>) => {
    const entries = [...event.currentTarget.querySelectorAll<HTMLElement>(OPTIONS)];
    const index = entries.findIndex((entry) => entry === document.activeElement);
    const isTyping = typed.current.text !== "" && event.timeStamp - typed.current.at < TYPING_TIME;
    let next = entryForKey(event.key, index, entries.length);
    // A space belongs to a name that is being typed. Otherwise it chooses.
    if (event.key === "Enter" || (event.key === " " && !isTyping)) {
      event.preventDefault();
      entries[index]?.click();
      return;
    }
    if (event.key.length === 1 && !event.ctrlKey && !event.metaKey && !event.altKey) {
      event.preventDefault();
      const text = (isTyping ? typed.current.text : "") + event.key.toLowerCase();
      typed.current = { text, at: event.timeStamp };
      next = entries.findIndex((entry) => entry.dataset["name"]?.startsWith(text));
    }
    if (next === null || next < 0) return;
    event.preventDefault();
    entries[next]?.focus();
  };

  const groups = groupsOf(options, search);
  return (
    <>
      <button
        type="button"
        className={cx("pick", size, className)}
        aria-haspopup="listbox"
        aria-expanded={anchor !== null}
        aria-label={face ? undefined : `${label}: ${current?.name ?? "not set"}`}
        disabled={props.disabled}
        onClick={(event) => (anchor ? close() : setAnchor(event.currentTarget))}
        onKeyDown={(event) => {
          if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
          event.preventDefault();
          setAnchor(event.currentTarget);
        }}
      >
        {face ?? <span className={cx("pick-t")}>{current?.name ?? "Not set"}</span>}
        <Icon name="down" size={16} />
      </button>
      {anchor && (
        <Popover anchor={anchor} onClose={close} width={width}>
          {hasSearch && (
            <div className={cx("pop-q")}>
              <Icon name="search" size={16} />
              <input
                data-first
                type="text"
                placeholder="Search"
                autoComplete="off"
                spellCheck={false}
                aria-label={`Search ${label.toLowerCase()}`}
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key !== "ArrowDown" && event.key !== "Enter") return;
                  event.preventDefault();
                  const first = list.current?.querySelector<HTMLElement>(OPTIONS);
                  if (event.key === "ArrowDown") first?.focus();
                  else if (search) first?.click();
                }}
              />
            </div>
          )}
          <div ref={list} role="listbox" aria-label={label} onKeyDown={pressKey}>
            {groups.map((group, index) => {
              const entries = group.options.map((option) => (
                <Option
                  key={option.value}
                  option={option}
                  isChosen={option.value === value}
                  onChoose={() => choose(option)}
                />
              ));
              if (group.heading === undefined) return entries;
              return (
                <div key={index} role="group" aria-label={group.heading}>
                  <div className={cx("opt-h")} aria-hidden="true">
                    {group.heading}
                  </div>
                  {entries}
                </div>
              );
            })}
          </div>
          {groups.length === 0 && <p className={cx("none")}>Nothing matches “{search}”.</p>}
        </Popover>
      )}
    </>
  );
}

interface OptionProps {
  option: SelectOption<string | null>;
  isChosen: boolean;
  onChoose(): void;
}

function Option({ option, isChosen, onChoose }: OptionProps) {
  const { name, about, off = false, icon } = option;
  const small = typeof off === "string" ? off : about;
  const check = isChosen && <Icon name="check" size={16} />;
  return (
    <div
      role="option"
      className={cx("opt")}
      tabIndex={off === false ? 0 : -1}
      aria-selected={isChosen}
      aria-disabled={off !== false}
      data-name={name.toLowerCase()}
      onClick={onChoose}
    >
      {icon ?? <span className={cx("opt-c")}>{check}</span>}
      <span className={cx("opt-t")}>
        <b>{name}</b>
        {small && <small>{small}</small>}
      </span>
      {icon && check}
    </div>
  );
}

interface Group<Value extends string | null> {
  readonly heading?: string;
  readonly options: SelectOption<Value>[];
}

/** The options below each heading. A search leaves the headings out. */
function groupsOf<Value extends string | null>(
  options: SelectProps<Value>["options"],
  search: string,
): readonly Group<Value>[] {
  const wanted = search.trim().toLowerCase();
  const groups: Group<Value>[] = [{ options: [] }];
  for (const option of options) {
    if ("heading" in option) {
      if (!wanted) groups.push({ heading: option.heading, options: [] });
    } else if (option.name.toLowerCase().includes(wanted)) {
      groups[groups.length - 1]!.options.push(option);
    }
  }
  return groups.filter((group) => group.options.length > 0);
}
