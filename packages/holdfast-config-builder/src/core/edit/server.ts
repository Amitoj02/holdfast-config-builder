import { isSetting, withoutByteOrderMark } from "../lines";
import { readConfig } from "../read";
import { isPlaceholder, type SecretSetting } from "../secrets";
import type { Config, Doc, EditResult, ServerField, ServerValues, SharedChoice } from "../types";
import { rangesOf } from "../words";
import { SERVER_DEFAULTS } from "../write";
import { whyLocked } from "./locked";
import {
  BROKEN,
  indentOf,
  linesBeside,
  modesOf,
  newLines,
  textAt,
  VOTING_MODES,
  withValue,
  type LineChange,
} from "./text";
import { change, doing, refused, removeLines, setValue, trimmed, whyNot } from "./work";

export type SimpleServerField = Exclude<ServerField, SecretSetting>;

/** Changes a setting for the whole server. */
export function setServer<F extends SimpleServerField>(
  doc: Doc,
  field: F,
  value: ServerValues[F],
  shared?: SharedChoice,
): EditResult {
  const config = readConfig(doc);
  if (config.broken) return BROKEN;
  const why = whyLocked(config, field, config.server[field]) ?? whyNot(value);
  if (why !== null) return refused(why);
  const next = trimmed(value);
  if (field === "server_name" && next === "") return refused("The server needs a name.");
  return change(
    doc,
    null,
    shared,
    (config) => {
      const current = config.server[field];
      if (next === "") return current.state === "set" ? removeLines(current.places) : [];
      const changes = setValue(config, null, field, current, next);
      const startsVoting = field === "map_voting_enabled" && next === true && changes.length > 0;
      return startsVoting ? [...changes, ...votingLines(config)] : changes;
    },
    () => doing(config, field, next),
  );
}

const VOTING_SETTINGS = [
  "map_voting_duration",
  "map_voting_max_choices",
  "map_voting_history_count",
  "map_voting_allow_same_map",
] as const;

/** Everything that a vote needs and the file doesn't set. */
function votingLines(config: Config): readonly LineChange[] {
  const { server, serverLines } = config;
  const changes = VOTING_SETTINGS.filter((field) => server[field].state === "unset").map((field) =>
    newLines(config, null, field, [`${field} ${SERVER_DEFAULTS[field]}`]),
  );
  const modes = modesOf(config);
  // An import that is still there is one of a missing file, which may have the list.
  const mayBeListed = serverLines.some(
    ({ content }) => content.kind === "import" || isSetting(content, VOTING_MODES),
  );
  if (mayBeListed || modes === undefined) return changes;
  return [...changes, newLines(config, null, VOTING_MODES, [`${VOTING_MODES} ${modes}`])];
}

/** What a secret is called in a label, which never holds the secret itself. */
const SECRET_LABELS: Readonly<Record<SecretSetting, readonly [set: string, remove: string]>> = {
  server_admin_password: ["set the admin password", "clear the admin password"],
  server_password: ["ask for a join password", "let anyone join"],
  discord_webhook_warning_id: labelsOf("the ID of the warning webhook"),
  discord_webhook_warning_token: labelsOf("the token of the warning webhook"),
  discord_webhook_banmute_id: labelsOf("the ID of the ban and mute webhook"),
  discord_webhook_banmute_token: labelsOf("the token of the ban and mute webhook"),
};

function labelsOf(name: string): readonly [string, string] {
  return [`set ${name}`, `remove ${name}`];
}

/** Types a password or another secret, or takes it away with null. The label never holds it. */
export function setSecret(
  doc: Doc,
  setting: SecretSetting,
  value: string | null,
  shared?: SharedChoice,
): EditResult {
  const config = readConfig(doc);
  if (config.broken) return BROKEN;
  const next = trimmed(value) || null;
  const why = whyLocked(config, setting, config.server[setting]) ?? whyNoSecret(next);
  if (why !== null) return refused(why);
  const label = SECRET_LABELS[setting][next === null ? 1 : 0];
  return change(
    doc,
    null,
    shared,
    (config) => (next === null ? clearSecret(config, setting) : typeSecret(config, setting, next)),
    () => label,
  );
}

function whyNoSecret(value: string | null): string | null {
  if (value === null) return null;
  return /(?:^|[ \t])(?:#|\/\/)/.test(value)
    ? "This can't start with # or //, or have one behind a space. Nobody knows whether the server reads what follows."
    : whyNot(value);
}

const SWITCHED_OFF = /^([ \t]*)(?:#|\/\/)[#/ \t]*/;

function typeSecret(config: Config, setting: SecretSetting, next: string): readonly LineChange[] {
  const value = config.server[setting];
  const places = value.state === "set" ? value.places : [];
  const lines = places.flatMap((at) => {
    const line = config.lines.get(at.file)?.[at.line];
    return line ? [{ at, line }] : [];
  });
  const on = lines.find(({ line }) => !line.isOff);
  if (on !== undefined) {
    return on.line.value === next ? [] : [{ kind: "value", at: on.at, value: next }];
  }
  // A sentence about the password can start with the name of the setting as well. A note behind the
  // old value would make the new one unclear.
  const off = lines.find(
    ({ line: { value, tail } }) => tail === "" && (!/[ \t]/.test(value) || isPlaceholder(value)),
  );
  if (off === undefined) {
    const [noted] = lines;
    const texts = [`${setting} ${next}`];
    return [
      noted === undefined
        ? newLines(config, null, setting, texts)
        : linesBeside(config, noted.at, "below", texts),
    ];
  }
  const text = withoutByteOrderMark(withValue(off.line, next)).replace(SWITCHED_OFF, "$1");
  return [{ kind: "line", at: off.at, text }];
}

function clearSecret(config: Config, setting: SecretSetting): readonly LineChange[] {
  const value = config.server[setting];
  if (value.state !== "set" || value.value === "off") return [];
  if (setting !== "server_admin_password") return removeLines(value.places);
  // The line stays, switched off, so that everybody can see that the password is missing.
  return value.places.map((at): LineChange => {
    const { key = setting } = config.lines.get(at.file)?.[at.line] ?? {};
    const indent = indentOf(textAt(config, at));
    return { kind: "line", at, text: `${indent}#${key} <ADMIN_PASSWORD>` };
  });
}

const RANGE_STARTS = [
  ["low", "population_low_min_players"],
  ["medium", "population_medium_min_players"],
  ["high", "population_high_min_players"],
] as const;

/** Where a player range starts. The three numbers always climb. */
export function setRangeStart(
  doc: Doc,
  range: "low" | "medium" | "high",
  players: number,
  shared?: SharedChoice,
): EditResult {
  const config = readConfig(doc);
  if (config.broken) return BROKEN;
  const wrong = whyNot(players);
  if (wrong !== null) return refused(wrong);

  const starts = new Map(rangesOf(config).map(({ id, from }) => [id, from]));
  const next: { field: (typeof RANGE_STARTS)[number][1]; start: number }[] = [];
  let lowest = 1;
  let isPast = false;
  for (const [id, field] of RANGE_STARTS) {
    const now = starts.get(id) ?? 0;
    isPast ||= id === range;
    const start = isPast ? Math.max(id === range ? players : now, lowest) : now;
    if (id === range || start !== now) next.push({ field, start });
    lowest = start + 1;
  }
  const why = next.map(({ field }) => whyLocked(config, field, config.server[field])).find(Boolean);
  if (why) return refused(why);
  return change(
    doc,
    null,
    shared,
    (config) =>
      next.flatMap(({ field, start }) =>
        setValue(config, null, field, config.server[field], start),
      ),
    () => "change the player ranges",
  );
}
