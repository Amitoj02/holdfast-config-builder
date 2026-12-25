import { cx } from "./cx";

interface SwitchProps {
  /** The name of the setting. */
  label: string;
  isOn: boolean;
  onChange(isOn: boolean): void;
  /** The words next to it, for on and for off. */
  words?: readonly [string, string];
  /** The id of a text that explains it. */
  describedBy?: string;
}

export function Switch(props: SwitchProps) {
  const { label, isOn, onChange, words = ["On", "Off"], describedBy } = props;
  return (
    <button
      type="button"
      className={cx("tog")}
      role="switch"
      aria-checked={isOn}
      aria-label={label}
      aria-describedby={describedBy}
      onClick={() => onChange(!isOn)}
    >
      <span className={cx("tog-w")} aria-hidden="true">
        {isOn ? words[0] : words[1]}
      </span>
      <span className={cx("tog-k")} aria-hidden="true" />
    </button>
  );
}
