import type { ReactNode } from "react";

import { cx } from "./cx";
import { Icon, type IconName } from "./Icon";

interface NoteProps {
  kind?: "info" | "bad" | "good";
  title: ReactNode;
  /** One or two sentences below the title. */
  children?: ReactNode;
  /** A button at its end. */
  action?: ReactNode;
  /** The name that "Show me" finds it by. */
  "data-field"?: string;
}

const ICON_OF: Record<NonNullable<NoteProps["kind"]>, IconName> = {
  info: "info",
  bad: "stop",
  good: "check",
};

/** Something to know before going on, in a frame. */
export function Note({ kind = "info", title, children, action, ...rest }: NoteProps) {
  return (
    <div className={cx("note", kind !== "info" && kind)} {...rest}>
      <Icon name={ICON_OF[kind]} />
      <div>
        <b>{title}</b>
        {children && <p>{children}</p>}
      </div>
      {action}
    </div>
  );
}
