import { readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { readConfigFile, type ConfigFile, type ConfigFiles } from "../../src/core/files";

const FOLDER = fileURLToPath(new URL("../files/", import.meta.url));

/** All files of `test/files`, with their paths written as in an import. */
const NAMES = readdirSync(FOLDER, { recursive: true, encoding: "utf8" })
  .map((name) => name.replaceAll("\\", "/"))
  .filter((name) => name.endsWith(".txt"))
  .sort();

/** The main files among them. Those that start with `read-` belong to the test of the reader. */
export const CONFIGS: readonly string[] = NAMES.filter((name) => !/^read-|\//.test(name));

export function readBytes(name: string): Uint8Array {
  return new Uint8Array(readFileSync(FOLDER + name));
}

/** A main file from `test/files` with the shared files that it reads, as far as they are there. */
export function readTestConfig(entry: string): ConfigFiles {
  return withShared(entry, NAMES, readBytes);
}

/** A main file with every file that it reads and that is one of `names`. */
export function withShared(
  entry: string,
  names: readonly string[],
  read: (name: string) => Uint8Array,
): ConfigFiles {
  const files = new Map<string, ConfigFile>();
  const add = (name: string | undefined): void => {
    if (name === undefined || files.has(name)) return;
    const file = readConfigFile(name, read(name));
    files.set(name, file);
    for (const path of importsIn(file.text)) add(fileFor(path, names));
  };
  add(entry);
  return { entry, files: [...files.values()] };
}

export function importsIn(text: string): readonly string[] {
  return Array.from(text.matchAll(/^\uFEFF?[ \t]*import[ \t]+(\S+)/gimu), ([, path = ""]) => path);
}

/** The file that an import means, among the names of all files. */
export function fileFor(path: string, names: readonly string[]): string | undefined {
  const plain = path.replaceAll("\\", "/").replace(/^(?:\.\/)+/, "");
  return (
    names.find((name) => name === plain) ??
    names.find((name) => name.toLowerCase() === plain.toLowerCase())
  );
}
