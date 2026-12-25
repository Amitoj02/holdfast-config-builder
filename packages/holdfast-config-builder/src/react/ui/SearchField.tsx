import { useId, useRef, type InputHTMLAttributes } from "react";

import { cx } from "./cx";
import { Icon } from "./Icon";

interface SearchFieldProps extends Omit<
  InputHTMLAttributes<HTMLInputElement>,
  "value" | "onChange" | "type" | "className"
> {
  label: string;
  value: string;
  onChange(value: string): void;
  /** Gets the focus when the dialog around it opens, except on a touch screen. */
  isFirst?: boolean;
}

export function SearchField({ label, value, onChange, isFirst, ...rest }: SearchFieldProps) {
  const id = useId();
  const box = useRef<HTMLInputElement>(null);
  return (
    <div className={cx("find")}>
      <label htmlFor={id}>
        <Icon name="search" />
      </label>
      <input
        id={id}
        ref={box}
        type="search"
        data-first={isFirst || undefined}
        aria-label={label}
        autoComplete="off"
        spellCheck={false}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        {...rest}
      />
      {/* Not every browser has one of its own. The Tab key skips it, as it does there. */}
      {value !== "" && (
        <button
          type="button"
          aria-label="Clear search"
          tabIndex={-1}
          onClick={() => {
            onChange("");
            box.current?.focus();
          }}
        >
          <Icon name="close" />
        </button>
      )}
    </div>
  );
}
