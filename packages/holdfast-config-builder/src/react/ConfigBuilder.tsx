import { forwardRef, useImperativeHandle } from "react";

import type { ConfigBuilderHandle, ConfigBuilderProps } from "./props";

/** The editor. It fills the element around it, which needs a position and a height. */
export const ConfigBuilder = forwardRef<ConfigBuilderHandle, ConfigBuilderProps>(
  function ConfigBuilder(props, ref) {
    useImperativeHandle(ref, () => ({
      isDirty: () => false,
      getFiles: () => props.files ?? { entry: "config.txt", files: [] },
      replaceFiles: () => {},
      save: async () => false,
      openReview: () => {},
      undo: () => {},
      redo: () => {},
    }));
    return <section className="hcb">{props.files?.entry}</section>;
  },
);
