import type { ReactNode } from "react";

import { cx } from "./cx";
import { Icon, type IconName } from "./Icon";

interface BadgeProps {
  icon?: IconName;
  /** Says that something has to be fixed. */
  isBad?: boolean;
  children: ReactNode;
}

/** A few words with an icon, such as `Fix` or `50 or more`. */
export function Badge({ icon, isBad, children }: BadgeProps) {
  return (
    <span className={cx("tag", isBad && "bad")}>
      {icon && <Icon name={icon} size={14} />}
      <span>{children}</span>
    </span>
  );
}
