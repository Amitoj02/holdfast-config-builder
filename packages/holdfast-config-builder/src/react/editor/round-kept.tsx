import { sharedFileOf } from "../../core/read";
import type { KeptLines, Round } from "../../core/types";
import { capital, keptLinesOf, list, plural } from "../../core/words";
import { useActions, useEditor, useHost } from "../state/context";
import { readersOf } from "../state/select";
import { Button, cx, Icon } from "../ui";
import { sayShared } from "./FieldRow";
import { RuleGroup } from "./round-group";

/** The lines of a round that have no control. */
export function KeptRules({ round }: { round: Round }) {
  const config = useEditor((state) => state.config);
  const kept = keptLinesOf(round, config);
  if (kept.length === 0) return null;
  return (
    <RuleGroup id="kept" field="kept" title="Kept from your file" summary={sumUp(kept)}>
      <KeptList kept={kept} />
    </RuleGroup>
  );
}

/** `120 placed objects, 6 timed commands and 2 more`. */
export function sumUp(kept: readonly KeptLines[]): string {
  const labels = kept.map(({ label }) => label);
  return capital(
    labels.length > 3
      ? `${labels.slice(0, 2).join(", ")} and ${labels.length - 2} more`
      : list(labels),
  );
}

/** How many lines are shown as they are written. The config view has all of them. */
const MOST_LINES = 4;

/** One row for each kind of line, with the way to the lines themselves. */
export function KeptList({ kept }: { kept: readonly KeptLines[] }) {
  const { showLines } = useActions();
  const config = useEditor((state) => state.config);
  const { sharedWith } = useHost();
  return (
    <ul className={cx("kept")}>
      {kept.map((lines) => {
        const { id, label, places, shared, code } = lines;
        const shown = hasWordsOfItsOwn(lines) ? [] : code.slice(0, MOST_LINES);
        return (
          <li key={id} className={cx("set")}>
            <div>
              <b>{capital(label)}</b>
              {shown.map((text, index) => (
                <div key={index}>
                  <code>{text}</code>
                </div>
              ))}
              <p className={cx("set-p")}>
                {code.length > shown.length && shown.length > 0 && "These are the first lines. "}
                {sayWhy(lines)}
              </p>
              {shared !== null && (
                <p className={cx("set-s")}>
                  <Icon name="link" size={14} />
                  {sayShared(config, shared, sharedWith?.[shared])}
                </p>
              )}
            </div>
            <Button
              kind="ghost"
              isSmall
              aria-label={`Show in config: ${label}`}
              onClick={() => showLines(places)}
            >
              Show in config
            </Button>
          </li>
        );
      })}
    </ul>
  );
}

/** The words for a known rule say what it does. All other lines are only shown. */
const hasWordsOfItsOwn = ({ kind, isUnknown }: KeptLines) => kind === "rule" && !isUnknown;

function sayWhy({ kind, isUnknown, places }: KeptLines): string {
  const isOne = places.length === 1;
  if (kind === "comment") {
    return isOne ? "A comment. It stays where it is." : "Comments. They stay where they are.";
  }
  const stays = isOne
    ? "It stays exactly as written, in the same place."
    : "They stay exactly as written, in the same place.";
  if (kind === "off") return `Switched off with a # in front. ${stays}`;
  if (isUnknown) return `Not recognised. ${stays}`;
  return `The builder has no control for ${isOne ? "this" : "these"} yet. ${stays}`;
}

/** Which rules come from shared files, and who else gets them. */
export function SharedRules({ round }: { round: Round }) {
  const config = useEditor((state) => state.config);
  const { sharedWith = {} } = useHost();
  const { files } = config.doc;
  const names = round.imports.flatMap((path) => sharedFileOf(files, path)?.name ?? []);
  const shared = [...new Set(names)];
  const [first] = shared;
  if (first === undefined) return null;
  const summary = `From ${first}${shared.length > 1 ? ` and ${shared.length - 1} more` : ""}`;
  return (
    <RuleGroup id="imports" field="imports" title="Shared rules" summary={summary}>
      {shared.map((file) => {
        const lines = config.lines.get(file) ?? [];
        const count = lines.filter(({ kind }) => kind === "setting").length;
        const rounds = readersOf(config, file).map(String);
        const others = sharedWith[file] ?? [];
        return (
          <p key={file} className={cx("hint")}>
            {plural(count, "rule")} in this round {count === 1 ? "comes" : "come"} from{" "}
            <code>{file}</code>
            {rounds.length > 1
              ? `, which rounds ${list(rounds)} use too. When you change one, you choose whether it changes for all of them.`
              : ". No other round of this config uses it."}
            {others.length > 0 &&
              ` ${list(others)} ${others.length === 1 ? "reads" : "read"} it as well.`}
          </p>
        );
      })}
    </RuleGroup>
  );
}
