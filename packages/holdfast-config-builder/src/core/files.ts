/** One file of a config. */
export interface ConfigFile {
  /** The path as `import` names it, or the name of the main file. */
  readonly name: string;
  /** The whole text, character for character, with its line endings and its byte order mark. */
  readonly text: string;
  /** Files that aren't valid UTF-8 are read byte by byte, so that they can be written back as they were. */
  readonly encoding?: "latin-1";
}

/** A main file together with the files that it imports. */
export interface ConfigFiles {
  /** The name of the main file. */
  readonly entry: string;
  readonly files: readonly ConfigFile[];
}

export function fileOf(config: ConfigFiles, name: string): ConfigFile | undefined {
  return config.files.find((file) => file.name === name);
}

/**
 * Reads a file without losing a byte. {@link toBytes} gives the same bytes back. Throws for one that
 * isn't plain text, such as a picture or text in UTF-16.
 */
export function readConfigFile(name: string, bytes: Uint8Array): ConfigFile {
  // Letters in UTF-16 have such a byte too. No password could be found between them.
  if (bytes.includes(0)) throw new TypeError(`${name} isn't a plain text file.`);
  try {
    return { name, text: new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(bytes) };
  } catch {
    // TextDecoder has no decoder for this: what it calls latin1 is windows-1252, which changes bytes.
    let text = "";
    for (let at = 0; at < bytes.length; at += 8192) {
      text += String.fromCharCode(...bytes.subarray(at, at + 8192));
    }
    return { name, text, encoding: "latin-1" };
  }
}

/** Why a file can't have a text, or null when it can. */
export function whyUnwritable({ name, encoding }: ConfigFile, text: string): string | null {
  if (text.includes("\0")) {
    return "One of these characters can't stand in a config file. Type the text instead of pasting it.";
  }
  return encoding !== undefined && /[\u0100-\uFFFF]/.test(text)
    ? `${name} is an old kind of text file that can't hold one of these characters. Plain letters, numbers and signs work.`
    : null;
}

/** The bytes of a file. Throws when the file's encoding has no byte for one of its characters. */
export function toBytes(file: ConfigFile): Uint8Array<ArrayBuffer> {
  if (file.encoding === undefined) return new TextEncoder().encode(file.text);
  return Uint8Array.from(file.text, (character) => {
    const code = character.charCodeAt(0);
    if (character.length > 1 || code > 255) {
      throw new RangeError(`${file.name} is in an old encoding that has no “${character}”.`);
    }
    return code;
  });
}
