import { readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import { mapImage, PICTURES } from "../src/map-image";

const PUBLIC = fileURLToPath(new URL("../public/", import.meta.url));

describe("the pictures of the maps", () => {
  it.each([
    ["small", "sm"],
    ["large", "lg"],
  ] as const)("has an address for every %s picture in the folder, and no other", (size, folder) => {
    const files = readdirSync(`${PUBLIC}maps/${folder}`).map((name) => `maps/${folder}/${name}`);
    const addresses = [...PICTURES].map((map) => mapImage(map, size));
    expect(addresses.sort()).toEqual(files.map((file) => import.meta.env.BASE_URL + file).sort());
  });

  it("leaves a map without a picture to the editor", () => {
    expect(mapImage("SomebodysOwnMap", "small")).toBeUndefined();
    expect(mapImage("toString", "large")).toBeUndefined();
  });
});
