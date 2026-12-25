/** Catches what the editor hands to the browser. jsdom can't download anything. */
import { vi } from "vitest";

export type Downloads = ReturnType<typeof catchDownloads>;

export function catchDownloads() {
  const blobs = new Map<string, Blob>();
  const caught: { readonly name: string; readonly blob: Blob }[] = [];
  let released = 0;
  URL.createObjectURL = (blob) => {
    const address = `blob:${blobs.size}`;
    blobs.set(address, blob as Blob);
    return address;
  };
  URL.revokeObjectURL = () => {
    released += 1;
  };
  vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (
    this: HTMLAnchorElement,
  ) {
    caught.push({ name: this.download, blob: blobs.get(this.href)! });
  });
  return {
    get names(): readonly string[] {
      return caught.map(({ name }) => name);
    },
    get released(): number {
      return released;
    },
    /** The name and the text of every file. */
    texts: (): Promise<readonly [string, string][]> =>
      Promise.all(
        caught.map(async ({ name, blob }): Promise<[string, string]> => [name, await blob.text()]),
      ),
    bytes: (): Promise<readonly [string, number[]][]> =>
      Promise.all(
        caught.map(async ({ name, blob }): Promise<[string, number[]]> => [
          name,
          [...new Uint8Array(await blob.arrayBuffer())],
        ]),
      ),
  };
}
