import { useEffect, useRef, useState } from "react";

import type { ChosenFiles } from "../state/chosen-files";
import { useActions, useStore } from "../state/context";
import { filesFor, hasRounds } from "../state/sort-files";
import type { EditorStore } from "../state/store";
import { cx, Icon } from "../ui";
import { readDrop } from "./dropped-files";
import { takeFiles } from "./take-files";

/** Takes files that are dropped anywhere on the editor. */
export function DropFiles() {
  const store = useStore();
  const actions = useActions();
  const [isOver, setIsOver] = useState(false);
  const spot = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const root = spot.current?.closest<HTMLElement>(".hcb");
    if (!root) return;
    const take = (chosen: ChosenFiles) => {
      const wanted = filesFor(store.get().config.missing, chosen.files);
      if (wanted.length > 0 && !chosen.files.some(hasRounds)) wanted.forEach(actions.addSharedFile);
      else takeFiles(actions, chosen);
    };
    // A round that is dragged in the list is not a file.
    const hasFiles = ({ dataTransfer }: DragEvent) => dataTransfer?.types.includes("Files");
    const over = (event: DragEvent) => {
      if (!hasFiles(event)) return;
      event.preventDefault();
      setIsOver(true);
    };
    const leave = ({ relatedTarget }: DragEvent) => {
      if (!root.contains(relatedTarget as Node | null)) setIsOver(false);
    };
    const drop = async (event: DragEvent) => {
      if (!event.dataTransfer || !hasFiles(event)) return;
      event.preventDefault();
      setIsOver(false);
      const files = readDrop(event.dataTransfer);
      // The files take the place of the config, so what is typed for a shared one is settled first.
      if (!store.finishBox()) await whenAnswered(store);
      take(await files);
    };
    root.addEventListener("dragover", over);
    root.addEventListener("dragleave", leave);
    root.addEventListener("drop", drop);
    return () => {
      root.removeEventListener("dragover", over);
      root.removeEventListener("dragleave", leave);
      root.removeEventListener("drop", drop);
    };
  }, [store, actions]);

  return (
    <div className={cx("dropzone")} ref={spot} hidden={!isOver}>
      <p>
        <Icon name="open" size={26} />
        Drop a config here, with its shared files
      </p>
    </div>
  );
}

/** Waits until the question about a shared file is answered or closed. */
function whenAnswered(store: EditorStore): Promise<void> {
  return new Promise((resolve) => {
    const stop = store.subscribe(() => {
      if (store.get().dialog?.type === "shared") return;
      stop();
      resolve();
    });
  });
}
