import { useState, type ReactNode } from "react";

interface NoticeProps {
  children: ReactNode;
  /** The buttons that answer it. Without them, it can be closed. */
  actions?: ReactNode;
}

/** One line above the editor. */
export function Notice({ children, actions }: NoticeProps) {
  const [isOpen, setIsOpen] = useState(true);
  if (!isOpen) return null;
  return (
    <div className="notice" role="status">
      <p>{children}</p>
      <div className="notice-actions">
        {actions ?? (
          <button type="button" onClick={() => setIsOpen(false)}>
            Close
          </button>
        )}
      </div>
    </div>
  );
}
