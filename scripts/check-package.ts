/**
 * Checks that other projects can use the package. Run `npm run build` before it:
 *
 *     node scripts/check-package.ts
 *
 * It takes what `npm pack` makes, looks for files that are missing or don't belong in it, and puts it
 * into two projects outside this repository: one with React and one without. There it compiles what is
 * in `scripts/package-check`, once for each way in which TypeScript can look for a package, and lets
 * Node.js run the script that uses the core.
 */
import { execFileSync, execSync, spawnSync } from "node:child_process";
import { cpSync, existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";

const SETTINGS = [
  { module: "esnext", moduleResolution: "bundler" },
  { module: "node16", moduleResolution: "node16" },
  { module: "nodenext", moduleResolution: "nodenext" },
];
/** The projects, and what they have besides the package. */
const PROJECTS = {
  "with-react": ["@types/react", "@types/react-dom", "csstype"],
  "without-react": [],
};

const pathOf = (path: string) => fileURLToPath(new URL(`../${path}`, import.meta.url));
const tsc = pathOf("node_modules/typescript/bin/tsc");
const source = pathOf("packages/holdfast-config-builder");
if (!existsSync(join(source, "dist/index.d.ts"))) {
  throw new Error("The package is not built yet. Run npm run build first.");
}

const folder = mkdtempSync(join(tmpdir(), "holdfast-config-builder-"));
try {
  // Without its scripts, because one of them would build the package again.
  execSync(`npm pack --ignore-scripts --offline --silent --pack-destination "${folder}"`, {
    cwd: source,
    stdio: ["ignore", "ignore", "inherit"],
  });
  const [archive = ""] = readdirSync(folder);
  // Some versions of tar take the "C:" of a whole path for the name of another computer.
  execFileSync("tar", ["-xzf", archive], { cwd: folder });
  const packed = join(folder, "package");
  checkFiles(packed);

  cpSync(pathOf("scripts/package-check"), folder, { recursive: true });
  for (const [name, modules] of Object.entries(PROJECTS)) {
    const project = join(folder, name);
    cpSync(packed, join(project, "node_modules/holdfast-config-builder"), { recursive: true });
    for (const path of modules.map((module) => `node_modules/${module}`)) {
      cpSync(pathOf(path), join(project, path), { recursive: true, dereference: true });
    }
    for (const { module, moduleResolution } of SETTINGS) {
      const options = ["--module", module, "--moduleResolution", moduleResolution];
      run(`${name}, ${moduleResolution}`, [tsc, "--project", project, ...options]);
    }
  }
  run("The core in Node.js", [join(folder, "without-react/script.ts")]);
} finally {
  rmSync(folder, { recursive: true });
}

function checkFiles(packed: string): void {
  const files = filesIn(packed);
  const { exports } = JSON.parse(readFileSync(join(packed, "package.json"), "utf8")) as {
    exports: Record<string, string | Record<string, string>>;
  };
  const fontRules = readFileSync(join(source, "src/react/styles/fonts.css"), "utf8");
  const fonts = fontRules.match(/[^/"]+\.woff2/g) ?? [];
  const needed = [
    "LICENSE",
    "README.md",
    "THIRD_PARTY_NOTICES.md",
    "dist/style.css",
    ...Object.values(exports)
      .flatMap((target) => (typeof target === "string" ? target : Object.values(target)))
      .map((path) => path.replace("./", "")),
    ...fonts.map((name) => `dist/fonts/${name}`),
  ];
  // Each file of the source becomes up to three files. One that only has types becomes one.
  const built = filesIn(join(source, "src"))
    .filter((name) => /\.tsx?$/.test(name))
    .map((name) => `dist/${name.replace(/\.tsx?$/, "")}`)
    .flatMap((name) => [`${name}.js`, `${name}.js.map`, `${name}.d.ts`]);
  const known = new Set([...needed, ...built]);
  const missing = needed.filter((name) => !files.includes(name));
  const foreign = files.filter((name) => !known.has(name));
  report(`${files.length} files in the package`, missing.length + foreign.length === 0);
  for (const name of missing) console.log(`  ${name} is missing`);
  for (const name of foreign) console.log(`  ${name} doesn't belong there`);
}

function filesIn(folder: string): readonly string[] {
  return readdirSync(folder, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => relative(folder, join(entry.parentPath, entry.name)).replaceAll("\\", "/"));
}

function run(what: string, args: readonly string[]): void {
  report(what, spawnSync(process.execPath, args, { stdio: "inherit" }).status === 0);
}

function report(what: string, isRight: boolean): void {
  console.log(`${what}: ${isRight ? "fine" : "WRONG"}`);
  if (!isRight) process.exitCode = 1;
}
