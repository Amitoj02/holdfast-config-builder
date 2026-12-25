import { createRef } from "react";
import { flushSync } from "react-dom";
import { createRoot } from "react-dom/client";

import { ConfigBuilder } from "./ConfigBuilder";
import type { Mounted } from "./page-props";
import type { ConfigBuilderHandle, ConfigBuilderProps } from "./props";

export type MountedConfigBuilder = Mounted<ConfigBuilderProps>;

/** Puts the editor into an element, for pages that don't use React. */
export function mountConfigBuilder(
  element: Element,
  props: ConfigBuilderProps = {},
): MountedConfigBuilder {
  // The page may have a React of its own, which numbers its ids in the same way.
  const root = createRoot(element, { identifierPrefix: "hcb-" });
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
    getBaseline: (options) => editor().getBaseline(options),
    replaceFiles: (files, options) => editor().replaceFiles(files, options),
    save: () => editor().save(),
    openReview: () => editor().openReview(),
    undo: () => editor().undo(),
    redo: () => editor().redo(),
  };
}
