import { readFiles, type ChosenFiles, type FileOnDevice } from "../state/chosen-files";

/** A folder with more text files than this is probably not the one with the configs. */
const MOST_FILES = 300;

/**
 * Reads what was dropped, with everything that is in a dropped folder. The list of a drop is empty as
 * soon as its event is over, so this has to be called right away.
 */
export async function readDrop(data: DataTransfer): Promise<ChosenFiles> {
  const entries = [...data.items].flatMap((item) => {
    const entry = item.webkitGetAsEntry?.();
    return entry ? [entry] : [];
  });
  if (entries.length === 0) {
    return readFiles([...data.files].map((file) => ({ path: file.name, file })));
  }
  const found: FileOnDevice[] = [];
  try {
    for (const entry of entries) await collect(entry, found);
  } catch {
    return {
      files: [],
      refused: ["The files can't be read. They may have been moved or deleted."],
    };
  }
  if (found.length > MOST_FILES) {
    return { files: [], refused: ["That folder holds too many files. Drop only your configs."] };
  }
  if (found.length === 0) return { files: [], refused: ["There is no .txt file in that folder."] };
  return readFiles(found);
}

async function collect(entry: FileSystemEntry, found: FileOnDevice[]): Promise<void> {
  if (found.length > MOST_FILES) return;
  const path = entry.fullPath.replace(/^\//, "");
  if (isFile(entry)) {
    const isWanted = !path.includes("/") || path.toLowerCase().endsWith(".txt");
    if (isWanted) found.push({ path, file: await fileOf(entry) });
  } else if (isFolder(entry) && !entry.name.startsWith(".")) {
    for (const child of await childrenOf(entry)) await collect(child, found);
  }
}

const isFile = (entry: FileSystemEntry): entry is FileSystemFileEntry => entry.isFile;
const isFolder = (entry: FileSystemEntry): entry is FileSystemDirectoryEntry => entry.isDirectory;

function fileOf(entry: FileSystemFileEntry): Promise<File> {
  return new Promise((resolve, reject) => {
    entry.file(resolve, reject);
  });
}

/** The browser gives them in portions, until one is empty. */
async function childrenOf(folder: FileSystemDirectoryEntry): Promise<readonly FileSystemEntry[]> {
  const reader = folder.createReader();
  const children: FileSystemEntry[] = [];
  for (;;) {
    const portion = await new Promise<readonly FileSystemEntry[]>((resolve, reject) => {
      reader.readEntries(resolve, reject);
    });
    if (portion.length === 0) return children;
    children.push(...portion);
  }
}
