import {
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  type KeyboardEvent,
  type ReactNode,
} from "react";

import { cx } from "./cx";
import { IconButton } from "./IconButton";
import { isTouchScreen } from "./keys";
import { FOCUSABLE } from "./Popover";
import { useScrollStop } from "./scroll-stop";

interface DialogProps {
  title: string;
  /** A sentence below the title. */
  subtitle?: ReactNode;
  onClose(): void;
  /** Stands between the title and the close button, such as a search field. */
  head?: ReactNode;
  /** The buttons at the bottom, with a text before them if there is one. */
  footer?: ReactNode;
  className?: string;
  children: ReactNode;
}

/** For each editor, what had the focus before a dialog opened. The next dialog can take its place. */
const origins = new WeakMap<Element, HTMLElement>();

/**
 * A dialog over the editor. What has `data-first` in it gets the focus when it opens. Afterwards the
 * focus goes back to where it was.
 */
export function Dialog(props: DialogProps) {
  const { title, subtitle, onClose, head, footer, className, children } = props;
  const box = useRef<HTMLDivElement>(null);
  const body = useRef<HTMLDivElement>(null);
  const titleId = useId();
  const subtitleId = useId();
  const stop = useScrollStop(body, { "aria-labelledby": titleId });

  useLayoutEffect(() => {
    const root = box.current?.closest(".hcb");
    const from = document.activeElement;
    const isOutside = from !== document.body && !box.current?.contains(from);
    if (root && from instanceof HTMLElement && isOutside) origins.set(root, from);

    const isTouch = isTouchScreen();
    const marked = box.current?.querySelector<HTMLElement>("[data-first]");
    const first = marked && !(isTouch && marked instanceof HTMLInputElement) ? marked : null;
    const other = isTouch ? null : body.current?.querySelector<HTMLElement>(FOCUSABLE);
    (first ?? other ?? box.current)?.focus({ preventScroll: true });
  }, []);
  useEffect(() => {
    const root = box.current?.closest(".hcb");
    return () => {
      // After the change, because what is behind a dialog can't have the focus while it is open.
      // Another dialog that took its place has the focus now, and gives it back later.
      if (!root || document.activeElement !== document.body) return;
      origins.get(root)?.focus({ preventScroll: true });
      origins.delete(root);
    };
  }, []);

  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key === "Escape") {
      event.stopPropagation();
      event.preventDefault();
      onClose();
    }
    if (event.key !== "Tab" || !box.current?.contains(event.target as Node)) return;
    const stops = box.current.querySelectorAll<HTMLElement>(FOCUSABLE);
    const first = stops[0];
    const last = stops[stops.length - 1];
    const active = document.activeElement;
    if (event.shiftKey && (active === first || active === box.current)) {
      event.preventDefault();
      last?.focus();
    } else if (!event.shiftKey && active === last) {
      event.preventDefault();
      first?.focus();
    }
  };

  return (
    <div
      className={cx("shade")}
      onPointerDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        ref={box}
        className={cx("modal", className)}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={subtitle ? subtitleId : undefined}
        tabIndex={-1}
        onKeyDown={onKeyDown}
      >
        <header className={cx("md-h")}>
          <div>
            <h2 id={titleId}>{title}</h2>
            {subtitle && <p id={subtitleId}>{subtitle}</p>}
          </div>
          {head}
          <IconButton icon="close" label="Close" kind="ghost" onClick={onClose} />
        </header>
        <div className={cx("md-b")} ref={body} {...stop}>
          {children}
        </div>
        {footer && <footer className={cx("md-f")}>{footer}</footer>}
      </div>
    </div>
  );
}
