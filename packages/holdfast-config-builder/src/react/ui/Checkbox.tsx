import type { ReactNode } from "react";

import { Box } from "./Box";
import { cx } from "./cx";

interface CheckboxProps {
  isOn: boolean;
  onChange(isOn: boolean): void;
  /** Stands before the text, such as the picture of a map. */
  picture?: ReactNode;
  disabled?: boolean;
  children: ReactNode;
}

/** A line of a list that can be chosen. */
export function Checkbox({ isOn, onChange, picture, disabled, children }: CheckboxProps) {
  return (
    <label className={cx("tick", picture != null && "pics", disabled && "off")}>
      <input
        type="checkbox"
        checked={isOn}
        disabled={disabled}
        onChange={(event) => onChange(event.target.checked)}
      />
      <Box isOn={isOn} />
      <span className={cx("tick-t")}>
        {picture}
        {children}
      </span>
    </label>
  );
}
