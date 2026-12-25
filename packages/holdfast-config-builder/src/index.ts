/**
 * The editor as a React component, a function that puts it on any other page, and everything from
 * `holdfast-config-builder/core`. The page also needs `holdfast-config-builder/style.css`.
 */
import "./react/styles/index.css";

export * from "./core";
export { ConfigBuilder } from "./react/ConfigBuilder";
export { mountConfigBuilder, type MountedConfigBuilder } from "./react/mount";
export type {
  Baseline,
  ConfigBuilderHandle,
  ConfigBuilderProps,
  EditorState,
  SavedDraft,
  Slot,
} from "./react/props";
