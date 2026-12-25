import { describe, expect, it } from "vitest";
import { KNOWN_NAMES } from "../src/core/data/game";
import { hiddenPartsOf, replaceParts } from "../src/core/secret-parts";
import { examples, names } from "./files/hidden-parts.json";

describe("the parts that a server hides by the same rules", () => {
  it.each(examples)("are $about", ({ text, shown }) => {
    const files = { entry: "friday.txt", files: [{ name: "friday.txt", text: text.join("\n") }] };
    const covered = text.map((line) => replaceParts(line, hiddenPartsOf(line, files), () => "•"));

    expect(covered).toEqual(shown);
  });

  // Shorter ones are readable without being known, because no value that short is hidden in a rule.
  it("aren't the names of the game, which are the same ones there", () => {
    expect([...KNOWN_NAMES].filter((name) => name.length >= 6).sort()).toEqual(names);
  });
});
