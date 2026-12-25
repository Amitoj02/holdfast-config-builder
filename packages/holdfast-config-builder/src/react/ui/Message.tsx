import { useEffect, useRef, useState, type ReactNode } from "react";

import { cx } from "./cx";
import { Icon } from "./Icon";

interface MessageProps {
  children: ReactNode;
  /** Shows "Undo". */
  onUndo?(): void;
  onClose(): void;
  /** How long it stays, in milliseconds. It waits while someone points at it or is in it. */
  time?: number;
  /** Its time runs on in the meantime. */
  isHidden?: boolean;
}

/** What just happened, at the bottom of the editor. Give each one a `key`, so its time starts new. */
export function Message(props: MessageProps) {
  const { children, onUndo, onClose, time = 6_000, isHidden } = props;
  const [isHeld, setIsHeld] = useState(false);
  const close = useRef(onClose);
  useEffect(() => {
    close.current = onClose;
  });
  useEffect(() => {
    if (isHeld) return;
    const timer = setTimeout(() => close.current(), time);
    return () => clearTimeout(timer);
  }, [isHeld, time]);

  return (
    <div
      className={cx("toast")}
      hidden={isHidden}
      onPointerEnter={() => setIsHeld(true)}
      onPointerLeave={() => setIsHeld(false)}
      onFocus={() => setIsHeld(true)}
      onBlur={() => setIsHeld(false)}
    >
      <span>{children}</span>
      {onUndo && (
        <button
          type="button"
          onClick={() => {
            onClose();
            onUndo();
          }}
        >
          Undo
        </button>
      )}
      <button type="button" className={cx("x")} aria-label="Dismiss" onClick={onClose}>
        <Icon name="close" size={16} />
      </button>
    </div>
  );
}
