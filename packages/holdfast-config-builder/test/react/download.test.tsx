// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { readConfigFile } from "../../src/core/files";
import { download, folderOf, nameWithoutFolders } from "../../src/react/download";
import { catchDownloads, type Downloads } from "./downloads";

let downloads: Downloads;
beforeEach(() => {
  downloads = catchDownloads();
});
afterEach(() => {
  vi.useRealTimers();
});

const file = (name: string, text: string) => ({ name, text });

describe("the name of a download", () => {
  it.each([
    ["friday.txt", "friday.txt", ""],
    ["shared/event-rules.txt", "event-rules.txt", "shared"],
    ["./shared/event-rules.txt", "event-rules.txt", "shared"],
    ["configs\\shared\\rules.txt", "rules.txt", "configs\\shared"],
    ["./friday.txt", "friday.txt", ""],
  ])("of %s has no folder, because a browser can't make one", (path, name, folder) => {
    expect(nameWithoutFolders(path)).toBe(name);
    expect(folderOf(path)).toBe(folder);
  });
});

describe("a download", () => {
  it("has the bytes of the file, with its mark, its line endings and its old letters", async () => {
    const [marked, old] = [
      Uint8Array.of(0xef, 0xbb, 0xbf, 0x61, 0x0d, 0x0a, 0x62, 0x0a, 0xc3, 0xa9),
      Uint8Array.of(0x63, 0x61, 0x66, 0xe9, 0x0d),
    ];
    await download([readConfigFile("marked.txt", marked)]);
    await download([readConfigFile("old.txt", old)]);
    expect(await downloads.bytes()).toEqual([
      ["marked.txt", [...marked]],
      ["old.txt", [...old]],
    ]);
  });

  it("leaves time between several files, or the browser drops all but one", async () => {
    vi.useFakeTimers();
    const isDone = vi.fn();
    void download([file("a.txt", "1"), file("b.txt", "2"), file("c.txt", "3")]).then(isDone);
    expect(downloads.names).toEqual(["a.txt"]);
    await vi.advanceTimersByTimeAsync(499);
    expect(downloads.names).toEqual(["a.txt"]);
    await vi.advanceTimersByTimeAsync(1);
    expect(downloads.names).toEqual(["a.txt", "b.txt"]);
    expect(isDone).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(500);
    expect(downloads.names).toEqual(["a.txt", "b.txt", "c.txt"]);
    expect(isDone).toHaveBeenCalledOnce();
  });

  it("doesn't start when one of the files can't be written", () => {
    const files = [
      file("a.txt", "1"),
      { name: "old.txt", text: "東", encoding: "latin-1" as const },
    ];
    expect(() => download(files)).toThrow("old.txt is in an old encoding that has no “東”.");
    expect(downloads.names).toEqual([]);
  });

  it("gives the memory back, but not before a slow browser has read the file", async () => {
    vi.useFakeTimers();
    await download([file("a.txt", "1")]);
    await vi.advanceTimersByTimeAsync(30_000);
    expect(downloads.released).toBe(0);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(downloads.released).toBe(1);
  });
});
