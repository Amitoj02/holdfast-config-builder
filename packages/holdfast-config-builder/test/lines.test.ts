import { describe, expect, it } from "vitest";
import { joinLines, readLines } from "../src/core/lines";
import type { Line } from "../src/core/types";
import { numbers } from "./support/numbers";

function lineOf(text: string): Line {
  const lines = readLines(text);
  expect(lines).toHaveLength(1);
  return lines[0]!;
}

/** What a line is, without its text and its ending. */
function partsOf(text: string): Partial<Line> {
  const { kind, key, value, tail, isOff } = lineOf(text);
  return {
    kind,
    ...(key && { key }),
    ...(value && { value }),
    ...(tail && { tail }),
    ...(isOff && { isOff }),
  };
}

describe("the lines of a file", () => {
  it("each keep the ending that they have, because real files mix them", () => {
    const lines = readLines("a 1\r\nb 2\nc 3\r\r\nd 4");

    expect(lines.map(({ text, ending }) => [text, ending])).toEqual([
      ["a 1", "\r\n"],
      ["b 2", "\n"],
      ["c 3", "\r"],
      ["", "\r\n"],
      ["d 4", ""],
    ]);
  });

  it("don't get an empty line behind the last ending", () => {
    expect(readLines("")).toEqual([]);
    expect(readLines("a 1\n")).toHaveLength(1);
    expect(readLines("a 1\n\n")).toHaveLength(2);
  });

  it("give back every text exactly as it was", () => {
    const next = numbers(612);
    const parts =
      "\r|\n|\r\n| |  |\t|#|//|/|!|\uFEFF|\u00A0|\u2028|\0|🎺|é|1|-|a|import |rc |server_name |".split(
        "|",
      );
    parts.push(
      "!map_rotation start",
      "!MAP_ROTATION  end",
      "friendly_fire true",
      "#server_password ",
    );
    for (let run = 0; run < 3000; run++) {
      const text = Array.from({ length: next(40) }, () => parts[next(parts.length)]).join("");
      const lines = readLines(text);

      expect(joinLines(lines)).toBe(text);
      for (const { text, value, valueAt, tail } of lines) {
        expect(text.slice(valueAt, valueAt + value.length)).toBe(value);
        expect(text.endsWith(tail)).toBe(true);
      }
    }
  });
});

describe("a line", () => {
  it("is a setting with everything behind the name as its value", () => {
    expect(lineOf("friendly_fire true")).toEqual({
      kind: "setting",
      text: "friendly_fire true",
      ending: "",
      key: "friendly_fire",
      value: "true",
      valueAt: 14,
      tail: "",
      isOff: false,
    });
    expect(partsOf("spawn_override A Rifleman 40")).toMatchObject({ value: "A Rifleman 40" });
  });

  it("may have blanks around the name and the value", () => {
    const line = lineOf(" \tserver_name \t Friday  Lineup \t");

    expect(line).toMatchObject({ kind: "setting", key: "server_name", value: "Friday  Lineup" });
    expect(line.valueAt).toBe(16);
  });

  it("keeps the spelling of its name", () => {
    expect(partsOf("Friendly_Fire TRUE")).toMatchObject({ key: "Friendly_Fire", value: "TRUE" });
  });

  it("can be a setting without a value", () => {
    expect(lineOf("server_password")).toMatchObject({ kind: "setting", value: "", valueAt: 15 });
    expect(lineOf("server_password ")).toMatchObject({ kind: "setting", value: "", valueAt: 16 });
  });

  it("is a setting as well when nobody knows its name", () => {
    expect(partsOf("made_up_rule 4")).toEqual({
      kind: "setting",
      key: "made_up_rule",
      value: "4",
    });
  });

  it("is blank when it only has spaces and tabs", () => {
    expect(partsOf(" \t ")).toEqual({ kind: "blank" });
    expect(readLines("\n")[0]!.kind).toBe("blank");
  });

  it("starts or ends a round in any letter case and with any blanks", () => {
    for (const text of ["!map_rotation start", "  !Map_Rotation \t START  "]) {
      expect(lineOf(text).kind).toBe("start");
    }
    expect(lineOf("!map_rotation end").kind).toBe("end");
    expect(partsOf("!map_rotation end # Fort Christina")).toMatchObject({
      kind: "end",
      tail: "# Fort Christina",
    });
  });

  it("imports a file", () => {
    expect(partsOf("import shared/event-rules.txt")).toEqual({
      kind: "import",
      key: "import",
      value: "shared/event-rules.txt",
    });
  });

  it("is something else when nobody can read it", () => {
    const unreadable = [
      "150 round_time_minutes",
      "|Server & Steam Ports|",
      "== Ports ==",
      "import",
    ];
    for (const text of [...unreadable, "!map_rotation", "!map_rotation begin"]) {
      expect(partsOf(text)).toEqual({ kind: "other" });
    }
  });
});

describe("a byte order mark", () => {
  it("isn't a part of the first name", () => {
    const line = lineOf("\uFEFFserver_name Friday");

    expect(line).toMatchObject({ key: "server_name", value: "Friday", valueAt: 13 });
    expect(line.text).toBe("\uFEFFserver_name Friday");
    expect(lineOf("\uFEFF!map_rotation start").kind).toBe("start");
    expect(lineOf("\uFEFF").kind).toBe("blank");
  });

  it("is text anywhere else", () => {
    expect(readLines("\n\uFEFFserver_name Friday")[1]!.kind).toBe("other");
  });
});

describe("a comment", () => {
  it("starts with # or //", () => {
    for (const text of ["# Round 1: Spanish Farm", "#", "//", "  // friendly fire", "### Ports"]) {
      expect(partsOf(text)).toEqual({ kind: "comment" });
    }
  });

  it("can hold a setting that is switched off", () => {
    const off = { kind: "comment", key: "server_password", value: "abc", isOff: true };
    for (const text of [
      "#server_password abc",
      "# server_password abc",
      " ## server_password abc",
    ]) {
      expect(partsOf(text)).toEqual(off);
    }
    expect(partsOf("//server_password abc")).toEqual(off);
    expect(lineOf("# server_password abc").valueAt).toBe(18);
  });

  it("holds no setting when nobody knows the name", () => {
    expect(partsOf("# made_up_rule 4")).toEqual({ kind: "comment" });
  });
});

describe("a # behind a value", () => {
  it("is kept apart, because nobody knows whether the server reads past it", () => {
    expect(partsOf("round_time_minutes 30  # event ")).toEqual({
      kind: "setting",
      key: "round_time_minutes",
      value: "30",
      tail: "# event ",
    });
    expect(partsOf("round_time_minutes 30 // event")).toMatchObject({
      value: "30",
      tail: "// event",
    });
    expect(partsOf("server_region europe #")).toMatchObject({ value: "europe", tail: "#" });
    expect(partsOf("round_time_minutes #30")).toMatchObject({ tail: "#30" });
  });

  it("is a part of the value without a blank before it", () => {
    expect(partsOf("server_region europe#1")).toMatchObject({ value: "europe#1" });
  });

  it("is a part of a text that goes on to the end of the line", () => {
    const texts = [
      "server_name Lineup #1 // EU",
      "server_welcome_message Join us at https://example.com #events",
      "server_intro_title Lineup #1",
      "server_intro_body Lineup #1",
      "map_name_override Farm #2",
      "server_autorestart_broadcasted_message Restart #1",
      "server_autoshutdown_broadcasted_message Good night #1",
      "rc broadcast Round #1 // go",
    ];
    for (const text of texts) {
      expect(lineOf(text)).toMatchObject({ value: text.slice(text.indexOf(" ") + 1), tail: "" });
    }
  });
});
