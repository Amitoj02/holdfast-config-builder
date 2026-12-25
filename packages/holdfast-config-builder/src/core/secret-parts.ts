import { isKnownName } from "./data/game";
import type { ConfigFiles } from "./files";
import { readLines } from "./lines";

/*
 * A server that keeps secrets back and sends marks has to find them by the same rules as this file.
 * A value that only one of the two takes for a secret is shown by the other one. The tests of both
 * can run the examples in `test/files/hidden-parts.json`.
 */

export const SECRET_SETTINGS = [
  "server_admin_password",
  "server_password",
  "discord_webhook_warning_id",
  "discord_webhook_warning_token",
  "discord_webhook_banmute_id",
  "discord_webhook_banmute_token",
] as const;
export type SecretSetting = (typeof SECRET_SETTINGS)[number];

/** What is shown in place of a secret, always at the same length. */
export const COVER = "••••••••";

/** Start and end in the text of a line. */
export type Part = readonly [number, number];

const NAMES = SECRET_SETTINGS.join("|");
// `\s` includes the byte order mark, which can stand before the first name of a file.
const SETS_SECRET = new RegExp(
  `^(\\s*(?:(?:#|//)[#/\\s]*)?)(?:(rc\\s+set\\s+)?(${NAMES})|rc\\s+login)(?=\\s|$)\\s*`,
  "i",
);
const NAMES_SECRET = new RegExp(`(?:${NAMES})[\\s=:]*`, "i");
const NAMED_PLACEHOLDER = new RegExp(`<(?:${NAMES})>|__(?:${NAMES})__`, "gi");
/**
 * The address of a Discord webhook with its ID and its token. Anybody who has both can use it. A
 * match ends before them, because the next address can follow without a gap.
 */
const WEBHOOK =
  /discord(?:app)?\.com\/api\/(?:v\d+\/)?webhooks\/(?=([\w-]*)(?:[^\s/]*\/([\w-]+))?)/dgi;
// A blank, `=` or `:` in the path can stand before a password: `import server_password abc.txt`.
const IMPORTS_FILE = /^\s*import\s+[^\s=:]+\.txt(?=\s*$|\s+(?:#|\/\/))/i;
const MARK = /KEPT-VALUE-[\w-]{16}/g;
const IS_MARK = new RegExp(`^${MARK.source}$`);

/** Shorter values are too often ordinary words and numbers to be hidden in other lines. */
const SHORTEST_HIDDEN_ELSEWHERE = 6;
const NONE: ReadonlySet<string> = new Set();

/** Settings whose values are names of maps, modes, sides, classes, ships and regions. */
const TAKES_GAME_NAMES: ReadonlySet<string> = new Set([
  "map_name",
  "game_mode",
  "map_voting_gameplay_modes",
  "server_region",
  "faction_attacking",
  "faction_defending",
  "exclusive_modded_uniforms",
  "spawn_override",
  "objects_override",
  "fol_class",
  "firearm_ammo_override",
  "weapon_class_ammo_override",
  "starting_weapons_override",
  "starting_weapons_bayonet_enabled",
  "starting_weapons_selection_override",
  "ships_spawn",
  "ships_spawn_detail_override",
  "ships_health_detail_override",
]);

/** What a page sends in place of a value that it keeps back: `KEPT-VALUE-` and 16 characters. */
export function isMark(value: string): boolean {
  return IS_MARK.test(value);
}

export function holdsMark(text: string): boolean {
  return text.search(MARK) >= 0;
}

/**
 * Text such as `<ADMIN_PASSWORD>` or `__ADMIN_PASSWORD__`, which stands for a value. Text that only
 * has the look of one may be a real password, so it doesn't count.
 */
export function isPlaceholder(value: string): boolean {
  // `(hidden)` is what a copy without passwords has inside other lines.
  return /^(?:<[^<>\d]+>|__(?:[A-Z]+_)*(?:PASSWORD|TOKEN|ID)__|\(hidden\))$/.test(value);
}

interface FoundSecret {
  /** What the line sets. Null when the value only follows the name of a secret in other words. */
  readonly setting: SecretSetting | "rc login" | null;
  /** The line is the setting itself, not a console command or a sentence about it. */
  readonly isSetting: boolean;
  /** No `#` or `//` switches the line off. */
  readonly isOn: boolean;
  /** Where the setting starts, behind any `#`. */
  readonly nameAt: number;
  readonly valueAt: number;
  /** All that is behind the name. Nobody knows whether ` # note` belongs to a password. */
  readonly value: string;
}

/** The secret that a line holds or has room for, by the name in front of it. */
export function secretIn(text: string): FoundSecret | null {
  const sets = SETS_SECRET.exec(text);
  if (sets === null) {
    const valueAt = afterLooseName(text);
    if (valueAt === null) return null;
    const value = text.slice(valueAt).trimEnd();
    return { setting: null, isSetting: false, isOn: false, nameAt: 0, valueAt, value };
  }
  const [whole, lead = "", command, name] = sets;
  return {
    setting: (name?.toLowerCase() as SecretSetting | undefined) ?? "rc login",
    isSetting: name !== undefined && command === undefined,
    isOn: !/[#/]/.test(lead),
    nameAt: lead.length,
    valueAt: whole.length,
    value: text.slice(whole.length).trimEnd(),
  };
}

function afterLooseName(line: string): number | null {
  const starts: number[] = [];
  // A shared file can be called `server_password.txt`. Only a note behind it can tell a password.
  const text = line.replace(IMPORTS_FILE, blank);
  // What follows `<SERVER_PASSWORD>` in a note isn't a password.
  const named = NAMES_SECRET.exec(text.replace(NAMED_PLACEHOLDER, blank));
  if (named) starts.push(named.index + named[0].length);
  // `rc login` can also be the second command of a line: `rc broadcast Hi; login ...`.
  const command = text.search(/\brc\b/i);
  const login = command < 0 ? null : /\blogin\b[\s=:]*/i.exec(text.slice(command));
  if (login) starts.push(command + login.index + login[0].length);
  return starts.length > 0 ? Math.min(...starts) : null;
}

/** The parts of a line that are secret by themselves, whatever stands in the rest of the config. */
export function ownPartsOf(text: string): Part[] {
  const marks = Array.from(text.matchAll(MARK), ({ 0: mark, index }): Part => [
    index,
    index + mark.length,
  ]);
  return joined([...marks, ...valuesIn(text)]);
}

/** Where the value behind the name of a secret stands, and the ID and the token of a webhook. */
function valuesIn(text: string): readonly Part[] {
  const { valueAt, value } = secretIn(text) ?? { valueAt: 0, value: "" };
  const webhooks = Array.from(text.matchAll(WEBHOOK), ({ indices = [] }) => indices.slice(1));
  return [[valueAt, valueAt + value.length] as const, ...webhooks.flat()]
    .filter((part) => part !== undefined)
    .filter(([start, end]) => start < end && !isPlaceholder(text.slice(start, end)));
}

/**
 * Every part of a line that has to be hidden, also where it repeats a secret of another line.
 * `oldSecrets` are some that the files don't have any more.
 */
export function hiddenPartsOf(
  text: string,
  files: ConfigFiles,
  oldSecrets: ReadonlySet<string> = NONE,
): Part[] {
  return joined([...ownPartsOf(text), ...repeatsIn(text, [...secretsOf(files), ...oldSecrets])]);
}

/** Where a line repeats one of these secrets. */
export function repeatsIn(text: string, secrets: readonly string[]): readonly Part[] {
  const parts: Part[] = [];
  const names = namesIn(text, secrets);
  const from = searchedFrom(text);
  // The letters of a mark aren't the file's, so a secret that seems to go on in them is chance.
  const searched = text.replace(MARK, blank);
  for (const value of secrets) {
    for (let at = searched.indexOf(value, from); at >= 0; at = searched.indexOf(value, at + 1)) {
      const end = at + value.length;
      if (!names.some(([from, to]) => from <= at && end <= to)) parts.push([at, end]);
    }
  }
  return parts;
}

/**
 * The names of settings, maps, sides and the like in a rule. A password can be such a word as well,
 * but the rule doesn't tell it, and without the name nobody could read the rule.
 */
function namesIn(text: string, secrets: readonly string[]): readonly Part[] {
  const [first, ...words] = withoutNote(text).matchAll(/\S+/g);
  const name = first?.[0] ?? "";
  const names = TAKES_GAME_NAMES.has(name.toLowerCase())
    ? words.filter(([word]) => isKnownName(word))
    : [];
  // Somebody may have left the password on a line of its own.
  if (first && /^!?\w*_\w*$/.test(name) && !secrets.includes(name)) names.push(first);
  return names.map(({ 0: word, index }) => [index, index + word.length]);
}

/**
 * The name of a secret setting and the path of a shared file stay as they are. Neither is a secret:
 * a server whose password is `training` may also have a folder of that name.
 */
function searchedFrom(text: string): number {
  const secret = secretIn(text);
  if (secret !== null && secret.setting !== null) {
    // With a part of it hidden, a placeholder would look like a password that somebody typed.
    return isPlaceholder(secret.value) ? text.length : secret.valueAt;
  }
  return /^\s*import(?!\S)/i.test(text) ? withoutNote(text).length : 0;
}

const known = new WeakMap<ConfigFiles, ReadonlySet<string>>();

/** The secrets of a config that are long enough to be hidden wherever they stand. */
export function secretsOf(files: ConfigFiles): ReadonlySet<string> {
  let values = known.get(files);
  if (values === undefined) {
    values = new Set(
      files.files
        .flatMap((file) => readLines(file.text))
        .flatMap(({ text }) => typedIn(text))
        .flatMap(readingsOf)
        .filter((value) => value.length >= SHORTEST_HIDDEN_ELSEWHERE && !isPlaceholder(value)),
    );
    known.set(files, values);
  }
  return values;
}

/** What somebody typed as the secrets of a line: all of them, except marks that stand in them. */
export function typedIn(text: string): string[] {
  return valuesIn(text)
    .flatMap((part) => text.slice(...part).split(MARK))
    .map((typed) => typed.trim())
    .filter((typed) => typed !== "");
}

/** What the password may be when a note or, with `;`, a second console command follows. */
function readingsOf(value: string): string[] {
  const password = withoutNote(value);
  const [firstCommand = ""] = password.split(";", 1);
  return [value, password, firstCommand.trimEnd()];
}

export function withoutNote(text: string): string {
  const [before = ""] = text.split(/\s(?:#|\/\/)/, 1);
  return before.trimEnd();
}

/** As long as before, so that places in the text stay right. No secret holds a line break. */
function blank(found: string): string {
  return "\n".repeat(found.length);
}

/** The parts in order. Two that overlap become one, or the rest of the second would show. */
function joined(parts: readonly Part[]): Part[] {
  const result: [number, number][] = [];
  for (const [start, end] of parts.toSorted((a, b) => a[0] - b[0])) {
    const last = result.at(-1);
    if (last !== undefined && start < last[1]) last[1] = Math.max(last[1], end);
    else result.push([start, end]);
  }
  return result;
}

/** Puts something else in the place of parts that are in order. */
export function replaceParts(
  text: string,
  parts: readonly Part[],
  replace: (part: string) => string,
): string {
  let result = "";
  let at = 0;
  for (const [start, end] of parts) {
    result += text.slice(at, start) + replace(text.slice(start, end));
    at = end;
  }
  return result + text.slice(at);
}
