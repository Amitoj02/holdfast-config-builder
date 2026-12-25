import { titleOf } from "../../core/edit/change";
import { SHOWN_ROUND_FIELDS, SHOWN_SERVER_FIELDS } from "../../core/fields";
import { readConfig, valueOf } from "../../core/read";
import { coverOf } from "../../core/secrets";
import type { Config, Field, Round, Value } from "../../core/types";
import {
  capital,
  coveredName,
  labelOf,
  list,
  plural,
  sayCovered,
  sideDoes,
  type Cover,
} from "../../core/words";
import { useActions, useEditor, useHost, useRoundImage } from "../state/context";
import type { SharedQuestion } from "../state/snapshot";
import { cx, Dialog, Icon, MapPicture } from "../ui";

/** Asks whether an edit changes a shared file, or only the round or the config that is edited. */
export function SharedChange({ question }: { question: SharedQuestion }) {
  const { files, rounds, after, options } = question;
  const { answer, closeDialog } = useActions();
  const { sharedWith } = useHost();
  const imageOf = useRoundImage();
  const config = useEditor((state) => state.config);

  const own = config.rounds.find(({ id }) => id === options.round);
  const names = list(files);
  const what = options.field === undefined ? names : labelOf(options.field);
  const isForMany = rounds.length > 1;
  const lines = files.flatMap((file) => config.lines.get(file) ?? []);
  const rules = lines.filter(({ kind }) => kind === "setting").length;
  const who = own ? `Round ${own.number}` : "This config";
  const others = [...new Set(files.flatMap((file) => sharedWith?.[file] ?? []))];
  const theFile = files.length === 1 ? "the shared file" : "the shared files";

  return (
    <Dialog
      title={
        isForMany
          ? `${what} is shared by ${plural(rounds.length, "round")}`
          : `${what} comes from ${files.length === 1 ? "a shared file" : "shared files"}`
      }
      subtitle={`It comes from ${names}.`}
      onClose={closeDialog}
    >
      {after &&
        changesIn(config, readConfig(after), own).map(({ label, now, next }) => (
          <p className={cx("ch", "big")} key={label}>
            {now === next ? (
              `${label} changes`
            ) : (
              <>
                {label}: {now} <Icon name="right" size={15} /> <b>{next}</b>
              </>
            )}
          </p>
        ))}
      {isForMany && (
        <ul className={cx("who-l")}>
          {config.rounds
            .filter(({ number }) => rounds.includes(number))
            .map((round) => (
              <li key={round.id} className={cx(round === own && "me")}>
                <MapPicture image={imageOf(round)} />
                <span>
                  <b>
                    {round.number}. {capital(titleOf(config, round))}
                  </b>
                  <small>
                    {round === own ? "The round you are editing" : sayAbout(round, coverOf(config))}
                  </small>
                </span>
              </li>
            ))}
        </ul>
      )}
      <div className={cx("ways")}>
        <button type="button" data-first onClick={() => answer("everywhere")}>
          <b>
            {isForMany
              ? `Change it in all ${plural(rounds.length, "round")}`
              : `Change it in ${theFile}`}
          </b>
          <small>
            Updates {names}.
            {others.length > 0 &&
              ` ${list(others)} ${others.length === 1 ? "reads" : "read"} it too, so it changes there as well.`}
          </small>
        </button>
        <button type="button" onClick={() => answer("here")}>
          <b>Change it in {own ? `round ${own.number}` : "this config"} only</b>
          <small>
            {who} stops using {theFile} and gets its own copy of the{" "}
            {plural(rules, own ? "rule" : "setting")}.
          </small>
        </button>
      </div>
    </Dialog>
  );
}

function sayAbout({ values }: Round, cover: Cover): string {
  const attacking = valueOf(values.faction_attacking);
  const defending = valueOf(values.faction_defending);
  if (attacking !== undefined && defending !== undefined) {
    return `${sideDoes(attacking, "attack", cover)}, ${sideDoes(defending, "defend", cover)}`;
  }
  const mode = valueOf(values.game_mode);
  return mode === undefined ? "Unknown mode" : coveredName("mode", mode, cover);
}

interface FieldChange {
  readonly label: string;
  readonly now: string;
  readonly next: string;
}

/** What the edit does to the round, or to the server settings when it isn't about a round. */
function changesIn(before: Config, after: Config, own: Round | undefined): readonly FieldChange[] {
  const changed = after.rounds.find(({ id }) => id === own?.id);
  const pairs: (readonly [Field, Value<unknown>, Value<unknown>])[] =
    own && changed
      ? SHOWN_ROUND_FIELDS.map(({ id }) => [id, own.values[id], changed.values[id]])
      : SHOWN_SERVER_FIELDS.map(({ id }) => [id, before.server[id], after.server[id]]);
  const cover = coverOf(before);
  return pairs
    .filter(([, now, next]) => plain(now) !== plain(next))
    .map(([field, now, next]) => ({
      label: labelOf(field),
      now: sayNow(field, now, before, cover),
      next: sayNow(field, next, after, cover),
    }));
}

/** Without where it stands, because lines move when others are added. */
function plain(value: Value<unknown>): string {
  return JSON.stringify([value.state, valueOf(value)], (key, part) =>
    key === "place" ? undefined : part,
  );
}

function sayNow(field: Field, value: Value<unknown>, config: Config, cover: Cover): string {
  if (value.state === "set") return sayCovered(field, value.value, config, cover);
  return value.state === "unset" ? "not set" : "unknown";
}
