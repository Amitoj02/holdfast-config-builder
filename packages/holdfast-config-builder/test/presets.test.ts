import { describe, expect, it } from "vitest";

import { mapOf } from "../src/core/data/game";
import type { ConfigFiles } from "../src/core/files";
import { longSample, PRESETS, sampleConfig } from "../src/core/presets";

const textOf = ({ entry, files }: ConfigFiles): string =>
  files.find(({ name }) => name === entry)?.text ?? "";

/** The rounds of a new file as maps from the name of a setting to its value. */
const roundsOf = (config: ConfigFiles): readonly ReadonlyMap<string, string>[] =>
  textOf(config)
    .split("!map_rotation start\n")
    .slice(1)
    .map(
      (block) =>
        new Map(
          block.split("\n").map((line) => {
            const [name = "", ...value] = line.split(" ");
            return [name, value.join(" ")];
          }),
        ),
    );

describe("sampleConfig", () => {
  it("opens the four rounds of a Friday night", () => {
    const { name, files } = sampleConfig();
    expect([name, files.entry]).toEqual(["Friday Lineup", "friday-lineup.txt"]);
    expect(textOf(files).match(/^# Round .*$/gm)).toEqual([
      "# Round 1: Spanish Farm, France attacks",
      "# Round 2: Highlands, Prussia attacks",
      "# Round 3: Fort Christina, Britain attacks",
      "# Round 4: Causeways, Britain attacks",
    ]);
    const read = (setting: string) => roundsOf(files).map((round) => round.get(setting));
    expect(read("game_mode")).toEqual([
      "ArmyBattlefield",
      "ArmyBattlefield",
      "ArmySiege",
      "ArmyConquest",
    ]);
    expect(read("round_time_minutes")).toEqual(["20", "25", "25", "20"]);
    expect(read("faction_defending")).toEqual(["British", "French", "French", "French"]);
    expect(read("wave_spawn_time_seconds")).toEqual(["10", "10", "15", "12"]);
    expect(read("reinforcements_per_faction")).toEqual(["500", "500", "390", undefined]);
    expect(read("damage_split")).toEqual([undefined, undefined, "50", undefined]);
    expect(read("conquest_max_tickets")).toEqual([undefined, undefined, undefined, "2500"]);
    expect(read("population_low_playable")).toEqual(["true", "true", "true", "false"]);
  });

  it("has one problem to find: more spawn protection than the game allows", () => {
    expect(
      roundsOf(sampleConfig().files).map((round) => round.get("spawn_immunity_timer")),
    ).toEqual(["5", "5", "5", "8"]);
  });
});

describe("longSample", () => {
  it("has 30 rounds with their documented modes", () => {
    const { name, files } = longSample();
    expect([name, files.entry]).toEqual(["Weekend marathon", "weekend-marathon.txt"]);
    const rounds = roundsOf(files);
    expect(rounds).toHaveLength(30);
    for (const round of rounds) {
      expect(mapOf(round.get("map_name") ?? "")?.modes).toContain(round.get("game_mode"));
      expect(round.get("faction_attacking")).not.toBe(round.get("faction_defending"));
    }
  });
});

describe("PRESETS", () => {
  it.each(PRESETS)("$name is called after its config and shows maps that are known", (preset) => {
    const { entry, files } = preset.files();
    expect(entry).toBe(`${preset.configName.toLowerCase().replaceAll(" ", "-")}.txt`);
    expect(files).toHaveLength(1);
    expect(textOf(preset.files()).startsWith(`# ${preset.configName}\n`)).toBe(true);
    expect(preset.maps.filter((map) => mapOf(map) === undefined)).toEqual([]);
  });

  it("plays the line battle twice on one map with the sides swapped", () => {
    const config = PRESETS.find(({ id }) => id === "line")?.files();
    const [first, second] = config === undefined ? [] : roundsOf(config);
    expect(first?.get("map_name")).toBe(second?.get("map_name"));
    expect(first?.get("faction_attacking")).toBe(second?.get("faction_defending"));
    expect(first?.get("faction_defending")).toBe(second?.get("faction_attacking"));
  });

  it("switches only the Frontlines server to Frontlines", () => {
    const switched = PRESETS.filter(({ files }) => textOf(files()).includes("\nfrontlines_mode "));
    expect(switched.map(({ id }) => id)).toEqual(["ww1"]);
  });

  it("gives new files each time, so one config can't change the next", () => {
    for (const { files } of PRESETS) {
      expect(files()).toEqual(files());
      expect(files()).not.toBe(files());
    }
  });
});
