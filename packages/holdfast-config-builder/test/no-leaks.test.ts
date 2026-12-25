import { describe, expect, it } from "vitest";
import { changesBetween, describeChanges } from "../src/core/changes";
import { findProblems } from "../src/core/checks";
import { addSharedFile, renameDoc, replaceFiles } from "../src/core/edit/files";
import { addRounds, applyChange, duplicateRound, removeRound } from "../src/core/edit/rounds";
import {
  setLimits,
  setRule,
  setSecret,
  setServer,
  setShips,
  whyLocked,
} from "../src/core/edit/rules";
import { toBytes, type ConfigFiles } from "../src/core/files";
import { ROUND_FIELDS, SERVER_FIELDS } from "../src/core/fields";
import { openDoc, readConfig } from "../src/core/read";
import { allSecretsOf, hasSecrets, SECRET_SETTINGS, withoutSecrets } from "../src/core/secrets";
import { sourceLines } from "../src/core/source";
import { editableText, editText } from "../src/core/text-edit";
import type { Doc, EditResult } from "../src/core/types";
import { keptLinesOf, serverKeptLinesOf } from "../src/core/words";
import { numbers } from "./support/numbers";
import { leaksIn } from "./support/secret-configs";

const MAIN = "friday.txt";
const SHARED = "shared/server.txt";
const ROUND = [
  "# Round 1: Spanish Farm, France attacks",
  "!map_rotation start",
  "map_name SpanishFarm",
  "game_mode ArmyBattlefield",
  "faction_attacking French",
  "faction_defending British",
  "!map_rotation end",
];

const filesOf = (server: readonly string[], shared?: readonly string[]): ConfigFiles => ({
  entry: MAIN,
  files: [
    { name: MAIN, text: `${[...server, "", ...ROUND].join("\n")}\n` },
    ...(shared ? [{ name: SHARED, text: `${shared.join("\r\n")}\r\n` }] : []),
  ],
});
const docOf = (server: readonly string[] = [], shared?: readonly string[]) =>
  openDoc(filesOf(server, shared));
const filled = (doc: Doc, name = MAIN) => doc.files.files.find((file) => file.name === name)!.text;
const typed = (doc: Doc, text: string, name = MAIN) =>
  editText(doc, name, text + editableText(doc, name));

/** Everything that the editor says about a config, or keeps outside of its file. */
function shownBy(doc: Doc, base: Doc = doc): readonly string[] {
  const config = readConfig(doc);
  const copy = withoutSecrets(doc.files, doc.oldSecrets);
  const reasons = [
    ...SERVER_FIELDS.map(({ id }) => whyLocked(config, id, config.server[id])),
    ...config.rounds.flatMap(({ values }) =>
      ROUND_FIELDS.map(({ id }) => whyLocked(config, id, values[id])),
    ),
  ];
  const kept = [
    ...serverKeptLinesOf(config),
    ...config.rounds.flatMap((round) => keptLinesOf(round, config)),
  ];
  expect(hasSecrets(copy, allSecretsOf(doc))).toBe(false);
  return [
    ...[...changesBetween(base, doc), ...describeChanges(base.files, doc.files)].flatMap(
      ({ title, text }) => [title, text],
    ),
    ...findProblems(config).flatMap(({ id, title, why, code = [] }) => [id, title, why, ...code]),
    ...kept.flatMap(({ id, label, code }) => [id, label, ...code]),
    ...reasons.filter((why) => why !== null),
    ...doc.files.files.flatMap(({ name }) => [
      ...sourceLines(doc, name, base).map(({ text }) => text),
      editableText(doc, name),
    ]),
    ...copy.files.map(({ text }) => text),
  ];
}

const exported = (doc: Doc) =>
  doc.files.files.map((file) => new TextDecoder().decode(toBytes(file))).join("\n");

// ── Invented passwords and webhooks ──

const LETTERS = "abcdefghijkmnopqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789";

function inventedSecrets(count: number): readonly string[] {
  const random = numbers(20261223);
  const word = (length: number) =>
    Array.from({ length }, () => LETTERS[random(LETTERS.length)]).join("");
  const shapes = [
    () => word(12),
    () => `${word(6)} ${word(7)}`,
    () => `${word(5)}#${word(5)}`,
    () => `${word(20)}-${word(20)}_${word(20)}`,
    () => `1${Array.from({ length: 17 }, () => random(10)).join("")}`,
    () => `${word(6)};${word(6)}`,
  ];
  return Array.from({ length: count }, (_, at) => shapes[at % shapes.length]!());
}
const SECRETS = inventedSecrets(12);

/** Every way for a secret to get into a config, as an edit of a config that doesn't have it. */
const WAYS: readonly (readonly [string, Doc, (doc: Doc, secret: string) => EditResult])[] = [
  ...SECRET_SETTINGS.flatMap((setting) => {
    const states: readonly (readonly [string, string[]])[] = [
      ["isn't set", []],
      ["is switched off", [`#${setting} <VALUE>`]],
      ["is empty", [setting]],
      ["has a placeholder", [`${setting} <VALUE>`]],
      ["has another value", [`${setting} not-a-real-old-value`]],
      ["is held back", [`${setting} KEPT-VALUE-a1B2c3D4e5F6g7-_`]],
    ];
    return states.map(
      ([state, lines]) =>
        [
          `the control of ${setting} when it ${state}`,
          docOf(lines),
          (doc: Doc, secret: string) => setSecret(doc, setting, secret),
        ] as const,
    );
  }),
  ...(["everywhere", "here"] as const).map(
    (choice) =>
      [
        `the control of a password in a shared file, ${choice}`,
        docOf([`import ${SHARED}`], ["server_password not-a-real-old-value"]),
        (doc: Doc, secret: string) => setSecret(doc, "server_password", secret, choice),
      ] as const,
  ),
  ...[
    (secret: string) => `server_password ${secret}`,
    (secret: string) => `  Server_Admin_Password\t${secret}`,
    (secret: string) => `# server_password ${secret}`,
    (secret: string) => `//discord_webhook_banmute_token ${secret}`,
    (secret: string) => `rc login ${secret}`,
    (secret: string) => `rc set server_password ${secret}`,
    (secret: string) => `rc broadcast Welcome; login ${secret}`,
    (secret: string) => `mod_variable Bot:server_admin_password:${secret}`,
    (secret: string) => `# The old server_password was ${secret}`,
    (secret: string) => `made_up_setting server_password=${secret}`,
  ].flatMap((lineWith) => {
    const what = lineWith("...").trim();
    const run = (name: string) => (doc: Doc, secret: string) =>
      typed(doc, `${lineWith(secret)}\n`, name);
    return [
      [`typing “${what}”`, docOf(), run(MAIN)] as const,
      [
        `typing “${what}” in a shared file`,
        docOf([`import ${SHARED}`], ["server_region europe"]),
        run(SHARED),
      ] as const,
    ];
  }),
  [
    "adding a shared file",
    docOf([`import ${SHARED}`]),
    (doc, secret) => addSharedFile(doc, { name: SHARED, text: `server_password ${secret}\n` }),
  ],
  [
    "opening another file in place of this one",
    docOf(["server_name Friday lineup"]),
    (doc, secret) =>
      replaceFiles(doc, filesOf([`server_admin_password ${secret}`]), { label: "open friday.txt" }),
  ],
];

describe("a password or webhook that gets into a config", () => {
  it.each(WAYS)("is in the exported file and nowhere else: %s", (_, base, run) => {
    for (const secret of SECRETS) {
      const result = run(base, secret);
      if (result.kind !== "done") throw new Error(`The edit is ${result.kind}.`);
      const { doc, label, touched } = result;

      expect(exported(doc)).toContain(secret);
      expect(leaksIn([label, ...touched].join("\n"), [secret])).toEqual([]);
      expect(leaksIn(shownBy(doc, base).join("\n"), [secret])).toEqual([]);
      // Taking it out again must not tell what it was.
      expect(leaksIn(shownBy(base, doc).join("\n"), [secret])).toEqual([]);
    }
  });

  it("is nowhere after it was cleared, also not in the file", () => {
    for (const secret of SECRETS) {
      const base = docOf([`server_password ${secret}`, `server_admin_password ${secret}`]);
      const open = setSecret(base, "server_password", null);
      const clear =
        open.kind === "done" ? setSecret(open.doc, "server_admin_password", null) : open;
      if (clear.kind !== "done") throw new Error(`The edit is ${clear.kind}.`);

      expect(leaksIn(exported(clear.doc), [secret])).toEqual([]);
      expect(leaksIn([clear.label, ...shownBy(clear.doc, base)].join("\n"), [secret])).toEqual([]);
    }
  });
});

/** People repeat a password where everybody can read it. The file keeps it, the editor covers it. */
const REPEATS: readonly (readonly [string, (doc: Doc, secret: string) => EditResult])[] = [
  ["the name of the server", (doc, secret) => setServer(doc, "server_name", `Join with ${secret}`)],
  ["the welcome message", (doc, secret) => setServer(doc, "server_welcome_message", secret)],
  [
    "the name of a map for players",
    (doc, secret) => setRule(doc, doc.rounds[0]!.id, "map_name_override", secret),
  ],
  ["the map of a round", (doc, secret) => applyChange(doc, doc.rounds[0]!.id, { map: secret })],
  [
    "the attackers of a round",
    (doc, secret) => setRule(doc, doc.rounds[0]!.id, "faction_attacking", secret),
  ],
  [
    "the map of a new round",
    (doc, secret) => addRounds(doc, [{ map: secret, mode: "ArmyBattlefield" }]),
  ],
  [
    "a class with a limit",
    (doc, secret) =>
      setLimits(
        doc,
        doc.rounds[0]!.id,
        [{ point: "A", class: secret, count: 4, usedBy: null, place: null }],
        `add a limit for ${secret} at spawn A`,
      ),
  ],
  [
    "a ship",
    (doc, secret) =>
      setShips(doc, doc.rounds[0]!.id, [
        { ship: secret, count: 2, side: "French", color: 0, place: null },
      ]),
  ],
  ["a comment", (doc, secret) => typed(doc, `# Say ${secret} to join\n`)],
  ["a setting that nobody knows", (doc, secret) => typed(doc, `made_up_setting ${secret}\n`)],
  ["the name of the config", (doc, secret) => renameDoc(doc, `Friday ${secret}`)],
];

describe("a password that somebody repeats", () => {
  const withPassword = (secret: string) =>
    docOf([`server_password ${secret}`, "server_name Friday lineup"]);

  it.each(REPEATS)("isn't told by the undo step or by anything else: %s", (_, run) => {
    // One without blanks and #, because a map can't have them.
    for (const secret of SECRETS.filter((each) => !/[ #;]/.test(each))) {
      const base = withPassword(secret);
      const result = run(base, secret);
      if (result.kind !== "done") throw new Error(`The edit is ${result.kind}.`);
      const { doc, label } = result;
      const { id } = doc.rounds[0]!;
      const more = [duplicateRound(doc, id), removeRound(doc, id)];
      const labels = more.map((next) => (next.kind === "done" ? next.label : next.kind));

      expect(leaksIn([label, ...labels].join("\n"), [secret])).toEqual([]);
      expect(leaksIn(shownBy(doc, base).join("\n"), [secret])).toEqual([]);
      expect(leaksIn(shownBy(base, doc).join("\n"), [secret])).toEqual([]);
    }
  });
});

describe("the address of a webhook", () => {
  const PARTS = ["990000000000000001", "not-a-real-token-1"];
  const ADDRESS = `https://discord.com/api/webhooks/${PARTS.join("/")}`;
  const TYPED = ["#", "discord_webhook_url", "rc broadcast", "mod_variable Bot:url:"].map(
    (start) => [
      `typing it behind “${start}”`,
      (doc: Doc) => typed(doc, `${start} ${ADDRESS}\n# It ends with ${PARTS[1]}\n`),
    ],
  );

  it.each([...REPEATS, ...TYPED] as typeof REPEATS)(
    "is as secret as the two values themselves: %s",
    (_, run) => {
      const base = docOf(["server_name Friday lineup"]);
      const result = run(base, ADDRESS);
      if (result.kind !== "done") throw new Error(`The edit is ${result.kind}.`);
      const { doc, label } = result;

      expect(leaksIn([label, ...shownBy(doc, base)].join("\n"), PARTS)).toEqual([]);
      expect(leaksIn(shownBy(base, doc).join("\n"), PARTS)).toEqual([]);
    },
  );

  it.each(["", "<WEBHOOK_ID>", "(hidden)"])("hides its token behind “%s” as its ID", (id) => {
    const doc = docOf([`# https://discord.com/api/webhooks/${id}/${PARTS[1]}`]);
    expect(hasSecrets(doc.files)).toBe(true);
    expect(leaksIn(shownBy(doc).join("\n"), PARTS)).toEqual([]);
  });

  it("counts as a secret, also after its line is gone", () => {
    const base = docOf([`# ${ADDRESS}`, `# It ends with ${PARTS[1]}`]);
    const [, ...others] = editableText(base, MAIN).split("\n");
    const result = editText(base, MAIN, others.join("\n"));
    if (result.kind !== "done") throw new Error(`The edit is ${result.kind}.`);

    expect(hasSecrets(base.files)).toBe(true);
    expect(exported(result.doc)).toContain(PARTS[1]);
    expect(leaksIn(shownBy(result.doc, base).join("\n"), PARTS)).toEqual([]);
  });
});

/** The secret behind one name, and lines that repeat it for people. */
const repeating = (name: string, secret: string) =>
  docOf([
    `${name} ${secret}`,
    `# Say ${secret} to join`,
    `server_welcome_message Join with ${secret}`,
    `rc broadcast Join with ${secret}`,
  ]);

describe("a secret that isn't in its place any more", () => {
  const change = (doc: Doc, name: string, next: string | null): EditResult => {
    const setting = SECRET_SETTINGS.find((each) => each === name);
    if (setting !== undefined) return setSecret(doc, setting, next);
    const [line, ...others] = editableText(doc, MAIN).split("\n");
    expect(line).toBe(`${name} (hidden-1)`);
    return editText(doc, MAIN, [...(next ? [`${name} ${next}`] : []), ...others].join("\n"));
  };

  it.each(
    [...SECRET_SETTINGS, "rc login"].flatMap((name) => [
      [name, "was replaced", "not-a-real-new-value"] as const,
      [name, "was taken out", null] as const,
    ]),
  )("stays hidden in the lines that repeat it: %s %s", (name, _, next) => {
    for (const secret of SECRETS) {
      const base = repeating(name, secret);
      const result = change(base, name, next);
      if (result.kind !== "done") throw new Error(`The edit is ${result.kind}.`);
      const { doc, label } = result;
      const more = [
        setServer(doc, "server_welcome_message", `Come with ${secret}`),
        setServer(doc, "server_welcome_message", "Welcome"),
        typed(doc, `# Or say ${secret}\n`),
        renameDoc(doc, `Friday ${secret}`),
      ];

      expect(leaksIn([label, ...shownBy(doc, base)].join("\n"), [secret])).toEqual([]);
      for (const step of more) {
        if (step.kind !== "done") throw new Error(`The edit is ${step.kind}.`);
        expect(leaksIn([step.label, ...shownBy(step.doc, base)].join("\n"), [secret])).toEqual([]);
      }
      // The file is what the server gets, so it keeps every line that nobody has changed.
      expect(exported(doc).split(secret)).toHaveLength(4);
      expect(hasSecrets(doc.files, allSecretsOf(doc))).toBe(true);
    }
  });

  it("stays hidden when it came with a shared file, or with other files in place of these", () => {
    for (const secret of SECRETS) {
      const shared = { name: SHARED, text: `server_password ${secret}\n# Say ${secret}\n` };
      const added = addSharedFile(docOf([`import ${SHARED}`]), shared);
      const files = repeating("server_password", secret).files;
      const replaced = replaceFiles(docOf(), files, { label: "open friday.txt" });
      const back = replaceFiles(
        repeating("server_password", secret),
        docOf([`# ${secret}`]).files,
        {
          label: "go back to Monday",
        },
      );
      // Undo brings the typed one back, so it isn't only on the way to another one.
      const typedHere = setSecret(docOf(), "server_password", secret);
      if (typedHere.kind !== "done") throw new Error(`The edit is ${typedHere.kind}.`);
      const other = docOf([`# ${secret}`]).files;
      const opened = replaceFiles(typedHere.doc, other, { label: "open saturday.txt" });
      for (const result of [added, replaced, back, opened]) {
        if (result.kind !== "done") throw new Error(`The edit is ${result.kind}.`);
        const cleared = setSecret(result.doc, "server_password", null, "everywhere");
        const doc = cleared.kind === "done" ? cleared.doc : result.doc;

        expect(exported(doc)).toContain(secret);
        expect(exported(doc)).not.toContain(`server_password ${secret}`);
        expect(leaksIn(shownBy(doc).join("\n"), [secret])).toEqual([]);
      }
    }
  });

  it("is an ordinary word again when it was only typed on the way to another one", () => {
    const base = docOf(["# Everybody is welcome", "server_password not-a-real-old-value"]);
    const passwords = ["welcom", "welcome", "welcome-", "welcome-77"];
    const doc = passwords.reduce((doc, password) => {
      const result = setSecret(doc, "server_password", password);
      return result.kind === "done" ? result.doc : doc;
    }, base);

    expect(filled(doc)).toContain("server_password welcome-77");
    expect(editableText(doc, MAIN)).toContain("# Everybody is welcome\n");
    expect(withoutSecrets(doc.files, doc.oldSecrets).files[0]!.text).toContain(
      "# Everybody is welcome\n",
    );
  });
});

describe("an edit that isn't done", () => {
  const whyOf = (result: EditResult) => {
    if (result.kind !== "refused") throw new Error(`The edit is ${result.kind}.`);
    return result.why;
  };

  it("says why without the secret", () => {
    for (const secret of SECRETS) {
      const doc = docOf(
        [`server_password ${secret}`, `import ${SHARED}`],
        ["server_region europe"],
      );
      const twice = docOf([`server_password ${secret}`, `server_password ${secret}`]);
      const text = editableText(doc, MAIN);
      const old = { name: MAIN, text: filled(doc), encoding: "latin-1" } as const;
      const inOldFile = openDoc({ entry: MAIN, files: [old] });
      const whys = [
        setSecret(doc, "server_password", `${secret} # until May`),
        setSecret(doc, "server_admin_password", `${secret}\nsecond line`),
        setSecret(twice, "server_password", `${secret}2`),
        editText(doc, MAIN, text.replace("server_password", "server_name")),
        editText(doc, MAIN, `rc login (hidden-9) ${secret}\n${text}`),
        editText(inOldFile, MAIN, `server_admin_password ${secret}—\n${text}`),
        editText(doc, "gone.txt", `server_password ${secret}`),
        addSharedFile(doc, { name: SHARED, text: `server_password ${secret}` }),
      ].map(whyOf);

      expect(leaksIn(whys.join("\n"), [secret])).toEqual([]);
    }
  });

  it("asks about a shared file without the secret", () => {
    for (const secret of SECRETS) {
      const doc = docOf([`import ${SHARED}`], [`server_password ${secret}`]);
      const result = setSecret(doc, "server_password", `${secret}2`);

      expect(result).toEqual({ kind: "ask", files: [SHARED], rounds: [] });
    }
  });

  it("throws no more than one character when a file can't be written", () => {
    for (const secret of SECRETS) {
      const text = `server_password ${secret}\n# Lineup — at eight\n`;
      const write = () => toBytes({ name: MAIN, text, encoding: "latin-1" });

      expect(write).toThrow(`${MAIN} is in an old encoding that has no “—”.`);
    }
  });
});
