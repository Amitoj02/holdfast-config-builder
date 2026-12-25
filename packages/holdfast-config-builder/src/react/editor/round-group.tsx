import type { ReactNode } from "react";

import type { Value } from "../../core/types";
import { capital } from "../../core/words";
import { useActions, useEditor } from "../state/context";
import type { Group } from "../state/snapshot";
import { Button, cx, Icon } from "../ui";

interface RuleGroupProps {
  id: Group;
  title: string;
  /** What is in it, for as long as it is closed. */
  summary: string;
  /** For what can be looked up as a whole, such as class limits. */
  field?: "limits" | "kept" | "imports";
  /** For a rule that people add. */
  onRemove?: (() => void) | undefined;
  children: ReactNode;
}

/** A part of the rules that opens and closes. */
export function RuleGroup({ id, title, summary, field, onRemove, children }: RuleGroupProps) {
  const { toggleGroup } = useActions();
  const isOpen = useEditor(({ openGroups }) => openGroups.has(id));
  return (
    <section className={cx("grp", isOpen && "on")} data-field={field}>
      <h3>
        <button type="button" aria-expanded={isOpen} onClick={() => toggleGroup(id)}>
          <Icon name="right" size={16} />
          <b>{title}</b>
          <span>{!isOpen && summary}</span>
        </button>
      </h3>
      {isOpen && (
        <div className={cx("grp-b")}>
          {children}
          {onRemove && (
            <div className={cx("drop")}>
              <Button icon="trash" kind="ghost" isSmall onClick={onRemove}>
                Remove this rule
              </Button>
            </div>
          )}
        </div>
      )}
    </section>
  );
}

/** What a closed group says about its rules, or why there is nothing to say. */
export function summaryOf(
  values: readonly Value<unknown>[],
  parts: readonly (string | false | undefined)[],
): string {
  const said = parts.filter(Boolean).join(", ");
  if (said !== "") return capital(said);
  return values.some(({ state }) => state === "unclear") ? "Unknown" : "Not in this file";
}
