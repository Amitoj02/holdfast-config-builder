import { SETTINGS, type SettingFacts } from "./generated/settings";

export { KNOWLEDGE } from "./generated/settings";

/** What is known about one setting. */
export interface Setting extends SettingFacts {
  readonly isSecret: boolean;
  /** Its value goes on to the end of the line, so a `#` in it is part of the text. */
  readonly isText: boolean;
  /** An official page has it as it is written here. Only these are written into new files. */
  readonly isVerified: boolean;
}

const BY_NAME: ReadonlyMap<string, Setting> = new Map(
  SETTINGS.map((facts) => [
    facts.name.toLowerCase(),
    {
      ...facts,
      isSecret: facts.kind === "secret",
      isText: facts.kind === "text",
      isVerified: facts.status === "verified",
    },
  ]),
);

/** Looks up a setting in any letter case. Undefined when nobody has documented it. */
export function settingOf(name: string): Setting | undefined {
  return BY_NAME.get(name.toLowerCase());
}
