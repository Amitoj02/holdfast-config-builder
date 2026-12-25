import { describe, expect, it } from "vitest";
import type { ConfigFiles } from "../src/core/files";
import { readLines } from "../src/core/lines";
import {
  coverSecrets,
  hasSecrets,
  isMark,
  isPlaceholder,
  SECRET_SETTINGS,
  secretPartsOf,
  secretStateOf,
  withoutMarks,
  withoutSecrets,
} from "../src/core/secrets";
import { numbers } from "./support/numbers";
import { leaksIn, pick, secretConfig } from "./support/secret-configs";

const MARK = "KEPT-VALUE-a1B2c3D4e5F6g7-_";

const filesOf = (...texts: string[]): ConfigFiles => ({
  entry: "file-1.txt",
  files: texts.map((text, at) => ({ name: `file-${at + 1}.txt`, text })),
});
const cover = (text: string) => coverSecrets(text, filesOf(text));
const without = (text: string) => withoutSecrets(filesOf(text)).files[0]!.text;
const stateOf = (text: string) => secretStateOf(readLines(text)[0]!);

describe("a mark", () => {
  it("is the start that every mark has, with 16 characters behind it", () => {
    expect(isMark(MARK)).toBe(true);
    for (const text of [MARK.slice(1), MARK.slice(0, -1), `${MARK}x`, `${MARK} `, "", "secret"]) {
      expect(isMark(text)).toBe(false);
    }
  });
});

describe("a placeholder", () => {
  it("is text that only stands for a value", () => {
    for (const text of ["<ADMIN_PASSWORD>", "<your password>", "__ADMIN_PASSWORD__"]) {
      expect(isPlaceholder(text)).toBe(true);
    }
    for (const text of ["", "<>", "<a>b", "<a> <b>", "_a_", "____", "not-a-real-password-1"]) {
      expect(isPlaceholder(text)).toBe(false);
    }
  });

  it("isn't a password that only has the look of one", () => {
    for (const secret of ["__Regiment1815__", "__REGIMENT__", "<Regiment1815>"]) {
      const text = `server_password ${secret}\n# Say ${secret} to join\n`;

      expect(isPlaceholder(secret)).toBe(false);
      expect(stateOf(`server_password ${secret}`)).toBe("typed");
      expect(hasSecrets(filesOf(text))).toBe(true);
      expect(leaksIn(cover(text), [secret])).toEqual([]);
      expect(leaksIn(without(text), [secret])).toEqual([]);
    }
  });
});

describe("the state of a secret setting", () => {
  it("says what is there without saying the value", () => {
    expect(stateOf("server_password not-a-real-password-1")).toBe("typed");
    expect(stateOf(`server_password ${MARK}`)).toBe("held");
    expect(stateOf("server_password <SERVER_PASSWORD>")).toBe("placeholder");
    expect(stateOf("server_password ")).toBe("empty");
    expect(stateOf("# server_password not-a-real-password-1")).toBe("off");
    expect(stateOf("Discord_Webhook_Warning_Token abc")).toBe("typed");
  });

  it("doesn't take a blank from a website for a part of the value", () => {
    expect(stateOf("server_password <SERVER_PASSWORD>\u00A0")).toBe("placeholder");
    expect(stateOf("server_password \u00A0<SERVER_PASSWORD>\u00A0# until May")).toBe("placeholder");
    expect(stateOf("server_password \u00A0")).toBe("empty");
    expect(stateOf(`server_password ${MARK}\u00A0`)).toBe("held");
  });

  it("counts a value that starts with # as typed, because it may be the password", () => {
    expect(stateOf("server_password #1-lineup")).toBe("typed");
  });

  it("is nothing for other lines", () => {
    for (const text of ["server_name Friday", "rc login abc", "# server passwords", ""]) {
      expect(secretStateOf({ ...readLines(`${text}\n`)[0]! })).toBeNull();
    }
  });
});

describe("the secret parts of a line", () => {
  /** What the parts are, as text. */
  const partsOf = (text: string) =>
    secretPartsOf(readLines(text)[0]!).map(([start, end]) => text.slice(start, end));

  it("are the values of all six settings, switched on or off", () => {
    for (const name of SECRET_SETTINGS) {
      for (const lead of ["", "  ", "#", "# ", "##", "//", " // ", "\uFEFF", "\uFEFF# "]) {
        expect(partsOf(`${lead}${name}  a b `)).toEqual(["a b"]);
        expect(partsOf(`${lead}${name.toUpperCase()}\ta b`)).toEqual(["a b"]);
      }
    }
  });

  it("have everything behind the name, because a password may hold blanks and #", () => {
    expect(partsOf("server_password one two #3 // four")).toEqual(["one two #3 // four"]);
    expect(partsOf("server_password #1-lineup")).toEqual(["#1-lineup"]);
  });

  it("are also behind rc login", () => {
    expect(partsOf("rc login abc")).toEqual(["abc"]);
    expect(partsOf("#RC  LOGIN abc")).toEqual(["abc"]);
    expect(partsOf("rc broadcast Hello; login abc")).toEqual(["abc"]);
  });

  it("are behind the name of a secret in any other line", () => {
    expect(partsOf("rc set server_password abc")).toEqual(["abc"]);
    expect(partsOf("# The old server_password was: abc")).toEqual(["was: abc"]);
    expect(partsOf("# server_password=abc")).toEqual(["abc"]);
    expect(partsOf("mod_variable Mod:server_admin_password:abc")).toEqual(["abc"]);
  });

  it("are marks, wherever they stand", () => {
    expect(partsOf(`server_password ${MARK}`)).toEqual([MARK]);
    expect(partsOf(`# ${MARK} and ${MARK}`)).toEqual([MARK, MARK]);
  });

  it("aren't in the path of a shared file, only in a note behind it", () => {
    expect(partsOf("import server_password.txt")).toEqual([]);
    expect(partsOf("\uFEFFIMPORT .\\event\\server_admin_password.txt // all of it")).toEqual([]);
    expect(partsOf("import server_password.txt # server_password abc")).toEqual(["abc"]);
    // Somebody put a password in the wrong line.
    expect(partsOf("import server_password abc.txt")).toEqual(["abc.txt"]);
    expect(partsOf("import server_password=abc.txt")).toEqual(["abc.txt"]);
  });

  it("aren't placeholders, empty values or ordinary settings", () => {
    const lines = [
      "server_password <SERVER_PASSWORD>",
      "#server_admin_password __ADMIN_PASSWORD__",
      "server_password ",
      "# server_password",
      "rc login",
      "rc login (hidden)",
      "server_name Friday lineup",
      "rc broadcast Hello",
    ];
    for (const line of lines) expect(partsOf(line)).toEqual([]);
  });
});

describe("covering secrets", () => {
  it("leaves the rest of the text as it is", () => {
    expect(cover("server_name Friday\r\nserver_password abc\r\n# server_password  a b\rend")).toBe(
      "server_name Friday\r\nserver_password ••••••••\r\n# server_password  ••••••••\rend",
    );
  });

  it("finds a secret again in all files, from six characters on", () => {
    const files = filesOf("server_password abc123\nrc login xy789", "# Say abc123 or xy789");

    expect(coverSecrets(files.files[1]!.text, files)).toBe("# Say •••••••• or xy789");
    expect(coverSecrets("joining needs Xabc123X", files)).toBe("joining needs X••••••••X");
  });

  it("finds the password alone as well when a note is behind it", () => {
    const text = [
      "server_password abc123 # until May",
      "rc login xyz789; login",
      "# abc123, xyz789",
    ];

    expect(cover(text.join("\n")).split("\n")[2]).toBe("# ••••••••, ••••••••");
  });

  it("leaves nothing of two secrets that overlap", () => {
    const secrets = "server_password abcdef\nserver_admin_password defghi\n";

    expect(cover(`${secrets}# abcdefghi abcdefabcdef`).split("\n")[2]).toBe(
      "# •••••••• ••••••••••••••••",
    );
  });

  it("leaves nothing of a secret that starts again inside itself", () => {
    expect(cover("server_password ababab\n# xababababx")).toBe(
      "server_password ••••••••\n# x••••••••x",
    );
  });

  it("keeps the names of settings and shared files, which are no secrets", () => {
    const text = "server_password server\nserver_name server 1\nimport server/rules.txt";

    expect(cover(text)).toBe(
      "server_password ••••••••\nserver_name •••••••• 1\nimport server/rules.txt",
    );
  });

  it("finds a secret in a note behind the name of a shared file", () => {
    expect(cover("server_password abc123\nimport abc123/rules.txt # Say abc123")).toBe(
      "server_password ••••••••\nimport abc123/rules.txt # Say ••••••••",
    );
  });

  it("finds a secret that begins like the name of a setting", () => {
    expect(cover("server_password my_word is secret\nmy_word is secret")).toBe(
      "server_password ••••••••\n••••••••",
    );
    expect(cover("server_password my_word\nmy_word")).toBe("server_password ••••••••\n••••••••");
  });

  it("finds what was typed beside a value that the page keeps back", () => {
    expect(cover(`# server_password was ${MARK}, now abc123\n# , now abc123`)).toBe(
      "# server_password ••••••••\n# ••••••••",
    );
  });

  it("leaves a placeholder whole, or it would look like a password that somebody typed", () => {
    const text = "server_admin_password <your password>";

    expect(cover(`server_password password\n${text}`)).toBe(`server_password ••••••••\n${text}`);
  });

  it("leaves the name of a side or a map in a rule, because the rule needs it", () => {
    const text = [
      "server_password French",
      "faction_attacking French",
      "ships_spawn Gunboat 1 French 4 # Say French to join",
      "map_name FrenchFarm",
      "server_name French regiment",
      "mod_variable Mod:key:French",
      "mod_variable French",
      "# Say French to join",
    ].join("\n");
    const covered = (words: string) =>
      [
        "faction_attacking French",
        `ships_spawn Gunboat 1 French 4 # Say ${words} to join`,
        `map_name ${words}Farm`,
        `server_name ${words} regiment`,
        `mod_variable Mod:key:${words}`,
        `mod_variable ${words}`,
        `# Say ${words} to join`,
      ].join("\n");

    expect(cover(text)).toBe(`server_password ••••••••\n${covered("••••••••")}`);
    expect(without(text)).toBe(`#server_password <SERVER_PASSWORD>\n${covered("(hidden)")}`);
  });

  it("doesn't take a placeholder for a password, or what a note says about it", () => {
    const text = "server_password <SERVER_PASSWORD>\n# Type yours over <SERVER_PASSWORD> above";

    expect(cover(text)).toBe(text);
  });
});

describe("whether a config has secrets", () => {
  it("is asked about every file", () => {
    expect(hasSecrets(filesOf("server_name Friday"))).toBe(false);
    expect(hasSecrets(filesOf("server_name Friday", "#server_password abc"))).toBe(true);
    expect(hasSecrets(filesOf("rc login abc"))).toBe(true);
  });

  it("is only true for real values, not for what stands in their place", () => {
    expect(hasSecrets(filesOf(`server_password ${MARK}\n# ${MARK}`))).toBe(false);
    expect(hasSecrets(filesOf(`# server_password ${MARK} ${MARK}`))).toBe(false);
    expect(hasSecrets(filesOf("server_password <SERVER_PASSWORD>\nserver_password"))).toBe(false);
    expect(hasSecrets(filesOf("import server_password.txt"))).toBe(false);
  });
});

describe("a copy without passwords", () => {
  it("has the lines of secrets switched off, with a placeholder", () => {
    const text = SECRET_SETTINGS.map((name) => `${name} abc\r\n`).join("");

    expect(without(text)).toBe(
      [
        "#server_admin_password <ADMIN_PASSWORD>",
        "#server_password <SERVER_PASSWORD>",
        "#discord_webhook_warning_id <WEBHOOK_ID>",
        "#discord_webhook_warning_token <WEBHOOK_TOKEN>",
        "#discord_webhook_banmute_id <WEBHOOK_ID>",
        "#discord_webhook_banmute_token <WEBHOOK_TOKEN>",
        "",
      ].join("\r\n"),
    );
  });

  it("has them as the file spells them, also on the first line", () => {
    expect(without("\uFEFF Server_Password  a b #2 ")).toBe(
      "\uFEFF #Server_Password  <SERVER_PASSWORD>",
    );
    expect(without("## server_password abc")).toBe("## server_password <SERVER_PASSWORD>");
    expect(without(`server_password ${MARK}`)).toBe("#server_password <SERVER_PASSWORD>");
  });

  it("says (hidden) inside other lines", () => {
    expect(without("rc login abc123\n# Say abc123 to join\nrc set server_password x\n")).toBe(
      "rc login (hidden)\n# Say (hidden) to join\nrc set server_password (hidden)\n",
    );
  });

  it("is the same file when there are none", () => {
    const text =
      "\uFEFFserver_password <SERVER_PASSWORD>\r\n\n#server_admin_password\rserver_name A";

    expect(without(text)).toBe(text);
  });

  it("doesn't trust what somebody typed between the brackets of a placeholder", () => {
    expect(without("server_password <not a real password>\n#server_password <PASSWORD>")).toBe(
      "#server_password <SERVER_PASSWORD>\n#server_password <SERVER_PASSWORD>",
    );
  });

  it("keeps the encoding of a file", () => {
    const files = filesOf("server_password abc");
    const old = { ...files, files: [{ ...files.files[0]!, encoding: "latin-1" as const }] };

    expect(withoutSecrets(old).files[0]!.encoding).toBe("latin-1");
  });
});

describe("a copy without the marks of a page", () => {
  it("has a placeholder in place of each, and all that somebody typed", () => {
    const files = filesOf(
      [
        `server_password ${MARK}`,
        "server_admin_password not-a-real-password-1",
        `rc login ${MARK}`,
        "friendly_fire true",
        "",
      ].join("\r\n"),
      `#discord_webhook_warning_token ${MARK}\n`,
    );
    expect(withoutMarks(files).files.map(({ text }) => text)).toEqual([
      [
        "#server_password <SERVER_PASSWORD>",
        "server_admin_password not-a-real-password-1",
        "rc login (hidden)",
        "friendly_fire true",
        "",
      ].join("\r\n"),
      "#discord_webhook_warning_token <WEBHOOK_TOKEN>\n",
    ]);
  });
});

describe("invented secrets of many shapes", () => {
  it("never appear in a covered text or in a copy without passwords", () => {
    const random = numbers(2611);
    for (let run = 0; run < 1500; run++) {
      const { files, secrets } = secretConfig(random);
      const long = secrets.filter((secret) => secret.length > 5);
      const copy = withoutSecrets(files);
      const texts = [
        ...files.files.map(({ text }) => coverSecrets(text, files)),
        ...copy.files.map(({ text }) => text),
        coverSecrets(`rename to “x${pick(random, long)}x”`, files),
        coverSecrets(pick(random, readLines(files.files[0]!.text)).text, files),
      ];

      expect(texts.flatMap((text) => leaksIn(text, secrets))).toEqual([]);
      expect(hasSecrets(files)).toBe(true);
      expect(hasSecrets(copy)).toBe(false);
      expect(withoutSecrets(copy)).toEqual(copy);
      expect(copy.files.map(({ text }) => readLines(text).map(({ ending }) => ending))).toEqual(
        files.files.map(({ text }) => readLines(text).map(({ ending }) => ending)),
      );
    }
  });
});
