import { forwardRef, type ButtonHTMLAttributes } from "react";

import { cx } from "./cx";
import { Icon, type IconName } from "./Icon";

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  icon?: IconName;
  /** `pri`: the main button. `ghost`: without a frame. `line`: the one that helps with a problem. */
  kind?: "pri" | "ghost" | "line";
  isSmall?: boolean;
  isWide?: boolean;
  /** A short text that appears next to the button. */
  tip?: string;
}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { icon, kind, isSmall, isWide, tip, className, children, ...rest },
  ref,
) {
  return (
    <button
      ref={ref}
      type="button"
      className={cx("btn", kind, isSmall && "small", isWide && "wide", className)}
      data-tip={tip}
      {...rest}
    >
      {icon && <Icon name={icon} />}
      <span>{children}</span>
    </button>
  );
});
