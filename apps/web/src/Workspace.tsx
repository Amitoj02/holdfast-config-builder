import { ConfigBuilder, type ConfigBuilderHandle } from "holdfast-config-builder";
import { useEffect, useRef, useState, useSyncExternalStore, type RefObject } from "react";

import { About } from "./About";
import { Brand } from "./Brand";
import { hasHiddenParts } from "./draft";
import { DraftKeeper } from "./draft-keeper";
import { mapImage } from "./map-image";
import { Notice } from "./Notice";

/** The editor over the whole page, with the draft of this device in it. */
export function Workspace({ onStartAgain }: { onStartAgain(): void }) {
  const [keeper] = useState(() => new DraftKeeper());
  const trouble = useSyncExternalStore(keeper.subscribe, keeper.trouble);
  const [isAboutOpen, setIsAboutOpen] = useState(false);
  const editor = useRef<ConfigBuilderHandle>(null);
  const draft = keeper.found;
  useEffect(() => writeWhatIsTyped(editor), []);
  useEffect(() => keeper.watch(), [keeper]);
  useEffect(keepPageOnDrop, []);

  return (
    <main className="page">
      {draft?.lostSecrets && (
        <Notice>
          Your draft is back. The passwords and webhooks in Server settings are never kept, so type
          them again before you download.
          {hasHiddenParts(draft) && " Where another line had one of them, it now says (hidden)."}
        </Notice>
      )}
      {trouble === "not-kept" && (
        <Notice>
          This browser can't keep your draft. Download your config before you close the page.
        </Notice>
      )}
      {trouble === "other-tab" && (
        <Notice
          actions={
            <>
              <button type="button" onClick={onStartAgain}>
                Open the other one
              </button>
              <button type="button" onClick={() => keeper.keepThisTab()}>
                Keep this one
              </button>
            </>
          }
        >
          Your draft was changed in another tab. Only one of them can be kept.
        </Notice>
      )}
      <div className="editor">
        <ConfigBuilder
          ref={editor}
          files={draft?.files}
          baseline={draft?.baseline}
          name={draft?.name}
          showName
          fileActions
          finish="export"
          brand={<Brand onPress={() => setIsAboutOpen(true)} />}
          reviewActions={
            <button type="button" className="about-link" onClick={() => setIsAboutOpen(true)}>
              About this tool
            </button>
          }
          mapImage={mapImage}
          onChange={(state) => {
            if (editor.current) keeper.update(state, editor.current);
          }}
        />
      </div>
      {isAboutOpen && (
        <About
          hasDraft={keeper.hasDraft()}
          onThrowAway={() => {
            keeper.throwAway();
            onStartAgain();
          }}
          onClose={() => setIsAboutOpen(false)}
        />
      )}
    </main>
  );
}

/**
 * Nobody leaves a box before a page goes. What waits in one is written here, before the draft is
 * kept. Safari on a phone has no `beforeunload`, and Firefox forgets what is stored in the
 * `pagehide` of a tab that closes.
 */
function writeWhatIsTyped(editor: RefObject<ConfigBuilderHandle | null>): () => void {
  const write = () => void editor.current?.getFiles();
  window.addEventListener("beforeunload", write);
  window.addEventListener("pagehide", write);
  return () => {
    window.removeEventListener("beforeunload", write);
    window.removeEventListener("pagehide", write);
  };
}

/** A file that misses the editor would open in the place of the page, and typed passwords would be gone. */
function keepPageOnDrop(): () => void {
  const refuse = (event: DragEvent) => {
    if (event.defaultPrevented || !event.dataTransfer?.types.includes("Files")) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = "none";
  };
  window.addEventListener("dragover", refuse);
  window.addEventListener("drop", refuse);
  return () => {
    window.removeEventListener("dragover", refuse);
    window.removeEventListener("drop", refuse);
  };
}
