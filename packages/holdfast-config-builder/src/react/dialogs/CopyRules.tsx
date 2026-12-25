import { useMemo, useRef, useState } from "react";

import { COPYABLE_RULES, planCopy, type CopyableRule, type CopyPlan } from "../../core/edit/rounds";
import { valueOf } from "../../core/read";
import type { Config, Round } from "../../core/types";
import { capital, isUsed, nameOf, plural, say, sideDoes } from "../../core/words";
import { useActions, useEditor, useRoundImage } from "../state/context";
import { mapNameOf } from "../state/select";
import { Button, Checkbox, cx, Dialog, Icon, MapPicture, useScrollStop } from "../ui";

/** Copies rules of one round to others, and says first what that changes. */
export function CopyRules({ from }: { from: Round }) {
  const { closeDialog, copyRules } = useActions();
  const imageOf = useRoundImage();
  const doc = useEditor((state) => state.doc);
  const config = useEditor((state) => state.config);
  const [rules, setRules] = useState<readonly string[]>([]);
  const [targets, setTargets] = useState<readonly string[]>([]);
  // Without a shared file, there may be no rule that can be chosen.
  const rulesBox = useRef<HTMLDivElement>(null);
  const stop = useScrollStop(rulesBox, { "aria-label": "Rules" });

  const offered = useMemo(() => rulesOf(from, config), [from, config]);
  const others = config.rounds.filter(({ id }) => id !== from.id);
  const isAll = targets.length === others.length;
  const isChosen = rules.length > 0 && targets.length > 0;
  const plans = useMemo(
    () => (isChosen ? planCopy(doc, from.id, rules, targets) : []),
    [doc, from, rules, targets, isChosen],
  );
  const changing = plans.filter(({ changes }) => changes.length > 0).map(({ round }) => round);
  const total = plans.reduce((sum, { changes }) => sum + changes.length, 0);

  return (
    <Dialog
      className={cx("copy")}
      title={`Copy rules from round ${from.number}`}
      subtitle={`${capital(mapNameOf(from))}. Choose the rules and the rounds, then check what would change.`}
      onClose={closeDialog}
      footer={
        <>
          <p>
            {!isChosen
              ? "Choose at least one rule and one round."
              : total > 0
                ? `${plural(total, "change")} in ${plural(changing.length, "round")}. One undo reverses all of it.`
                : plans.some(({ leftAlone }) => leftAlone.length > 0)
                  ? "Nothing would change."
                  : "Those rounds already match."}
          </p>
          <Button
            kind="pri"
            disabled={total === 0}
            onClick={() => copyRules(from.id, rules, changing)}
          >
            {total > 0 ? `Copy to ${plural(changing.length, "round")}` : "Copy rules"}
          </Button>
        </>
      }
    >
      <div className={cx("cp")}>
        <div className={cx("cp-c")} role="group" aria-label="Rules">
          <p className={cx("cp-h")}>Rules</p>
          <div className={cx("cp-l")} ref={rulesBox} {...stop}>
            {offered.map(({ id, label, words, isClear }) => (
              <Checkbox
                key={id}
                isOn={rules.includes(id)}
                disabled={!isClear}
                onChange={() => setRules(toggled(rules, id))}
              >
                <b>{label}</b>
                <small>{words}</small>
              </Checkbox>
            ))}
          </div>
        </div>
        <div className={cx("cp-c")} role="group" aria-label="Rounds">
          <p className={cx("cp-h")}>
            Rounds{" "}
            <button
              type="button"
              className={cx("lnk")}
              onClick={() => setTargets(isAll ? [] : others.map(({ id }) => id))}
            >
              {isAll ? "Clear" : "Choose all"}
            </button>
          </p>
          <div className={cx("cp-l")}>
            {others.map((round) => (
              <Checkbox
                key={round.id}
                isOn={targets.includes(round.id)}
                onChange={() => setTargets(toggled(targets, round.id))}
                picture={<MapPicture image={imageOf(round)} />}
              >
                <span>
                  <b>{titleOf(round)}</b>
                  <small>{nameOf("mode", valueOf(round.values.game_mode) ?? "Unknown mode")}</small>
                </span>
              </Checkbox>
            ))}
          </div>
        </div>
      </div>
      {isChosen && (
        <>
          <h3>What would change</h3>
          <ul className={cx("chg")}>
            {plans.map((plan) => (
              <Changes
                key={plan.round}
                plan={plan}
                round={others.find(({ id }) => id === plan.round)!}
              />
            ))}
          </ul>
        </>
      )}
    </Dialog>
  );
}

function Changes({ plan, round }: { plan: CopyPlan; round: Round }) {
  const { changes, leftAlone } = plan;
  return (
    <li>
      <b>{titleOf(round)}</b>
      <span>
        {changes.map((change) =>
          typeof change === "string" ? (
            <span className={cx("ch")} key={change}>
              {change}
            </span>
          ) : (
            <span className={cx("ch")} key={change[0]}>
              {change[0]}: {change[1]} <Icon name="right" size={13} /> <b>{change[2]}</b>
            </span>
          ),
        )}
        {changes.length === 0 && leftAlone.length === 0 && "Already the same."}
        {leftAlone.map(({ label, why }) => (
          <em key={why}>
            {label} {why}.
          </em>
        ))}
      </span>
    </li>
  );
}

/** `3. Fort Christina`, or `3. Round 3` when nobody can tell its map. */
function titleOf(round: Round): string {
  return `${round.number}. ${capital(mapNameOf(round))}`;
}

function toggled(all: readonly string[], one: string): readonly string[] {
  return all.includes(one) ? all.filter((other) => other !== one) : [...all, one];
}

interface OfferedRule extends CopyableRule {
  readonly words: string;
  /** False when nobody can tell what the round has there. */
  readonly isClear: boolean;
}

/** The rules that a round has and that its mode uses. */
function rulesOf(round: Round, config: Config): readonly OfferedRule[] {
  return COPYABLE_RULES.flatMap((rule): readonly OfferedRule[] => {
    const fields = rule.fields.filter((field) => {
      return round.values[field].state !== "unset" && isUsed(round, field);
    });
    if (fields.length === 0) return [];
    const [field] = fields.filter((field) => round.values[field].state === "set");
    if (field === undefined) return [{ ...rule, words: "Unknown", isClear: false }];
    const value = valueOf<unknown>(round.values[field]);
    const words =
      field === "faction_attacking"
        ? sideDoes(value as string, "attack")
        : capital(say(field, value as never, config));
    return [{ ...rule, words, isClear: true }];
  });
}
