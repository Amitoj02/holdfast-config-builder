import { useEffect, useRef, useState } from "react";

/** Set when the page is built. The link to the source is left out without it. */
const REPOSITORY: string | undefined = import.meta.env.VITE_REPOSITORY_URL;

interface AboutProps {
  hasDraft: boolean;
  onThrowAway(): void;
  onClose(): void;
}

export function About({ hasDraft, onThrowAway, onClose }: AboutProps) {
  const dialog = useRef<HTMLDialogElement>(null);
  const close = useRef<HTMLButtonElement>(null);
  const [isAsking, setIsAsking] = useState(false);
  useEffect(() => {
    dialog.current?.showModal();
    // The first button in it throws the draft away.
    close.current?.focus();
  }, []);

  return (
    <dialog ref={dialog} className="about" aria-labelledby="about-title" onClose={onClose}>
      <h2 id="about-title">Holdfast Config Builder</h2>
      <p>
        This is an unofficial tool for hosts of Holdfast: Nations At War. The makers of the game
        have nothing to do with it.
      </p>
      <p>
        Your draft stays in this browser and is sent nowhere. The passwords and webhooks in Server
        settings are never kept. A password that only stands in a note can't be recognised, so look
        through a copy before you share it.
      </p>
      {hasDraft && !isAsking && (
        <button type="button" onClick={() => setIsAsking(true)}>
          Throw the draft away
        </button>
      )}
      {isAsking && (
        <div role="group" aria-labelledby="about-question">
          <p id="about-question">
            The draft leaves this browser and the sample opens. You can't undo this.
          </p>
          <div className="about-actions">
            {/* The button that was pressed is gone, so the focus moves to the safe answer. */}
            <button type="button" autoFocus onClick={() => setIsAsking(false)}>
              Keep it
            </button>
            <button type="button" onClick={onThrowAway}>
              Throw it away
            </button>
          </div>
        </div>
      )}
      <footer>
        {REPOSITORY && (
          <a href={REPOSITORY} target="_blank" rel="noreferrer">
            Source code
          </a>
        )}
        {import.meta.env.PROD && (
          <a href="./licenses.txt" target="_blank" rel="noreferrer">
            Licenses
          </a>
        )}
        <button type="button" ref={close} onClick={() => dialog.current?.close()}>
          Close
        </button>
      </footer>
    </dialog>
  );
}
