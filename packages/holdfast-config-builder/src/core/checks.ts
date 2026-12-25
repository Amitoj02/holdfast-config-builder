import { modeOf } from "./data/game";
import { lineProblems } from "./check-lines";
import { hasNetworkMode, roundProblems, unclearValues } from "./check-rounds";
import { setRange, setSecret, setServer } from "./edit/rules";
import { changeLines, resultOf } from "./edit/text";
import { placeOf } from "./lines";
import { codeOf, homeOf, lineAt, placesOf } from "./places";
import { isSamePath, plainPath, readConfig, sharedFileOf, valueOf } from "./read";
import {
  coverOf,
  hasPlaceholder,
  isPlaceholder,
  SECRET_SETTINGS,
  type SecretSetting,
} from "./secrets";
import type { Config, Line, Place, PlacedLine, Problem, Round, StructureProblem } from "./types";
import { hasClearRanges, list, nounOf, plural, rangesOf, sayPlayers } from "./words";

/** Everything worth knowing before a config is used, the ones that have to be fixed first. */
export function findProblems(config: Config): readonly Problem[] {
  const ofLines = config.broken ? [] : lineProblems(config);
  const all = config.broken
    ? [structureProblem(config, config.broken), ...missingFiles(config)]
    : [
        ...emptyRotation(config),
        ...missingFiles(config),
        ...emptyFiles(config),
        ...otherLetters(config),
        ...config.rounds.flatMap((round) => [
          ...roundProblems(config, round),
          ...ofLines.filter((problem) => problem.round === round.id),
        ]),
        ...emptyRanges(config),
        ...mixedBattles(config),
        ...otherEra(config),
        ...networkMode(config),
        ...placeholders(config),
        ...knownPasswords(config),
        ...adminPassword(config),
        ...joinPassword(config),
        ...webhooks(config),
        ...unclearValues(config, null),
        ...ofLines.filter(({ round }) => round === undefined),
      ];
  // A line of a shared file is one problem, not one in every round that reads the file.
  const seen = new Set<string>();
  const problems = all.filter(({ id }) => !seen.has(id) && seen.add(id));
  return [
    ...problems.filter(({ level }) => level === "block"),
    ...problems.filter(({ level }) => level === "warn"),
  ];
}

// ── Files and rounds ──

function structureProblem(config: Config, { reason, place }: StructureProblem): Problem {
  const { file } = place;
  const line = `Line ${place.line + 1}`;
  const [title, why] = (
    {
      unclosed: ["A round has no end", `${line} starts it, and no !map_rotation end follows.`],
      nested: [
        "A round starts inside another one",
        `${line} starts a round before the one above it has its !map_rotation end.`,
      ],
      "stray-end": [
        "A round ends that never started",
        `${line} says !map_rotation end, and no round is open there.`,
      ],
      "imports-itself": [
        `${file} reads itself`,
        `${line} names its own file. What the server does then is not documented.`,
      ],
      "imports-another": [
        `${file} reads another shared file`,
        `It is a shared file itself, and line ${place.line + 1} reads one more. Whether the server reads that is not documented.`,
      ],
      "round-in-shared": [
        `${file} starts or ends a round`,
        `${line} does it. Rounds start and end in the main file, and a shared file only holds rules.`,
      ],
    } satisfies Record<StructureProblem["reason"], [string, string]>
  )[reason];
  return {
    id: `broken:${reason}`,
    level: "block",
    title,
    why: `${why} The rounds can't be told apart until that is fixed under Edit as text.`,
    code: codeOf(config, [place]),
    places: [place],
    help: "edit-text",
  };
}

function emptyRotation({ rounds }: Config): readonly Problem[] {
  if (rounds.length > 0) return [];
  return [
    {
      id: "empty",
      level: "block",
      title: "The rotation is empty",
      why: "The server needs at least one round to play.",
      places: [],
      help: "add-map",
    },
  ];
}

function missingFiles(config: Config): readonly Problem[] {
  const { rounds, serverLines, missing } = config;
  return missing.map((file) => {
    const isIt = ({ kind, value }: Line) => kind === "import" && isSamePath(value, file);
    const readers = rounds.filter((round) => round.lines.some(({ content }) => isIt(content)));
    const numbers = list(readers.map(({ number }) => String(number)));
    const why = [
      "Without it, nobody can tell what this file would really do, so it can't be exported safely.",
    ];
    if (serverLines.some(({ content }) => isIt(content))) {
      why.unshift("The whole server reads settings from it.");
    }
    if (readers.length > 0) {
      const read = readers.length === 1 ? "reads" : "read";
      why.unshift(`${plural(readers.length, "round")} (${numbers}) ${read} rules from it.`);
    }
    return {
      id: `missing:${file}`,
      level: "block",
      title: `${file} is missing`,
      why: why.join(" "),
      round: readers[0]?.id,
      field: "imports",
      places: importsOf(config, file).map(placeOf),
      help: "add-file",
      file,
    };
  });
}

/** The lines of the main file that import a file, whether it is there or not. */
function importsOf({ doc, lines }: Config, name: string): readonly PlacedLine[] {
  const { entry } = doc.files;
  return (lines.get(entry) ?? []).flatMap((content, line) => {
    if (content.kind !== "import") return [];
    const found = sharedFileOf(doc.files, content.value);
    const isIt = found ? found.name === name : isSamePath(content.value, name);
    return isIt ? [{ file: entry, line, content }] : [];
  });
}

/**
 * Where a shared file is read. A round has a row for each of its files. The server settings have none
 * for a file without lines, so the way leads to the line in the text.
 */
function readerOf(config: Config, [first]: readonly Place[]): Pick<Problem, "round" | "field"> {
  const round = first && homeOf(config, first).round;
  return round === undefined ? {} : { round, field: "imports" };
}

function emptyFiles(config: Config): readonly Problem[] {
  const { entry, files } = config.doc.files;
  return files
    .filter(({ name, text }) => name !== entry && text.trim() === "")
    .map(({ name }): Problem => {
      const places = importsOf(config, name).map(placeOf);
      const more = places.length > 0 ? ", or take out the line that reads it" : "";
      return {
        id: `blank:${name}`,
        level: "block",
        title: `${name} is empty`,
        why: `An empty file can't go on the server. Write a rule into it${more}.`,
        ...readerOf(config, places),
        places,
        help: "edit-text",
      };
    });
}

/** Lines that import a file by its name in other letters, such as `Rules.txt` for `rules.txt`. */
function otherLetters(config: Config): readonly Problem[] {
  const linesIn = (config: Config, name: string) =>
    importsOf(config, name).filter(({ content }) => plainPath(content.value) !== plainPath(name));
  return config.doc.files.files.flatMap(({ name }): readonly Problem[] => {
    const lines = linesIn(config, name);
    if (lines.length === 0) return [];
    return [
      {
        id: `letters:${name}`,
        level: "block",
        title: `${name} is spelled with other capital letters where it is read`,
        why: "Many servers only find a file under its exact name.",
        code: codeOf(config, lines),
        ...readerOf(config, lines),
        places: lines.map(placeOf),
        fix: {
          label: "Use the name of the file",
          run: (doc) => {
            const now = readConfig(doc);
            const wrong = linesIn(now, name);
            const next = changeLines(
              doc,
              wrong.map((line) => ({ kind: "value", at: placeOf(line), value: name })),
            );
            const rounds = wrong.flatMap((line) => homeOf(now, line).round ?? []);
            return resultOf(doc, next, `spell ${name} as the file is called`, rounds);
          },
        },
      },
    ];
  });
}

// ── The rounds together ──

/** Player counts that no round is for. Every round has to say it, and the server where they start. */
function emptyRanges(config: Config): readonly Problem[] {
  const { rounds, server } = config;
  const [first] = rounds;
  const starts = [
    server.population_low_min_players,
    server.population_medium_min_players,
    server.population_high_min_players,
  ];
  if (first === undefined || starts.some(({ state }) => state !== "set")) return [];
  if (!hasClearRanges(config)) return [];

  const none = { verylow: false, low: false, medium: false, high: false };
  return rangesOf(config)
    .filter(({ id }) => rounds.every(({ values }) => valueOf(values.population)?.[id] === false))
    .map(({ id }) => ({
      id: `gap:${id}`,
      level: "warn",
      title: `Nothing can run with ${sayPlayers({ ...none, [id]: true }, config)}`,
      why: "No round is set to run at that size, so the server has nothing to pick from.",
      round: first.id,
      field: "population",
      places: placesOf(first.values.population),
      fix: {
        label: "Let round 1 run then",
        run: (doc, shared) => setRange(doc, first.id, id, true, shared),
      },
    }));
}

function mixedBattles({ rounds }: Config): readonly Problem[] {
  const isSea = ({ values }: Round) => modeOf(valueOf(values.game_mode) ?? "")?.isSea;
  const atSea = rounds.find((round) => isSea(round) === true);
  if (atSea === undefined || !rounds.some((round) => isSea(round) === false)) return [];
  return [
    {
      id: "mix",
      level: "warn",
      title: "Sea and land battles are mixed",
      why: "Holdfast's support page advises against switching between naval and army modes on one server. It doesn't say why.",
      round: atSea.id,
      field: "game_mode",
      places: placesOf(atSea.values.game_mode),
    },
  ];
}

/** Rounds of the other era than the one that the whole server is set to. */
function otherEra({ server, rounds }: Config): readonly Problem[] {
  const setting = server.frontlines_mode;
  if (setting.state !== "set" && setting.state !== "unset") return [];
  const isFrontlines = valueOf(setting) ?? false;
  const others = rounds.filter(({ values }) => {
    const era = modeOf(valueOf(values.game_mode) ?? "")?.era;
    return era !== undefined && (era === "ww1") !== isFrontlines;
  });
  if (others.length === 0) return [];
  const numbers = list(others.map(({ number }) => String(number)));
  const names = ["Nations at War", "Frontlines"];
  const [own, other] = isFrontlines ? names.toReversed() : names;
  return [
    {
      id: "era",
      level: "warn",
      title: `The server plays ${own}, and ${others.length === 1 ? `round ${numbers} is` : `rounds ${numbers} are`} for ${other}`,
      why: `One setting decides the era for all rounds. Change it in Server settings, or give ${others.length === 1 ? "that round" : "those rounds"} another mode.`,
      field: "frontlines_mode",
      places: placesOf(setting),
    },
  ];
}

// ── The whole server ──

export const OLD_NETWORK_MODES = ["LowBandwidth", "HighAccuracy", "UltraHighAccuracy", "Balanced"];

function networkMode(config: Config): readonly Problem[] {
  const value = config.server.network_broadcast_mode;
  const mode = valueOf(value);
  if (mode === undefined || hasNetworkMode(config, "Standard", "Competitive")) return [];
  const isOld = hasNetworkMode(config, ...OLD_NETWORK_MODES);
  const name = coverOf(config)(mode);
  return [
    {
      id: "oldnet",
      level: "warn",
      title: isOld
        ? `Network mode ${name} was retired`
        : `Network mode ${name} isn't one that Holdfast lists`,
      why: isOld
        ? "Holdfast now has Standard and Competitive. The old value is probably ignored."
        : "Holdfast has Standard and Competitive. What the server does with another value is not documented.",
      field: "network_broadcast_mode",
      places: placesOf(value),
      fix: {
        label: "Use Standard",
        run: (doc, shared) => setServer(doc, "network_broadcast_mode", "Standard", shared),
      },
    },
  ];
}

const WEBHOOKS = [
  ["warning", "discord_webhook_warning_id", "discord_webhook_warning_token"],
  ["ban and mute", "discord_webhook_banmute_id", "discord_webhook_banmute_token"],
] as const;

/** Webhooks that send nothing: one of the two values is missing, or only a placeholder is there. */
function webhooks(config: Config): readonly Problem[] {
  const { server } = config;
  const isReal = (field: SecretSetting) => ["typed", "held"].includes(valueOf(server[field]) ?? "");
  // While a shared file is missing or a line isn't clear, nobody can say that a value isn't there.
  const isGone = (field: SecretSetting) =>
    server[field].state === "unset" || ["off", "empty"].includes(valueOf(server[field]) ?? "");
  return WEBHOOKS.flatMap(([name, id, token]): readonly Problem[] => {
    const isWithoutId = isReal(token) && isGone(id);
    if (isWithoutId || (isReal(id) && isGone(token))) {
      const [there, gone] = isWithoutId ? [token, id] : [id, token];
      return [
        {
          id: `half:${gone}`,
          level: "warn",
          title: `The ${name} webhook has no ${isWithoutId ? "ID" : "token"}`,
          why: "The ID and the token belong together, and no message can arrive with only one of them.",
          field: gone,
          places: placesOf(server[there]),
        },
      ];
    }
    const [first, ...more] = [id, token].filter((field) => hasPlaceholder(config, server[field]));
    if (first === undefined || !isGone(id) || !isGone(token)) return [];
    return [
      {
        id: `waiting:${id}`,
        level: "warn",
        title: `The ${name} webhook is still a placeholder`,
        why: "It is switched off, so none of its messages can arrive. Type the ID and the token in Server settings, or replace the placeholders on the server.",
        field: first,
        places: [first, ...more].flatMap((field) => placesOf(server[field])),
      },
    ];
  });
}

/** Placeholders on the lines of a control. The server would take each of them for the real value. */
function placeholders({ server }: Config): readonly Problem[] {
  return SECRET_SETTINGS.filter((setting) => valueOf(server[setting]) === "placeholder").map(
    (setting) => {
      const readable = "Everyone can read what stands there.";
      const [why, label] =
        setting === "server_admin_password"
          ? [`${readable} Type a password, or switch the line off.`, "Switch the line off"]
          : setting === "server_password"
            ? [`${readable} Type a password, or let anyone join.`, "Let anyone join"]
            : [
                "No Discord message can arrive with it. Type the real value, or take the line out.",
                "Take the line out",
              ];
      return {
        id: `placeholder:${setting}`,
        level: "block",
        title: `The ${nounOf(setting)} is a placeholder`,
        why,
        field: setting,
        places: placesOf(server[setting]),
        fix: { label, run: (doc, shared) => setSecret(doc, setting, null, shared) },
      };
    },
  );
}

/** Passwords that Holdfast's own guide and a well-known server panel have in their examples. */
const EXAMPLES: ReadonlySet<string> = new Set(["changethispassword", "defaultadminpwreplace"]);

/** Passwords that everyone can look up. */
function knownPasswords(config: Config): readonly Problem[] {
  return (["server_admin_password", "server_password"] as const).flatMap((setting) => {
    const value = config.server[setting];
    const places = placesOf(value);
    const isKnown = places.some((place) => EXAMPLES.has(lineAt(config, place).value.toLowerCase()));
    if (valueOf(value) !== "typed" || !isKnown) return [];
    return [
      {
        id: `known:${setting}`,
        level: "warn",
        title: `Everyone can look up this ${nounOf(setting)}`,
        why: "It is the one from a public example for Holdfast servers. Type your own in Server settings.",
        field: setting,
        places,
      },
    ];
  });
}

// A common hosting panel only writes its own password over a line that is switched on.
const NO_ADMIN_PASSWORD =
  "Its line is switched off, so this file sets no admin password, and a hosting panel may not be able to fill one in.";

/** An admin password whose line is switched off. */
function adminPassword(config: Config): readonly Problem[] {
  const admin = config.server.server_admin_password;
  if (valueOf(admin) !== "off") return [];
  const places = placesOf(admin);
  const isPlain = places.every((place) => isPlaceholder(lineAt(config, place).value));
  return [
    {
      id: "admin",
      level: "warn",
      title: isPlain
        ? "The admin password is still a placeholder"
        : "The admin password is switched off",
      why: isPlain
        ? `${NO_ADMIN_PASSWORD} Type it in Server settings, or replace the placeholder on the server.`
        : `${NO_ADMIN_PASSWORD} Type it in Server settings if the server should have one.`,
      field: "server_admin_password",
      places,
    },
  ];
}

/** A join password that is only a placeholder. A switched-off line without one is meant that way. */
function joinPassword(config: Config): readonly Problem[] {
  const join = config.server.server_password;
  if (valueOf(join) !== "off" || !hasPlaceholder(config, join)) return [];
  return [
    {
      id: "join",
      level: "warn",
      title: "The join password is still a placeholder",
      why: "Its line is switched off, so anyone can join, unless your hosting panel fills one in. If only some people should get in, type it in Server settings or replace the placeholder on the server.",
      field: "server_password",
      places: placesOf(join),
    },
  ];
}
