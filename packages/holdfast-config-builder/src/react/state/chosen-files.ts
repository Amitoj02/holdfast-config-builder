/** Files from this device. They are only read here and never sent anywhere. */
import { readConfigFile, type ConfigFile } from "../../core/files";

/** No config is even close to it, and a larger file would only make the browser slow. */
const MOST_BYTES = 1024 * 1024;

export interface ChosenFiles {
  /** Under the path that the browser tells, which is often no more than the name. */
  readonly files: readonly ConfigFile[];
  /** Why others can't be used, a sentence for each. */
  readonly refused: readonly string[];
}

export interface FileOnDevice {
  readonly path: string;
  readonly file: File;
}

/** Opens the window of the system for picking files. Nothing follows when it is closed again. */
export function pickFiles({ isMultiple }: { readonly isMultiple: boolean }): Promise<ChosenFiles> {
  const input = document.createElement("input");
  input.type = "file";
  input.accept = ".txt,text/plain";
  input.multiple = isMultiple;
  // Some browsers forget it, or never tell what was chosen, unless it is on the page.
  input.hidden = true;
  document.body.append(input);
  return new Promise((resolve) => {
    input.addEventListener("cancel", () => input.remove());
    input.addEventListener("change", () => {
      input.remove();
      const files = [...(input.files ?? [])];
      resolve(readFiles(files.map((file) => ({ path: file.name, file }))));
    });
    input.click();
  });
}

export async function readFiles(chosen: readonly FileOnDevice[]): Promise<ChosenFiles> {
  const files: ConfigFile[] = [];
  const refused: string[] = [];
  for (const { path, file } of chosen) {
    const read = await readFile(path, file);
    if (typeof read === "string") refused.push(read);
    else files.push(read);
  }
  return { files, refused };
}

/** The file, or why it can't be used. */
async function readFile(path: string, file: File): Promise<ConfigFile | string> {
  if (file.size > MOST_BYTES) {
    return `${file.name} is larger than 1 MB. A config is a lot smaller than that.`;
  }
  let bytes: Uint8Array;
  try {
    bytes = new Uint8Array(await file.arrayBuffer());
  } catch {
    return `${file.name} can't be read. It may have been moved or deleted.`;
  }
  // No text has such a byte, and nearly every other kind of file does.
  if (bytes.includes(0)) return `${file.name} isn't a plain text file.`;
  const read = readConfigFile(path, bytes);
  return /[^\s\uFEFF]/.test(read.text) ? read : `${file.name} is empty.`;
}
