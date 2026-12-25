import { useState, type KeyboardEvent } from "react";

import type { ButtonProps } from "./Button";
import { cx } from "./cx";
import { Icon, type IconName } from "./Icon";
import { entryForKey } from "./keys";
import { Popover } from "./Popover";

export interface MenuItem {
  readonly name: string;
  readonly about?: string;
  readonly icon?: IconName;
  /** Takes something away. */
  readonly isBad?: boolean;
  readonly isOff?: boolean;
  readonly onPick: () => void;
}

interface MenuProps extends Pick<ButtonProps, "kind" | "isSmall" | "className"> {
  label: string;
  icon?: IconName;
  /** Shows the label on the button, not only the icon. */
  hasText?: boolean;
  items: readonly (MenuItem | false | null | undefined)[];
  width?: number;
}

/** A button that opens a list of actions. */
export function Menu(props: MenuProps) {
  const { label, icon = "more", hasText, items, width = 250, kind, isSmall, className } = props;
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  const close = () => setAnchor(null);

  const move = (event: KeyboardEvent<HTMLElement>) => {
    const entries = [
      ...event.currentTarget.querySelectorAll<HTMLElement>("[role=menuitem]:not(:disabled)"),
    ];
    const index = entries.findIndex((entry) => entry === document.activeElement);
    const next = entryForKey(event.key, index, entries.length);
    if (next === null) return;
    event.preventDefault();
    entries[next]?.focus();
  };

  return (
    <>
      <button
        type="button"
        className={cx("btn", kind, !hasText && "sq", isSmall && "small", className)}
        aria-haspopup="menu"
        aria-expanded={anchor !== null}
        aria-label={hasText ? undefined : label}
        data-tip={hasText ? undefined : label}
        onClick={(event) => setAnchor(anchor ? null : event.currentTarget)}
        onKeyDown={(event) => {
          if (event.key !== "ArrowDown") return;
          event.preventDefault();
          setAnchor(event.currentTarget);
        }}
      >
        <Icon name={icon} />
        {hasText && <span>{label}</span>}
      </button>
      {anchor && (
        <Popover anchor={anchor} onClose={close} width={width} isAtEnd={!hasText}>
          <div role="menu" aria-label={label} onKeyDown={move}>
            {items.map((item) => {
              if (!item) return null;
              return (
                <button
                  key={item.name}
                  type="button"
                  role="menuitem"
                  tabIndex={-1}
                  className={cx("mi", item.isBad && "bad")}
                  disabled={item.isOff}
                  onClick={() => {
                    close();
                    // First, because the action can put the focus somewhere else.
                    anchor.focus({ preventScroll: true });
                    item.onPick();
                  }}
                >
                  {item.icon && <Icon name={item.icon} />}
                  <span>
                    <b>{item.name}</b>
                    {item.about && <small>{item.about}</small>}
                  </span>
                </button>
              );
            })}
          </div>
        </Popover>
      )}
    </>
  );
}
