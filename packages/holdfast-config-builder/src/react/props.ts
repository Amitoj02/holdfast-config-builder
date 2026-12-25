import type { CSSProperties, ReactNode } from "react";

import type { FillElement, PageProps } from "./page-props";

export type { Baseline, ConfigBuilderHandle, EditorState, SavedDraft } from "./page-props";

/** A React node, or a function that fills an element and may return what cleans up after it. */
export type Slot = ReactNode | FillElement;

export interface ConfigBuilderProps extends PageProps<Slot> {
  readonly style?: CSSProperties;
}
