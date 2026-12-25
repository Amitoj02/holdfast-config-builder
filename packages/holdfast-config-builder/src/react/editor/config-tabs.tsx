import type { KeyboardEvent } from "react";

import { useActions, useEditor } from "../state/context";
import { changedFiles } from "../state/select";
import { cx } from "../ui";

/** One tab for each file of the config, also for those that are missing. */
export function ConfigTabs() {
  const { openConfigView } = useActions();
  const state = useEditor();
  const { config, configView, doc } = state;
  const changed = changedFiles(state).map(({ name }) => name);
  const names = [...doc.files.files.map(({ name }) => name), ...config.missing];
  if (names.length === 1) return null;

  const onKeyDown = (event: KeyboardEvent<HTMLElement>) => {
    const step = event.key === "ArrowRight" ? 1 : event.key === "ArrowLeft" ? -1 : 0;
    if (step === 0) return;
    const at = (names.indexOf(configView.file) + step + names.length) % names.length;
    event.preventDefault();
    openConfigView(names[at]);
    event.currentTarget.querySelectorAll<HTMLElement>("[role=tab]")[at]?.focus();
  };
  return (
    <div className={cx("tabs")} role="tablist" aria-label="Files" onKeyDown={onKeyDown}>
      {names.map((name) => {
        const isShown = name === configView.file;
        return (
          <button
            type="button"
            role="tab"
            aria-selected={isShown}
            tabIndex={isShown ? 0 : -1}
            key={name}
            onClick={() => openConfigView(name)}
          >
            {name}
            {config.missing.includes(name) && " (missing)"}
            {changed.includes(name) && (
              <span className={cx("dot")} data-tip="Changed">
                <span className={cx("sr")}>, changed</span>
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}
