import { createRef } from "react";
import { flushSync } from "react-dom";
import { createRoot } from "react-dom/client";

import { ConfigBuilder } from "./ConfigBuilder";
import type { ConfigBuilderHandle, ConfigBuilderProps } from "./props";

export interface MountedConfigBuilder extends ConfigBuilderHandle {
  /** Changes some of the settings and keeps the others. */
  update(props: Partial<ConfigBuilderProps>): void;
  /** Removes the editor from the page. */
  unmount(): void;
}

/** Puts the editor into an element, for pages that don't use React. */
export function mountConfigBuilder(
  element: Element,
  props: ConfigBuilderProps = {},
): MountedConfigBuilder {
  const root = createRoot(element);
  const ref = createRef<ConfigBuilderHandle>();
  let current = props;
  const draw = () => flushSync(() => root.render(<ConfigBuilder {...current} ref={ref} />));
  const editor = () => {
    if (!ref.current) throw new Error("The editor was removed from the page.");
    return ref.current;
  };
  draw();
  return {
    update: (changes) => {
      current = { ...current, ...changes };
      draw();
    },
    unmount: () => root.unmount(),
    isDirty: () => ref.current?.isDirty() ?? false,
    getFiles: (options) => editor().getFiles(options),
    replaceFiles: (files, options) => editor().replaceFiles(files, options),
    save: () => editor().save(),
    openReview: () => editor().openReview(),
    undo: () => editor().undo(),
    redo: () => editor().redo(),
  };
}
