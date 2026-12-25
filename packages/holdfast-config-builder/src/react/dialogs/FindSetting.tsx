import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent } from "react";

import { useActions, useEditor } from "../state/context";
import { roundOf } from "../state/select";
import { cx, Dialog, SearchField } from "../ui";
import { findOptions, type FindOption } from "./find-options";

/** Finds a setting by the words that people use for it, and leads to its control. */
export function FindSetting() {
  const { closeDialog, goTo, openDialog, select } = useActions();
  const config = useEditor((state) => state.config);
  const round = useEditor((state) => roundOf(state));
  const [text, setText] = useState("");
  const [at, setAt] = useState(0);
  const listId = useId();
  const listBox = useRef<HTMLUListElement>(null);

  const options = useMemo(() => findOptions(text, config, round), [text, config, round]);
  const last = options.length - 1;
  const current = Math.min(at, last);

  useEffect(() => {
    listBox.current?.children[current]?.scrollIntoView({ block: "nearest" });
  }, [current]);

  const go = (option: FindOption | undefined) => {
    if (!option || option.isOff) return;
    const { to } = option;
    if (to.kind === "control") goTo(to);
    else if (to.kind === "new-map") openDialog({ type: "add-maps", search: to.search });
    else {
      select(to.round);
      closeDialog();
    }
  };
  const pressKey = (event: KeyboardEvent) => {
    if (event.key === "ArrowDown") setAt(Math.min(last, current + 1));
    else if (event.key === "ArrowUp") setAt(Math.max(0, current - 1));
    else if (event.key === "Enter") go(options[current]);
    else return;
    event.preventDefault();
  };

  return (
    <Dialog className={cx("finder")} title="Find a setting" onClose={closeDialog}>
      <SearchField
        label="Search by name or config key"
        placeholder="Respawn, swap sides, spawn_immunity_timer"
        isFirst
        role="combobox"
        aria-expanded
        aria-controls={listId}
        aria-activedescendant={options.length > 0 ? `${listId}-${current}` : undefined}
        value={text}
        onChange={(next) => {
          setText(next);
          setAt(0);
        }}
        onKeyDown={pressKey}
      />
      <ul id={listId} role="listbox" ref={listBox} aria-label="Settings">
        {options.map((option, index) => (
          <li
            key={option.id}
            id={`${listId}-${index}`}
            role="option"
            aria-selected={index === current}
            aria-disabled={option.isOff}
            className={cx(index === current && "on", option.isOff && "off")}
            onPointerMove={() => setAt(index)}
            onClick={() => go(option)}
          >
            <span>
              <b>{option.name}</b>
              <code>{option.code}</code>
            </span>
            <span>
              <span>{option.about}</span>
              <small>{option.where}</small>
            </span>
          </li>
        ))}
      </ul>
      {options.length === 0 && <p className={cx("none")}>No setting matches “{text.trim()}”.</p>}
    </Dialog>
  );
}
