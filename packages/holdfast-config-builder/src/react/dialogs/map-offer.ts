/** Which maps and modes the map dialogs offer. */
import {
  knownAs,
  mapOf,
  MAPS,
  modeOf,
  MODES,
  type Era,
  type MapInfo,
  type ModeInfo,
} from "../../core/data/game";
import { valueOf } from "../../core/read";
import type { Config, Round } from "../../core/types";
import { nameOf } from "../../core/words";
import type { SelectOption } from "../ui";

export const ERA_NAMES: Readonly<Record<Era, string>> = {
  naw: "Nations at War",
  ww1: "Frontlines",
};

/** The era that the server is set to. Both when nobody can tell. */
export function erasOf({ server }: Config, round?: Round): readonly Era[] {
  const { frontlines_mode: frontlines } = server;
  if (frontlines.state === "set") return [frontlines.value ? "ww1" : "naw"];
  const mode = round && modeOf(valueOf(round.values.game_mode) ?? "");
  if (mode) return [mode.era];
  // Holdfast's own page says that a file without this setting means Nations at War.
  return frontlines.state === "unset" ? ["naw"] : ["naw", "ww1"];
}

export const isIn =
  (eras: readonly Era[]) =>
  ({ era }: MapInfo | ModeInfo): boolean =>
    eras.includes(era);

/** The modes that a map is listed for. A map that isn't in the list may have any of them. */
export function modesOf(map: string, eras: readonly Era[]): readonly ModeInfo[] {
  const listed = mapOf(map)?.modes;
  return listed ? MODES.filter(({ id }) => listed.includes(id)) : MODES.filter(isIn(eras));
}

/** `current`: the mode of the round, which stays a choice when the builder doesn't know it. */
export function modeOptions(
  modes: readonly ModeInfo[],
  current?: string,
): readonly SelectOption<string | null>[] {
  const options = modes.map(({ id, name, about }) => ({ value: id, name, about }));
  if (!current || modeOf(current)) return options;
  return [
    { value: current, name: nameOf("mode", current), about: "As written in the file" },
    ...options,
  ];
}

export function mapsLike(search: string): readonly MapInfo[] {
  const text = search.trim().toLowerCase();
  return MAPS.filter(({ id, name }) => {
    return name.toLowerCase().includes(text) || id.toLowerCase().includes(text);
  });
}

/** What was typed, if a file can have it as the name of a map that isn't in the list. */
export function otherMapIn(search: string): string | undefined {
  const text = search.trim();
  const isListed = MAPS.some(({ id, name }) => {
    return [id.toLowerCase(), name.toLowerCase()].includes(text.toLowerCase());
  });
  if (isListed || !/^[^\s#!"]+$/.test(text) || text.includes("//")) return undefined;
  return knownAs("map", text)?.id ?? text;
}
