import { cx } from "./cx";
import { Icon } from "./Icon";

/** The square with a check mark in it. The control around it says whether it is on. */
export function Box({ isOn }: { isOn: boolean }) {
  return (
    <span className={cx("box", isOn && "on")} aria-hidden="true">
      {isOn && <Icon name="check" size={14} />}
    </span>
  );
}
