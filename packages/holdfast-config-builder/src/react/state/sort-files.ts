/** Makes a config out of files that somebody chose, in any order. */
import { settingOf } from "../../core/data/settings";
import type { ConfigFile, ConfigFiles } from "../../core/files";
import { readLines } from "../../core/lines";
import { list, plural } from "../../core/words";

/** A file that can be the main one, with what tells it apart from the others. */
export interface MainFile {
  readonly file: ConfigFile;
  readonly about: string;
}

export type SortedFiles =
  | {
      readonly kind: "config";
      readonly files: ConfigFiles;
      /** Files that it doesn't read. */
      readonly leftOut: readonly ConfigFile[];
    }
  /** More than one file can be the main one. */
  | { readonly kind: "ask"; readonly choices: readonly MainFile[] }
  | { readonly kind: "none"; readonly why: string };

/** Finds the main file, unless `main` says which one it is, and gives the others the names it uses. */
export function sortFiles(files: readonly ConfigFile[], main?: ConfigFile): SortedFiles {
  const [entry = main, ...others] = main ? [] : mainFilesIn(files);
  if (entry === undefined) return { kind: "none", why: whyNoConfig(files) };
  if (others.length > 0) return { kind: "ask", choices: [entry, ...others].map(describe) };

  const read = readBy(entry, files);
  const used = new Set([entry.name, ...read.map(({ from }) => from)]);
  return {
    kind: "config",
    files: { entry: nameOf(entry), files: [{ ...entry, name: nameOf(entry) }, ...namedIn(read)] },
    leftOut: files.filter(({ name }) => !used.has(name)),
  };
}

/** Those of the files that these `import` lines mean, under the names that the lines have for them. */
export function filesFor(
  paths: readonly string[],
  files: readonly ConfigFile[],
): readonly ConfigFile[] {
  return namedIn(match(paths, files, ""));
}

/** A shared file has none. */
export function hasRounds(file: ConfigFile): boolean {
  return factsOf(file).rounds > 0;
}

// ── The main file ──

/** The files that can be the main one: they have rounds, and no other file reads them. */
function mainFilesIn(files: readonly ConfigFile[]): readonly ConfigFile[] {
  const isRead = (file: ConfigFile) =>
    files.some((other) => other !== file && readBy(other, [file]).length > 0);
  const withRounds = files.filter(hasRounds);
  if (withRounds.length > 0) {
    const free = withRounds.filter((file) => !isRead(file));
    return free.length > 0 ? free : withRounds;
  }
  // Without a round, it is at least one that says something about the whole server.
  return files.filter((file) => factsOf(file).hasServerSettings && !isRead(file));
}

interface Facts {
  readonly rounds: number;
  readonly imports: readonly string[];
  readonly hasServerSettings: boolean;
  readonly hasSettings: boolean;
}

function factsOf({ text }: ConfigFile): Facts {
  const lines = readLines(text);
  const settings = lines.flatMap(({ kind, key }) => (kind === "setting" ? [settingOf(key)] : []));
  return {
    rounds: lines.filter(({ kind }) => kind === "start").length,
    imports: lines.filter(({ kind }) => kind === "import").map(({ value }) => value),
    hasServerSettings: settings.some((setting) => setting?.scope === "global"),
    hasSettings: settings.some((setting) => setting !== undefined),
  };
}

function describe(file: ConfigFile): MainFile {
  const { rounds, imports } = factsOf(file);
  const shared = new Set(imports.map(plain)).size;
  const parts = [plural(rounds, "round"), shared > 0 && `reads ${plural(shared, "shared file")}`];
  return { file, about: parts.filter((part) => part !== false).join(", ") };
}

function whyNoConfig(files: readonly ConfigFile[]): string {
  const names = list(files.map(nameOf));
  const isOne = files.length === 1;
  if (files.every((file) => factsOf(file).hasSettings)) {
    return isOne
      ? `${names} has rules and no rounds. It looks like a shared file, so open it together with the config that reads it.`
      : `${names} have rules and no rounds. They look like shared files, so open them together with the config that reads them.`;
  }
  return `${names} ${isOne ? "has" : "have"} no rounds and no server settings, so ${isOne ? "it isn't a config" : "they aren't configs"}.`;
}

// ── Shared files ──

/** A chosen file, and the name that an `import` line has for it. */
interface Match {
  readonly from: string;
  readonly path: string;
  readonly file: ConfigFile;
}

/** The files that a file imports, and those that these import. */
function readBy(entry: ConfigFile, files: readonly ConfigFile[]): readonly Match[] {
  const found: Match[] = [];
  const queue = [entry];
  for (const reader of queue) {
    const others = files.filter(({ name }) => {
      return name !== entry.name && found.every(({ from }) => from !== name);
    });
    // Every path starts at the folder of the main file.
    for (const next of match(factsOf(reader).imports, others, folderOf(entry))) {
      found.push(next);
      queue.push(next.file);
    }
  }
  return found;
}

function match(
  imports: readonly string[],
  files: readonly ConfigFile[],
  folder: string,
): readonly Match[] {
  const paths = [...new Map(imports.map((path) => [plain(path), path])).values()];
  const found = paths.flatMap((path) => {
    const file = fileFor(path, files, folder);
    return file ? [{ from: file.name, path, file }] : [];
  });
  // A file without its folder can fit two lines, and then nobody can tell which of them means it.
  return found.filter(({ from }) => found.filter((other) => other.from === from).length === 1);
}

function fileFor(
  path: string,
  files: readonly ConfigFile[],
  folder: string,
): ConfigFile | undefined {
  const wanted = plain(path);
  const exact = files.find(({ name }) => plain(name) === plain(folder + path));
  if (exact) return exact;
  // The window for picking files tells no folders, and then the end of the path has to do.
  const alike = files.filter(({ name }) => {
    return isEndOf(plain(name), wanted) || (folder === "" && isEndOf(wanted, plain(name)));
  });
  return alike.length === 1 ? alike[0] : undefined;
}

function isEndOf(end: string, path: string): boolean {
  return path === end || path.endsWith(`/${end}`);
}

function namedIn(matches: readonly Match[]): readonly ConfigFile[] {
  return matches.map(({ path, file }) => ({ ...file, name: path }));
}

/** A path for comparing it with others. */
function plain(path: string): string {
  return path
    .replaceAll("\\", "/")
    .replace(/^(?:\.{0,2}\/)+/, "")
    .toLowerCase();
}

function folderOf({ name }: ConfigFile): string {
  return name.slice(0, name.lastIndexOf("/") + 1);
}

function nameOf({ name }: ConfigFile): string {
  return name.slice(name.lastIndexOf("/") + 1);
}
