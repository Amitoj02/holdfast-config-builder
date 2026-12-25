import { forwardRef } from "react";

import type { ButtonProps } from "./Button";
import { cx } from "./cx";
import { Icon, type IconName } from "./Icon";

export interface IconButtonProps extends Omit<ButtonProps, "children" | "isWide" | "aria-label"> {
  icon: IconName;
  /** What it does. Screen readers say it, and it appears next to the button. */
  label: string;
}

/** A square button that only shows an icon. */
export const IconButton = forwardRef<HTMLButtonElement, IconButtonProps>(function IconButton(
  { icon, label, kind, isSmall, tip = label, className, ...rest },
  ref,
) {
  return (
    <button
      ref={ref}
      type="button"
      className={cx("btn", kind, "sq", isSmall && "small", className)}
      aria-label={label}
      data-tip={tip}
      {...rest}
    >
      <Icon name={icon} />
    </button>
  );
});
