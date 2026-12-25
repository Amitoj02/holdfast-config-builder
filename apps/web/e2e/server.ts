/**
 * Serves what the browser tests open, on a free port. The website is in a folder of its own, as it is
 * on GitHub Pages, so that an address that only works at the top of a server fails here.
 */
import { readFile } from "node:fs/promises";
import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import { extname, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

const here = (path: string) => fileURLToPath(new URL(path, import.meta.url));

const FOLDERS: Record<string, string> = {
  "/website/": here("../dist"),
  "/host/": here("host"),
  "/package/": here("../../../packages/holdfast-config-builder/dist"),
};

const TYPES: Record<string, string> = {
  ".css": "text/css",
  ".html": "text/html",
  ".jpg": "image/jpeg",
  ".js": "text/javascript",
  ".png": "image/png",
  ".svg": "image/svg+xml",
  ".webmanifest": "application/manifest+json",
  ".woff2": "font/woff2",
};

/** Many websites only run scripts from their own files, so the page around the editor does as well. */
const HOST_RULES = "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:";

async function answer(request: IncomingMessage, response: ServerResponse): Promise<void> {
  const path = decodeURIComponent(new URL(request.url ?? "/", "http://localhost").pathname);
  const start = Object.keys(FOLDERS).find((name) => path.startsWith(name));
  const folder = start && FOLDERS[start];
  if (!start || !folder) return void response.writeHead(404).end();
  const file = resolve(folder, path.slice(start.length) || "index.html");
  if (!file.startsWith(resolve(folder) + sep)) return void response.writeHead(404).end();
  try {
    const content = await readFile(file);
    const type = TYPES[extname(file)] ?? "application/octet-stream";
    const rules = start === "/host/" ? { "content-security-policy": HOST_RULES } : {};
    response.writeHead(200, { "content-type": type, ...rules }).end(content);
  } catch {
    response.writeHead(404).end();
  }
}

/** Starts the server and says at which address it can be reached. */
export async function serve(): Promise<{ address: string; server: Server }> {
  const server = createServer((request, response) => void answer(request, response));
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
  return { address: `http://127.0.0.1:${(server.address() as AddressInfo).port}`, server };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  console.log(`Listening on ${(await serve()).address}`);
}
