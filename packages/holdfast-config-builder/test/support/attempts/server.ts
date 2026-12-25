/** The controls for the whole server, and the buttons that the review offers. */
import { findProblems } from "../../../src/core/checks";
import {
  setRangeStart,
  setSecret,
  setServer,
  type SimpleServerField,
} from "../../../src/core/edit/rules";
import { SERVER_FIELDS } from "../../../src/core/fields";
import { valueOf } from "../../../src/core/read";
import { SECRET_SETTINGS } from "../../../src/core/secrets";
import type { Config, Field } from "../../../src/core/types";
import { partsOf, settingIn } from "../text";
import { changeOf, failing, isLocked, settingsOf, sharedIn, type Attempt } from "./attempt";
import { valueAttempts } from "./rules";

export function* serverAttempts(config: Config): Generator<Attempt> {
  for (const info of SERVER_FIELDS) {
    if (info.kind === "secret") continue;
    const field = info.id as SimpleServerField;
    const attempts = valueAttempts(config, null, info, (doc, value, shared) =>
      setServer(doc, field, value as never, shared),
    );
    for (const attempt of attempts) {
      yield field === "map_voting_enabled" ? withVoting(config, attempt) : attempt;
    }
  }
  yield {
    control: "server_name",
    round: null,
    run: (doc, shared) => setServer(doc, "server_name", " ", shared),
    expects: "refused",
    settings: [],
    fields: [],
  };
  yield noWelcome(config);
  yield* rangeStarts(config);
  yield* secrets(config);
  yield* fixes(config);
}

/** Without a text, the line of the welcome message leaves. */
function noWelcome({ server }: Config): Attempt {
  const field = "server_welcome_message";
  const value = server[field];
  return {
    control: field,
    round: null,
    run: (doc, shared) => setServer(doc, field, "", shared),
    expects: isLocked(value) ? "refused" : value.state === "set" ? "done" : "same",
    asks: sharedIn(value),
    settings: [field],
    fields: [field],
    label: () => "set welcome message to not set",
    says: (done) => changeOf(done, null, field),
    check: ({ after, difference: { gone, fresh } }) =>
      failing([
        ["is not set anymore", valueOf(after.server[field]) === undefined],
        ["takes only its own line", gone.length === 1 && fresh.length === 0],
      ]),
  };
}

/** Turning the vote on also writes everything that it needs and that isn't there. */
function withVoting(config: Config, attempt: Attempt): Attempt {
  const fields = SERVER_FIELDS.map(({ id }) => id).filter((id) => id.startsWith("map_voting_"));
  const { check } = attempt;
  const isComplete =
    fields.every(
      (field) => field === "map_voting_enabled" || config.server[field].state !== "unset",
    ) && config.serverLines.some(({ content }) => content.key === "map_voting_gameplay_modes");
  if (isComplete) return attempt;
  return {
    ...attempt,
    // Turning it off leaves the lines that turning it on has added.
    back: undefined,
    settings: [...fields, "map_voting_gameplay_modes"],
    fields,
    check: (done) => {
      const { fresh } = done.difference;
      const own = fresh.filter(({ text }) => settingIn(text) === "map_voting_enabled");
      const isOn = valueOf(done.after.server.map_voting_enabled) === true;
      const gone = done.difference.gone.filter(
        ({ at }) => own.some((line) => line.at === at) || !isOn,
      );
      return [
        ...(check?.({ ...done, difference: { gone, fresh: own } }) ?? []),
        ...failing([
          [
            "has everything that a vote needs",
            !isOn || fields.every((field) => done.after.server[field].state !== "unset"),
          ],
          ["writes nothing else when it is turned off", isOn || fresh.length <= 1],
        ]),
      ];
    },
  };
}

function* rangeStarts(config: Config): Generator<Attempt> {
  const RANGES = ["low", "medium", "high"] as const;
  const fields = RANGES.map((range) => `population_${range}_min_players` as const);
  const values = fields.map((field) => config.server[field]);
  const now = values.map((value, at) => valueOf(value) ?? [30, 50, 100][at]!);
  const isClimbing = now[0]! >= 1 && now[1]! > now[0]! && now[2]! > now[1]!;
  for (const [at, range] of RANGES.entries()) {
    for (const players of [now[at]! + 1, now[at]! + 200, 1]) {
      const start = Math.max(players, at === 0 ? 1 : now[at - 1]! + 1);
      const isNew = values[at]!.state !== "set" || start !== now[at];
      const shared = values.slice(at).map(sharedIn);
      const isPlain = isClimbing && !values.some(isLocked);
      yield {
        control: `range start: ${range}`,
        round: null,
        run: (doc, choice) => setRangeStart(doc, range, players, choice),
        expects: isPlain
          ? isNew
            ? "done"
            : "same"
          : values.every(isLocked)
            ? "refused"
            : "done or refused",
        ...(isPlain && shared.every((file) => file === null) && { asks: null }),
        settings: fields,
        fields,
        label: () => "change the player ranges",
        check: ({ after }) => {
          const [low = 0, medium = 0, high = 0] = fields.map(
            (field, at) => valueOf(after.server[field]) ?? [30, 50, 100][at]!,
          );
          return failing([
            ["starts where it was asked to", [low, medium, high][at] === start || !isClimbing],
            ["climbs", low < medium && medium < high],
          ]);
        },
      };
    }
  }
}

const NEW_SECRET = "not-a-real-new-value-1";

function* secrets(config: Config): Generator<Attempt> {
  for (const setting of SECRET_SETTINGS) {
    const value = config.server[setting];
    const state = value.state === "set" ? value.value : value.state;
    const about = {
      control: setting,
      round: null,
      settings: [setting],
      fields: [setting],
      asks: sharedIn(value),
    };
    yield {
      ...about,
      run: (doc, shared) => setSecret(doc, setting, NEW_SECRET, shared),
      expects: isLocked(value) ? "refused" : "done",
      check: ({ after, difference: { gone, fresh } }) => {
        const [line] = fresh;
        const { lead, key, value: written } = partsOf(line?.text ?? "");
        return failing([
          ["is typed afterwards", valueOf(after.server[setting]) === "typed"],
          [
            "is in the file, on a line that is switched on",
            written === NEW_SECRET && key.toLowerCase() === setting && !/[#/]/.test(lead),
          ],
          ["changes only its own line", fresh.length === 1 && gone.length <= 1],
        ]);
      },
    };
    const isThere = !["unset", "off", "unknown", "unclear"].includes(state);
    const isAdmin = setting === "server_admin_password";
    yield {
      ...about,
      run: (doc, shared) => setSecret(doc, setting, null, shared),
      expects: isLocked(value) ? "refused" : isThere ? "done" : "same",
      check: ({ after, difference: { gone, fresh } }) => {
        const now = after.server[setting];
        const text = fresh[0]?.text.trim().toLowerCase();
        return failing([
          [
            "is gone afterwards",
            isAdmin ? valueOf(now) === "off" : now.state !== "set" || now.value === "off",
          ],
          ["changes only its own line", gone.length === 1 && fresh.length === (isAdmin ? 1 : 0)],
          [
            "leaves a line that says what is missing",
            !isAdmin || text === "#server_admin_password <admin_password>",
          ],
        ]);
      },
    };
  }
}

// ── What the review offers ──

function* fixes(config: Config): Generator<Attempt> {
  for (const { id, fix, field, round } of findProblems(config)) {
    if (!fix) continue;
    const fields = field && field !== "kept" && field !== "imports" ? [field as Field] : [];
    yield {
      control: `fix: ${id.replace(/:.*/, "")}`,
      round: round ?? null,
      run: (doc, shared) => fix.run(doc, shared),
      expects: "done or refused",
      settings: field === "imports" ? ["import"] : settingsOf(fields),
      fields,
      check: ({ after }) =>
        failing([["solves the problem", findProblems(after).every((other) => other.id !== id)]]),
    };
  }
}
