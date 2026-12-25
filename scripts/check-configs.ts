/**
 * Tries every control on real configs and checks what comes out, as the tests do with invented ones:
 *
 *     node scripts/check-configs.ts <folder>
 *     node scripts/check-configs.ts --git <repository> <folder in it>
 *
 * With `--git` it reads what the last commit holds, because a checkout can have other line endings.
 * It changes no file, and a config with many rounds takes minutes. The configs may hold passwords, so
 * it only prints counts and names of settings and of checks, never a value, a line or the text of an
 * error.
 */
import { execFileSync } from "node:child_process";
import { readdirSync, readFileSync } from "node:fs";
import { join, posix } from "node:path";
import { fileURLToPath } from "node:url";

import { runnerImport } from "vite";

import type * as CheckConfig from "../packages/holdfast-config-builder/test/support/check-config";

interface Folder {
  readonly names: readonly string[];
  readonly read: (name: string) => Uint8Array;
}

const checks = new URL(
  "../packages/holdfast-config-builder/test/support/check-config.ts",
  import.meta.url,
);
const { module } = await runnerImport<typeof CheckConfig>(fileURLToPath(checks), {
  configFile: false,
  logLevel: "error",
});
const { checkConfig, fileFor, importsIn } = module;

const { names, read } = folderFrom(process.argv.slice(2));
if (names.length === 0) throw new Error("There is no .txt file in this folder.");
const texts = new Map(names.map((name) => [name, new TextDecoder().decode(read(name))]));
const imported = new Set(
  [...texts.values()].flatMap(importsIn).map((path) => fileFor(path, names)),
);
const mains = names.filter((name) => !imported.has(name));

const failed = new Map<string, number>();
let edits = 0;
for (const name of mains) {
  const { files, rounds, edits: count, failures } = check(name);
  edits += count;
  for (const { control, check } of failures) {
    const what = `${control}: ${check}`;
    failed.set(what, (failed.get(what) ?? 0) + 1);
  }
  const all = `files: ${files}, rounds: ${rounds ?? "can't be told apart"}, edits: ${count}`;
  console.log(`${name}: ${all}, failures: ${failures.length}`);
}
const failures = [...failed.values()].reduce((sum, count) => sum + count, 0);
console.log(`All: ${mains.length}, edits: ${edits}, failures: ${failures}`);
for (const [what, count] of failed) console.log(`  ${count} × ${what}`);
if (failures > 0) process.exitCode = 1;

function check(name: string): Pick<CheckConfig.Checked, "files" | "rounds" | "edits"> & {
  readonly failures: readonly { readonly control: string; readonly check: string }[];
} {
  try {
    return checkConfig(name, names, read);
  } catch {
    // The error could have a line of the config in it.
    const failures = [{ control: "the config", check: "throws" }];
    return { files: 0, rounds: 0, edits: 0, failures };
  }
}

function folderFrom(args: readonly string[]): Folder {
  if (args[0] === "--git" && args.length === 3) return folderInGit(args[1]!, args[2]!);
  const [folder] = args;
  if (folder === undefined || args.length > 1) {
    throw new Error("Give a folder, or --git with a repository and a folder in it.");
  }
  const names = readdirSync(folder, { recursive: true, encoding: "utf8" })
    .map((name) => name.replaceAll("\\", "/"))
    .filter((name) => name.endsWith(".txt") && !name.startsWith(".git/"));
  return { names, read: (name) => new Uint8Array(readFileSync(join(folder, name))) };
}

function folderInGit(repository: string, folder: string): Folder {
  const git = (...args: string[]) =>
    execFileSync("git", ["-C", repository, ...args], { maxBuffer: 1 << 28 });
  const start = folder === "." ? "" : `${posix.normalize(folder).replace(/\/$/, "")}/`;
  const names = git("ls-tree", "-r", "-z", "--name-only", "HEAD", "--", start || ".")
    .toString("utf8")
    .split("\0")
    .filter((name) => name.endsWith(".txt"))
    .map((name) => name.slice(start.length));
  return { names, read: (name) => new Uint8Array(git("show", `HEAD:${start}${name}`)) };
}
