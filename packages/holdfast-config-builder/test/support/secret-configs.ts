import type { ConfigFiles } from "../../src/core/files";
import { SECRET_SETTINGS } from "../../src/core/secrets";

type Random = (below: number) => number;

export function pick<T>(random: Random, items: readonly T[]): T {
  return items[random(items.length)]!;
}

const LETTERS = "abcdefghijkmnopqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789";

function word(random: Random, length: number): string {
  return Array.from({ length }, () => LETTERS[random(LETTERS.length)]).join("");
}

/** Invented secrets in every shape that a person may have typed. */
const SHAPES: readonly ((random: Random) => string)[] = [
  (random) => word(random, 6),
  (random) => word(random, 8 + random(16)),
  (random) => `${word(random, 6)} ${word(random, 3)}  ${word(random, 7)}`,
  (random) => `${word(random, 7)} #${word(random, 5)}`,
  (random) => `#${word(random, 8)}`,
  (random) => `${word(random, 4)}#${word(random, 4)}`,
  (random) => `${word(random, 6)} // ${word(random, 6)}`,
  (random) => `${word(random, 7)};${word(random, 5)}`,
  (random) => `=${word(random, 6)}:${word(random, 4)}`,
  (random) => `$&${word(random, 6)}$1(.*)[${word(random, 3)}]\\`,
  (random) => `"${word(random, 9)}"`,
  (random) => `${word(random, 5)}-ß🎺é-${word(random, 5)}`,
  (random) => `(hidden-1)${word(random, 6)}`,
  (random) => `KEPT-VALUE-${word(random, 13)}-_7`,
];

const ENDINGS = ["\n", "\r\n", "\r\n", "\r"];

export interface SecretConfig {
  readonly files: ConfigFiles;
  readonly secrets: readonly string[];
}

/** A main file and a shared file that hold secrets in every place where one can stand. */
export function secretConfig(random: Random): SecretConfig {
  const secrets = Array.from({ length: 3 }, () => pick(random, SHAPES)(random));
  // Too short to be hidden in other lines, so it only stands behind the name of a secret.
  const short = word(random, 5);
  // In an address, only letters, digits, `-` and `_` belong to them.
  const [id, token] = [word(random, 18), `${word(random, 30)}-${word(random, 30)}_`] as const;
  const name = () => pick(random, SECRET_SETTINGS);
  const secret = () => pick(random, [...secrets, short]);
  const long = () => pick(random, secrets);

  const behindName = [
    () => `${name()} ${secret()}`,
    () => `  ${name().toUpperCase()} \t ${secret()}  `,
    () => `#${name()} ${secret()}`,
    () => ` ## ${name()}  ${secret()}`,
    () => `// ${name()} ${secret()}`,
    () => `rc login ${secret()}`,
    () => `#RC  Login ${secret()}`,
    () => `rc broadcast Hello; login ${secret()}`,
    () => `rc set ${name()} ${secret()}`,
    () => `# The old ${name()} was: ${secret()}`,
  ];
  const elsewhere = [
    () => `# Say ${long()} to join`,
    () => `mod_variable Mod:key${long()}end${long()}`,
    () => `server_welcome_message Hello${long()}`,
    () => `made_up_rule ${long()}${long()}`,
    () => `${long()} is on its own`,
    () => `# https://discord.com/api/webhooks/${id}/${token}`,
    () => `discord_webhook_url https://ptb.discord.com/api/v10/webhooks/${id}/${token}/slack`,
    () => `# Use ${token} for the webhook ${id}`,
  ];
  const plain = [
    () => "",
    () => "# Friday lineup, see (hidden-2)",
    () => "server_region europe",
    () => "server_password <SERVER_PASSWORD>",
    () => "server_admin_password",
    () => "mods_installed 612",
  ];
  const lines = (count: number) =>
    Array.from({ length: count }, () =>
      pick(random, pick(random, [behindName, elsewhere, plain]))(),
    );
  // Without one line for each of them, a config might not have the secret behind any name.
  const first = [
    ...[...secrets, short].map((value) => `${name()} ${value}`),
    `server_welcome_message DISCORDAPP.COM/API/WEBHOOKS/${id}/${token}?wait=true`,
  ];
  const round = (more: readonly string[]) => [
    "",
    "# Round 1: Spanish Farm, France attacks",
    "!map_rotation start",
    "map_name SpanishFarm",
    "import shared/rules.txt",
    ...more,
    "!map_rotation end",
  ];
  const written = (all: readonly string[]) => {
    const text = all.map((line) => line + pick(random, ENDINGS)).join("");
    return (random(2) ? "\uFEFF" : "") + (random(3) ? text : text.replace(/[\r\n]+$/, ""));
  };

  return {
    secrets: [...secrets, short, id, token],
    files: {
      entry: "friday-lineup.txt",
      files: [
        {
          name: "friday-lineup.txt",
          text: written([...first, ...lines(8), ...round(lines(4)), ...round(lines(3))]),
        },
        { name: "shared/rules.txt", text: written([...lines(5), "friendly_fire true"]) },
      ],
    },
  };
}

/** Pieces of the secrets that a text shows. Five characters in a row are not there by chance. */
export function leaksIn(text: string, secrets: readonly string[]): readonly string[] {
  return secrets
    .flatMap((secret) =>
      Array.from({ length: secret.length - 4 }, (_, at) => secret.slice(at, at + 5)),
    )
    .filter((piece) => !"(hidden-1)".includes(piece) && !"KEPT-VALUE-".includes(piece))
    .filter((piece) => text.includes(piece));
}
