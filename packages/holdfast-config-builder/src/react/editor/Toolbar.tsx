import type { CSSProperties } from "react";

import { plural } from "../../core/words";
import { useActions, useEditor, useHost } from "../state/context";
import { isDirty } from "../state/select";
import type { Snapshot } from "../state/snapshot";
import type { Host } from "../state/store";
import { Button, cx, finishTyping, Icon } from "../ui";
import { History } from "./History";
import { MoreMenu } from "./MoreMenu";
import { PageSlot } from "./PageSlot";

/** The bar at the top: which config this is, whether it is kept, and what can be done with it. */
export function Toolbar() {
  const { closeConfigView, openConfigView, openDialog, openReview } = useActions();
  const host = useHost();
  const state = useEditor();
  const { isOpen } = state.configView;
  const isNarrow = state.size === "narrow";
  return (
    <header className={cx("bar")}>
      <PageSlot content={host.brand} />
      {host.showName && <ConfigName name={state.doc.name} />}
      <span className={cx("state")} role="status">
        {stateWords(state, host)}
      </span>
      {host.fileActions && !isNarrow && (
        <span className={cx("quiet")}>
          <Button icon="file" kind="ghost" tip="New" onClick={() => openDialog({ type: "new" })}>
            New
          </Button>
          <Button
            icon="open"
            kind="ghost"
            tip="Open .txt"
            onClick={() => openDialog({ type: "open" })}
          >
            Open .txt
          </Button>
        </span>
      )}
      <span className={cx("gap")} />
      <History />
      {isNarrow ? (
        <MoreMenu />
      ) : (
        <Button
          icon="code"
          kind="ghost"
          className={cx("cfg")}
          tip="View config"
          aria-pressed={isOpen}
          onClick={() => (isOpen ? closeConfigView() : openConfigView())}
        >
          View config
        </Button>
      )}
      {state.view !== "review" && !isNarrow && (
        <Button kind="pri" onClick={openReview}>
          {host.finish === "save" ? "Review & save" : "Review & export"}
        </Button>
      )}
    </header>
  );
}

function ConfigName({ name }: { name: string }) {
  const { rename } = useActions();
  // For browsers that can't fit a text box to its text.
  const width = { "--hcb-ch": `${Math.max(6, name.length + 1)}ch` } as CSSProperties;
  return (
    <label className={cx("name")}>
      <input
        aria-label="Config name"
        value={name}
        maxLength={60}
        spellCheck={false}
        autoComplete="off"
        style={width}
        onChange={(event) => rename(event.target.value)}
        onKeyDown={(event) => event.key === "Enter" && finishTyping(event.currentTarget)}
      />
      <Icon name="edit" size={15} />
    </label>
  );
}

/** Whether the edits are kept anywhere else than here. */
function stateWords(state: Snapshot, { finish }: Host): string {
  const { changes, isSaving, kept } = state;
  if (isSaving) return "Saving";
  if (isDirty(state)) {
    if (finish === "save") return "Unsaved changes";
  } else if (kept.how !== "opened") {
    return `${kept.how === "saved" ? "Draft saved" : "Exported"} ${timeOf(kept.at)}`;
  }
  return changes.length > 0 ? `Draft, ${plural(changes.length, "change")}` : "No changes yet";
}

/** `17:57`, whatever the clock of the browser looks like. */
function timeOf(date: Date): string {
  return date.toLocaleTimeString("en", { hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
}
