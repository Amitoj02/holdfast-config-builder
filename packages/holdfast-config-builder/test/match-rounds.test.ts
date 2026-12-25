import { describe, expect, it } from "vitest";
import { matchRounds } from "../src/core/match-rounds";
import { openDoc, readConfig } from "../src/core/read";
import { writeRound } from "../src/core/write";
import { numbers } from "./support/numbers";

function read(main: string, shared: Record<string, string> = {}) {
  const files = Object.entries({ "main.txt": main, ...shared });
  return readConfig(
    openDoc({ entry: "main.txt", files: files.map(([name, text]) => ({ name, text })) }),
  );
}

const round = (...lines: string[]) =>
  ["!map_rotation start", ...lines, "!map_rotation end", ""].join("\n");

describe("the rounds of a changed text", () => {
  const map = (name: string, ...more: string[]) =>
    round(`map_name ${name}`, "game_mode ArmyBattlefield", ...more);
  const matches = (before: string[], after: string[]) =>
    matchRounds(read(before.join("\n")), read(after.join("\n")));
  const [farm, canyon, linburg, tropics] = [
    map("SpanishFarm"),
    map("Canyon"),
    map("Linburg"),
    map("Tropics"),
  ] as [string, string, string, string];

  it("are the same when nothing or only the space around them changes", () => {
    expect(matches([farm, canyon], [farm, canyon])).toEqual([0, 1]);
    expect(matches([farm, canyon], ["# New\n\n", farm.replaceAll("\n", "\r\n"), canyon])).toEqual([
      0, 1,
    ]);
    expect(matches([], [farm])).toEqual([null]);
    expect(matches([farm], [])).toEqual([]);
  });

  it("are found after they were moved, removed and added", () => {
    expect(matches([farm, canyon, linburg], [linburg, farm, canyon])).toEqual([2, 0, 1]);
    expect(matches([farm, canyon, linburg], [farm, linburg])).toEqual([0, 2]);
    expect(matches([farm, canyon], [linburg, farm, tropics, canyon])).toEqual([null, 0, null, 1]);
  });

  it("are found when a rotation has the same round more than once", () => {
    expect(matches([farm, canyon, farm], [canyon, farm])).toEqual([1, 2]);
    expect(matches([farm, farm, canyon], [farm, farm, farm, canyon])).toEqual([0, 1, null, 2]);
  });

  it("are found by map and mode after an edit", () => {
    const edited = map("Canyon", "friendly_fire true");

    expect(matches([farm, canyon, linburg], [edited, linburg, farm])).toEqual([1, 2, 0]);
    expect(matches([map("canyon")], [edited])).toEqual([0]);
  });

  it("are found by what else they say when a map is there more than once", () => {
    const early = map("Canyon", "round_time_minutes 10", "friendly_fire true", "damage_split 50");
    const late = map("Canyon", "round_time_minutes 40", "friendly_fire false", "damage_split 10");
    const edit = (text: string) => text.replace("!map_rotation end", "max_player_respawns 3\n$&");

    expect(matches([early, late], [edit(late), edit(early)])).toEqual([1, 0]);
    expect(matches([early, late], [canyon, edit(early), edit(late)])).toEqual([null, 0, 1]);
  });

  describe("with a twin on the same map", () => {
    const side = (attacker: string, defender: string, ...more: string[]) =>
      map("Highlands", `faction_attacking ${attacker}`, `faction_defending ${defender}`, ...more);
    const [first, second] = [side("French", "Prussian"), side("Prussian", "French")];
    const before = [farm, first, second, linburg];

    it("stay in their place when one gets the text of the other", () => {
      expect(matches(before, [farm, second, second, linburg])).toEqual([0, 1, 2, 3]);
      expect(matches(before, [farm, first, first, linburg])).toEqual([0, 1, 2, 3]);
      expect(matches(before, [farm, second, first, linburg])).toEqual([0, 2, 1, 3]);
    });

    it("do so when both get other numbers, and one of them the numbers of the other", () => {
      const at = (minutes: number) => side("French", "Prussian", `round_time_minutes ${minutes}`);
      expect(matches([at(20), at(30)], [at(30), at(40)])).toEqual([0, 1]);
      expect(matches([at(20), at(30)], [at(10), at(20)])).toEqual([0, 1]);
    });

    it("do so when more changes at the same time", () => {
      const later = side("Prussian", "French", "round_time_minutes 30");
      expect(matches(before, [farm, second, later, linburg])).toEqual([0, 1, 2, 3]);
      expect(matches(before, [canyon, farm, second, second, linburg])).toEqual([null, 0, 1, 2, 3]);
      expect(matches(before, [canyon, farm, second, later, linburg])).toEqual([null, 0, 1, 2, 3]);
      expect(matches(before, [second, second, linburg])).toEqual([1, 2, 3]);
      expect(matches(before, [linburg, farm, second, second])).toEqual([3, 0, 1, 2]);
    });

    it("have moved when they changed places, whatever else happens", () => {
      expect(matches(before, [canyon, farm, second, first, linburg])).toEqual([null, 0, 2, 1, 3]);
      expect(matches(before, [second, first, linburg])).toEqual([2, 1, 3]);
      expect(matches(before, [linburg, second, first])).toEqual([3, 2, 1]);
      const later = side("French", "Prussian", "round_time_minutes 30");
      expect(matches(before, [farm, second, later, linburg])).toEqual([0, 2, 1, 3]);
    });

    it("are the ones next to the same rounds when both could be meant", () => {
      const at = (minutes: number) => side("French", "Prussian", `round_time_minutes ${minutes}`);
      expect(matches([at(20), farm, at(30)], [farm, at(45)])).toEqual([1, 2]);
      expect(matches([at(20), farm, at(30)], [at(45), farm])).toEqual([0, 1]);
    });

    it("are known by the comments above them as well", () => {
      const [warm, final] = ["# Warm up\n", "# Final\n"];
      expect(matches([warm + first, final + first], [final + first, warm + first])).toEqual([1, 0]);
      expect(matches([warm + first, final + first], [final + first])).toEqual([1]);
      expect(matches([warm + first, second], [warm + second, second])).toEqual([0, 1]);
      expect(matches([warm + first, second], [warm + second, first])).toEqual([0, 1]);
    });

    it("have moved although the comments above them stayed", () => {
      const [warm, final] = ["# Warm up\n", "# Final\n"];
      const later = side("Prussian", "French", "round_time_minutes 30");
      expect(matches([warm + first, later], [warm + later, first])).toEqual([1, 0]);
      expect(matches([warm + first, final + second], [warm + second, first])).toEqual([1, 0]);
    });

    it("have moved although the comments of this tool number the places", () => {
      const at = (number: number, minutes: number) =>
        `# Round ${number}: Highlands, France attacks\n` +
        side("French", "Prussian", `round_time_minutes ${minutes}`);
      expect(matches([at(1, 20), at(2, 30)], [at(1, 30), at(2, 20)])).toEqual([1, 0]);
      expect(matches([at(1, 20), at(2, 30)], [at(1, 30)])).toEqual([1]);
    });

    it.each([
      ["a number", (place: number) => `# ------ ROUND ${place} ------\n`],
      ["a number and how many there are", (place: number) => `# Round ${place} of 2\n`],
      ["a time", (place: number) => `# ${19 + place}:30\n`],
    ])("have moved although the comments above them give each place %s", (_, comment) => {
      const [one, two] = [comment(1), comment(2)];
      expect(matches([one + first, two + second], [one + second, two + first])).toEqual([1, 0]);
      expect(matches([one + first, two + second], [one + second])).toEqual([1]);
      // Two that say the same are still told apart by it.
      expect(matches([one + first, two + first], [two + first])).toEqual([1]);
    });
  });

  it("are found by the rounds around them when the map changed as well", () => {
    expect(matches([farm, canyon, linburg], [farm, tropics, linburg])).toEqual([0, 1, 2]);
    expect(matches([farm, canyon], [linburg, farm, tropics])).toEqual([null, 0, 1]);
    expect(matches([farm, canyon, linburg], [tropics, canyon, linburg])).toEqual([0, 1, 2]);
    expect(matches([farm, canyon, linburg], [farm, canyon, tropics])).toEqual([0, 1, 2]);
  });

  describe("on another map", () => {
    const RULES = ["friendly_fire true", "damage_split 50", "round_time_minutes 20", "# Friday"];
    const OTHERS = ["friendly_fire false", "damage_split 10", "round_time_minutes 30", "# Sunday"];
    const old = map("Canyon", ...RULES);
    /** Another map, with so many of the old lines. */
    const withOld = (count: number) =>
      map("Tropics", ...RULES.slice(0, count), ...OTHERS.slice(count));

    it("are others when more than two of their other lines changed, however many are left", () => {
      const same = Array.from({ length: 20 }, (_, at) => `made_up_rule_${at} 1`);
      for (const more of [[], same]) {
        const before = [farm, map("Canyon", ...RULES, ...more), linburg];
        /** Another map, and only so many of the old rules. */
        const now = (count: number) =>
          map("Tropics", ...RULES.slice(0, count), ...OTHERS.slice(count), ...more);
        expect(matches(before, [farm, now(2), linburg])).toEqual([0, 1, 2]);
        expect(matches(before, [farm, now(1), linburg])).toEqual([0, null, 2]);
      }
      const longer = (...more: string[]) => map("Tropics", ...RULES, ...more);
      expect(matches([farm, old, linburg], [farm, longer("rc 1", "x"), linburg])).toEqual([
        0, 1, 2,
      ]);
      expect(matches([farm, old, linburg], [farm, longer("rc 1", "x", "y"), linburg])).toEqual([
        0,
        null,
        2,
      ]);
    });

    it("are new when they say what every new round says, because that is no sign", () => {
      const usual = (name: string, minutes = 20) => {
        const [, ...lines] = writeRound({ map_name: name, game_mode: "ArmyBattlefield" }, 2);
        return lines.join("\n").replace("minutes 20", `minutes ${minutes}`) + "\n";
      };
      const before = [farm, usual("Canyon", 45), linburg];
      expect(matches(before, [farm, usual("Tropics"), linburg])).toEqual([0, null, 2]);
      expect(matches(before, [farm, usual("Tropics", 45), linburg])).toEqual([0, 1, 2]);
      expect(matches(before, [farm, usual("Tropics", 50), linburg])).toEqual([0, 1, 2]);
    });

    it("are known by the lines of a shared file as well", () => {
      const reads = map("Canyon", "import shared.txt");
      const shared = { "shared.txt": `${RULES.join("\n")}\n` };
      const found = (after: string) =>
        matchRounds(read(`${reads}\n${farm}`, shared), read(`${after}\n${farm}`, shared));
      expect(found(withOld(4))).toEqual([0, 1]);
      expect(found(withOld(0))).toEqual([null, 1]);
    });

    it("are found between rounds that are new", () => {
      const [first, second, third] = ["one", "two", "three"].map((name) =>
        map("Linburg", `rc ${name} 1`, `rc ${name} 2`),
      ) as [string, string, string];
      const own = map("Canyon", "damage_split 10", "minimum_players 1");
      const changed = withOld(4);
      expect(matches([own, old, own], [first, changed, second])).toEqual([null, 1, null]);
      expect(matches([old, farm], [first, changed, farm])).toEqual([null, 0, 1]);
      expect(matches([farm, old], [farm, first, second, changed, third])).toEqual([
        0,
        null,
        null,
        1,
        null,
      ]);
      expect(matches([farm, own, old, own, linburg], [farm, changed, linburg])).toEqual([0, 2, 4]);
    });

    it("stay in their order when all of them say the same", () => {
      const same = (...names: string[]) => names.map((name) => map(name, ...RULES));
      const before = same("Highlands", "Causeways", "Sharpton");
      const now = same("EdenCreek", "FortPierre", "Linburg");
      const fresh = map("Tropics", ...OTHERS);
      expect(matches(before, now)).toEqual([0, 1, 2]);
      expect(matches([...before, farm], [now[0]!, fresh, now[2]!, farm])).toEqual([0, null, 2, 3]);
      expect(matches([...before.slice(1), farm], [...now, farm])).toEqual([0, 1, null, 2]);
      expect(matches(before, [...before.slice(1), now[0]!])).toEqual([1, 2, null]);
    });
  });

  it("keep their ids when they are moved, removed, added and edited at once", () => {
    const next = numbers(612);
    const names = ["SpanishFarm", "Canyon", "Linburg"];
    let count = 0;
    /** A round with numbers that no other one has. */
    const fresh = () => {
      const own = Array.from({ length: 6 }, (_, at) => `made_up_rule_${at} ${(count += 1)}`);
      return map(names[next(names.length)]!, ...own);
    };

    for (let run = 0; run < 300; run++) {
      const before = Array.from({ length: 2 + next(9) }, fresh);
      const kept: { was: number | null; text: string }[] = before.map((text, was) => ({
        was,
        text: next(2) === 0 ? text : text.replace(/_rule_\d .*/, `_rule_0 ${(count += 1)}`),
      }));
      for (let times = next(3); times > 0; times--) kept.splice(next(kept.length), 1);
      for (let times = next(3); times > 0; times--) {
        kept.splice(next(kept.length + 1), 0, ...kept.splice(next(kept.length), 1));
      }
      for (let times = next(3); times > 0; times--) {
        kept.splice(next(kept.length + 1), 0, { was: null, text: fresh() });
      }

      const found = matches(
        before,
        kept.map(({ text }) => text),
      );
      const isThere = new Set(kept.map(({ was }) => was));
      const mapIn = (text: string) => /map_name (\w+)/.exec(text)![1];
      for (const [at, { was, text }] of kept.entries()) {
        const match = found[at]!;
        if (was !== null) expect(match).toBe(was);
        else if (match !== null) {
          // A new round can take the place of one that is gone when it is on the same map.
          expect(isThere.has(match)).toBe(false);
          expect(mapIn(before[match]!)).toBe(mapIn(text));
        }
      }
    }
  });
});
