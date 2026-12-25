/**
 * The editor for pages without React: a function that puts it into an element, and everything from
 * `holdfast-config-builder/core`. The page also needs `holdfast-config-builder/style.css`.
 */
import "./react/styles/index.css";

import { mountConfigBuilder as mount } from "./react/mount";
import type { FillElement, Mounted, PageProps } from "./react/page-props";

export * from "./core";
export type { Baseline, EditorState, SavedDraft } from "./react/page-props";

/** A text, or a function that fills an element and may return what cleans up after it. */
export type Slot = string | FillElement;
export type ConfigBuilderProps = PageProps<Slot>;
export type MountedConfigBuilder = Mounted<ConfigBuilderProps>;

/** Puts the editor into an element, which needs a position and a height. */
export function mountConfigBuilder(
  element: Element,
  props?: ConfigBuilderProps,
): MountedConfigBuilder {
  return mount(element, props);
}
