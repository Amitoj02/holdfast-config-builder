import { toBytes, type ConfigFile } from "../core/files";

/** Browsers drop a download that starts right after another one. */
const PAUSE = 500;
/** How long a browser may take to read a file, for example while it asks where to put it. */
const KEEP_TIME = 60_000;

/** The name of a file without its folders, because a browser can't make any. */
export function nameWithoutFolders(path: string): string {
  return path.split(/[/\\]/).at(-1)!;
}

/** The folder that a file belongs in, or nothing when it lies next to the main file. */
export function folderOf(path: string): string {
  return path
    .slice(0, -nameWithoutFolders(path).length)
    .replace(/^(?:\.[/\\])+/, "")
    .replace(/[/\\]$/, "");
}

/**
 * Hands files to the browser one after another, byte for byte. Throws before the first one when one
 * of them can't be written.
 */
export function download(files: readonly ConfigFile[]): Promise<void> {
  return handOver(files.map((file) => [nameWithoutFolders(file.name), toBytes(file)] as const));
}

async function handOver(
  files: readonly (readonly [name: string, bytes: Uint8Array<ArrayBuffer>])[],
): Promise<void> {
  for (const [at, [name, bytes]] of files.entries()) {
    if (at > 0) await new Promise((done) => setTimeout(done, PAUSE));
    const address = URL.createObjectURL(new Blob([bytes], { type: "text/plain" }));
    const link = document.createElement("a");
    link.href = address;
    link.download = name;
    link.click();
    setTimeout(() => URL.revokeObjectURL(address), KEEP_TIME);
  }
}
