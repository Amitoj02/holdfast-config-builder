# holdfast-config-builder

A visual editor for server configs of the game Holdfast: Nations At War, for any website. It opens
the text files of a config, shows what they do in plain words, and changes only the lines that
somebody edits. It needs no server of its own and sends nothing anywhere.

This is an unofficial project. The makers of the game have nothing to do with it.

[The README of the repository](https://github.com/Amitoj02/holdfast-config-builder#readme) says what
the editor does for the people who use it.

## Install

The package is not on npm yet. Pack it in a copy of the repository:

```sh
npm install
npm pack --workspace holdfast-config-builder
```

This makes the file `holdfast-config-builder-0.1.1.tgz`. Install it in your project:

```sh
npm install path/to/holdfast-config-builder-0.1.1.tgz
```

| Import                               | What is in it                                                          | Needs React |
| ------------------------------------ | ---------------------------------------------------------------------- | ----------- |
| `holdfast-config-builder`            | The editor as a component, a function that mounts it, and all of core. | Yes, 18+    |
| `holdfast-config-builder/standalone` | The function that mounts it and all of core, in one file.              | No          |
| `holdfast-config-builder/core`       | Reading, checking, changing and comparing configs, without a screen.   | No          |
| `holdfast-config-builder/style.css`  | The style sheet of the editor. Every page with the editor needs it.    | No          |

## React

```tsx
import { ConfigBuilder, type ConfigFiles } from "holdfast-config-builder";
import "holdfast-config-builder/style.css";

const files: ConfigFiles = {
  entry: "friday.txt",
  files: [
    {
      name: "friday.txt",
      text: `server_name Friday Night Battle

!map_rotation start
map_name SpanishFarm
game_mode ArmyBattlefield
round_time_minutes 20
faction_attacking French
faction_defending British
!map_rotation end
`,
    },
  ],
};

export function Config() {
  return (
    <div style={{ position: "relative", height: "80vh" }}>
      <ConfigBuilder files={files} />
    </div>
  );
}
```

**The editor fills the element around it, so that element needs a position and a height.** Without a
height, nothing is visible. Give it most of the window. Below about 600 pixels, people see little
more than one round at a time.

The editor adapts to its own width, not to the width of the window. Below 660 pixels it shows one
part at a time, as on a phone. From 1080 pixels on, it has room for everything.

### Properties

All of them are optional. Without `files`, the editor opens a sample.

| Property             | What it does                                                                                                                                                                                                                                                                                                                                                       |
| -------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `files`              | The main file and every file that it imports. See [Files](#files).                                                                                                                                                                                                                                                                                                 |
| `documentKey`        | Which config this is. **The editor only reads `files` and `name` again when this changes**, and then it starts over: the edits and the undo steps are gone. As long as it stays the same, new objects in `files` change nothing.                                                                                                                                   |
| `baseline`           | The version that the review compares with, such as the one on the server. Without it, the review compares with `files` as they were opened. If the config was called something else then, add that name: `{ ...files, name: "Friday" }`. You can change it at any time.                                                                                            |
| `changesTitle`       | The title of the list of changes, "What you changed" when you leave it out. Set another one, such as "Different from the server", when `baseline` can differ because of somebody else.                                                                                                                                                                             |
| `name`               | The name of the config, if it is another one than the name of its main file. If the main file is called like the name and starts with it, such as `friday-lineup.txt` with the first line `# Friday Lineup`, the editor renames both together with the config.                                                                                                     |
| `showName`           | Shows the name in the toolbar, where people can change it. `onChange` tells the new name.                                                                                                                                                                                                                                                                          |
| `finish`             | How the review ends. `"export"` offers downloads and is used when you leave it out. `"save"` calls `onSave`.                                                                                                                                                                                                                                                       |
| `fileActions`        | Lets people start a new config, open files from their device and drop files on the editor. Files over 1 MB are refused there. `files` from your page have no such limit.                                                                                                                                                                                           |
| `onSave`             | Stores the files. See [Saving](#saving).                                                                                                                                                                                                                                                                                                                           |
| `saveTarget`         | `{ title, text }`: the words above the save button.                                                                                                                                                                                                                                                                                                                |
| `onReveal`           | Gets a password that your page kept back. See [Passwords that your page keeps back](#passwords-that-your-page-keeps-back).                                                                                                                                                                                                                                         |
| `onChange`           | Called once after opening and after every change, with an `EditorState`: `name`, `isDirty`, the numbers `changes`, `mustFix`, `newMustFix` and `worthALook`, and `changedFiles`, the names of the files that differ from `baseline`. It holds no text from the files.                                                                                              |
| `sharedWith`         | For each shared file, the names of your other configs that read it: `{ "shared/rules.txt": ["Saturday"] }`. Use the file's name from `files`. The editor then says who else gets a change. It doesn't change those configs.                                                                                                                                        |
| `replacedAtStart`    | Settings that the host of the server replaces at every start, by their name in the file: `["server_name", "server_password"]`. The editor then says so next to them. They can still be edited. Without this list, it says that some hosting panels replace the name, the region, the passwords and the player limits. Give an empty list when nothing is replaced. |
| `mapImage`           | A function `(map, size)` that gives the address of a map's picture. `size` is `"small"` or `"large"`. See [Map pictures](#map-pictures).                                                                                                                                                                                                                           |
| `brand`              | Your own part at the start of the toolbar, such as a logo. Where there is little room, a picture gets smaller and a long title is cut off. Below 360 px there is none for it.                                                                                                                                                                                      |
| `reviewActions`      | Your own part of the review, below the save or download buttons.                                                                                                                                                                                                                                                                                                   |
| `className`, `style` | For the outermost element.                                                                                                                                                                                                                                                                                                                                         |

`brand` and `reviewActions` take anything that React can draw, or a function that gets an element,
fills it and may return a function that cleans up. Keep the same function from one render to the
next. A new one clears the element and fills it again. What you put there gets the rules of your
page and not those of the editor, but it inherits the editor's font and color.

### What your page can do with the editor

Pass a `ref` to get a `ConfigBuilderHandle`:

| Method                              | What it does                                                                                                                                                      |
| ----------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `isDirty()`                         | Whether the files differ from what was opened, saved or downloaded last.                                                                                          |
| `getFiles()`                        | The files as they are now, with passwords. `getFiles({ withoutSecrets: true })` has placeholders instead.                                                         |
| `getBaseline()`                     | What the review compares with now: `baseline`, or the files as they were opened. It takes `{ withoutSecrets: true }` as well.                                     |
| `replaceFiles(files, { undoName })` | Puts other files into the editor as one step that people can undo. `undoName` stands on the undo button: `"go back to Monday"` becomes "Undo: go back to Monday". |
| `save()`                            | Calls `onSave` like the save button, even when nothing has changed. Resolves with `true` when the files were saved, otherwise with `false`.                       |
| `openReview()`, `undo()`, `redo()`  | Do the same as the buttons.                                                                                                                                       |

What somebody is typing can wait until they leave the box. That goes for the numbers of the player
ranges, for a text that was emptied and for every change to a shared file. Nobody leaves a box by
going to another tab or window. What waits counts for `isDirty()` at once, but not for `onChange`.
`getFiles()`, `replaceFiles()`, `save()`, `openReview()`, `undo()` and `redo()` take it over first,
as if the box had been left. A change to a shared file then asks its question. Until that is
answered, `getFiles()` and `save()` give the files without it, and `openReview()`, `undo()` and
`redo()` do nothing. `replaceFiles()` doesn't wait for the answer: it closes the question, and the
change to the shared file is lost. Files that somebody drops on the editor come in after the answer.

Don't call `getFiles()` or `save()` on a timer, or after an answer of your server, because they would
take over half of a number as well. A page that needs the files at such a moment can keep what
`getFiles()` gave it in the last `onChange`. In there it leaves alone what somebody is typing.

What somebody is typing under "Edit as text" also counts for `isDirty()`, but `getFiles()` only has
it after they press "Done". `save()` takes it over first. `openReview()` does nothing until then,
because the review button is off as well.

The editor keeps nothing in the browser and doesn't ask before somebody leaves the page. Your page
can do both. To bring a draft back with its list of changes, store `getFiles()`, `getBaseline()` and
the name from `onChange`, and give them to the editor as `files`, `baseline` and `name`. In the
browser, only ever store the files with `{ withoutSecrets: true }`, and store both again after every
change. A password that somebody types now can stand in a comment that was in both all the time.
Passwords that were replaced since the editor was opened are left out as well. So is one in the name
of a file that the editor named after the config. If somebody renamed the config,
`getBaseline({ withoutSecrets: true })` also has the `name` from before, so that the list can say so
again.

## Files

```ts
interface ConfigFiles {
  entry: string; // the name of the main file
  files: { name: string; text: string; encoding?: "latin-1" }[];
}
```

- `text` is the whole file with its own line endings. The editor changes only the lines of what
  somebody edits. Everything else comes back as it was, comments and unknown lines included.
- Give a shared file the name that the `import` line has for it. For `import shared/rules.txt` that
  is `shared/rules.txt`.
- Leave a shared file out when you don't have it. The editor then says that it is missing, shows the
  rules that it may set as unknown, and doesn't offer a download.
- If you have a file as bytes, read it with `readConfigFile(name, bytes)` and write it with
  `toBytes(file)`. Then even an old file that isn't UTF-8 keeps every byte. Both are in core.

## Saving

```tsx
import { useEffect, useRef } from "react";
import {
  ConfigBuilder,
  type ConfigBuilderHandle,
  type ConfigFiles,
  type SavedDraft,
} from "holdfast-config-builder";
import "holdfast-config-builder/style.css";

async function store(id: string, files: ConfigFiles): Promise<SavedDraft> {
  const answer = await fetch(`/api/configs/${id}`, {
    method: "PUT",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(files),
  });
  if (answer.status === 409) throw new Error("Somebody else saved this config in the meantime.");
  if (!answer.ok) throw new Error("The website can't be reached. Try again in a minute.");
  const { savedAt } = (await answer.json()) as { savedAt: string };
  return { savedAt: new Date(savedAt) };
}

export function ConfigPage({ id, files }: { id: string; files: ConfigFiles }) {
  const editor = useRef<ConfigBuilderHandle>(null);

  useEffect(() => {
    const ask = (event: BeforeUnloadEvent) => {
      if (editor.current?.isDirty()) event.preventDefault();
    };
    window.addEventListener("beforeunload", ask);
    return () => window.removeEventListener("beforeunload", ask);
  }, []);

  return (
    <div style={{ position: "relative", height: "90vh" }}>
      <ConfigBuilder
        ref={editor}
        documentKey={id}
        files={files}
        finish="save"
        onSave={(changed) => store(id, changed)}
      />
    </div>
  );
}
```

`onSave` gets all files, not only the changed ones, with the passwords that were typed.

| What `onSave` does                                 | What the editor does                                                                                                                                                                                                                                                 |
| -------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Resolves with `{ savedAt }`                        | Says that the draft is saved, with that time. What it sent counts as saved. What somebody typed in the meantime doesn't.                                                                                                                                             |
| Resolves with nothing                              | The same, with the current time.                                                                                                                                                                                                                                     |
| Fails with an `Error`                              | Shows the message of the error, so write it for people. Every edit stays, and the next press tries again. Passwords of the config that are in the message are covered. The message is in the review, and also at the bottom of the editor when the review is closed. |
| Fails with something else                          | Says "The draft could not be saved. Your edits are still here."                                                                                                                                                                                                      |
| Fails with an error whose `name` is `"AbortError"` | Says nothing, for a page that has told people already or that asked them and got a no. Every edit stays and counts as not saved.                                                                                                                                     |
| Hasn't answered yet                                | Says "Saving". The button does nothing until then.                                                                                                                                                                                                                   |

The button is off as long as there is nothing to save.

The editor says that a **draft** was saved and that the running server has not changed. So `onSave`
should only store the files. If your page can also put them on a server, offer that in
`reviewActions`. Set `baseline` to the files that the server has then. If nobody has edited anything
since, the editor says "No changes yet" and no longer speaks of a draft.

A config can be saved while it still has problems that have to be fixed. `mustFix` in `onChange`
counts them, and `newMustFix` counts those that `baseline` doesn't have.

After a save, set `baseline` only if the review should compare with the saved version from then on.
Don't change `documentKey`, or the edits that came in the meantime are gone.

## Passwords

Six settings are secret: `server_admin_password`, `server_password`, and the ID and token of the two
Discord webhooks. `SECRET_SETTINGS` lists them. The ID and the token in the address of a Discord
webhook are secret in every line, also in a comment.

The editor hides their values, also where a comment or a command repeats one. It never puts them
into the names of undo steps, the list of changes, `onChange` or an error message. They are in
`getFiles()`, in what `onSave` gets, and in the downloaded file.

A value that somebody replaces or takes out can still be the one of your server. So it stays hidden
for as long as the editor is open, if it was in `files`, in `baseline`, in files that took their
place, or in a version that was saved or downloaded. When other files take the place of a config,
what somebody typed into it stays hidden as well.

`withoutSecrets(files)` makes a copy for other people. It writes
`#server_admin_password <ADMIN_PASSWORD>` in place of the real line. The `#` switches the line off,
so that nobody runs a server with a password that everyone can look up. After edits with the core,
call `withoutSecrets(doc.files, doc.oldSecrets)`, which also finds the values that were in the files
before.

### Passwords that your page keeps back

Your server doesn't have to send passwords to the browser. Send a mark in place of each one: the
text `KEPT-VALUE-` and 16 letters, digits, `-` or `_`. The editor then says "Set", and people can
type another value or remove it. With `onReveal` they can also look at it:

```tsx
<ConfigBuilder
  files={files}
  finish="save"
  onSave={save}
  onReveal={async (mark) => {
    const answer = await fetch("/api/configs/friday/reveal", { method: "POST", body: mark });
    if (!answer.ok) throw new Error("You may not see this password.");
    return answer.text();
  }}
/>
```

The editor shows that value until somebody hides it or changes something, and then forgets it. It is
never part of the files.

This is how a server can take the values out and put them back:

```ts
import { randomBytes } from "node:crypto";
import { openDoc, readConfig, secretPartsOf, type ConfigFiles } from "holdfast-config-builder/core";

/** The files with marks in them, and the value of each mark. Only the files may leave the server. */
export function keepBack(files: ConfigFiles) {
  const kept = new Map<string, string>();
  const { lines } = readConfig(openDoc(files));
  const marked = files.files.map((file) => {
    let text = "";
    for (const line of lines.get(file.name) ?? []) {
      let at = 0;
      for (const [start, end] of secretPartsOf(line)) {
        const mark = `KEPT-VALUE-${randomBytes(12).toString("base64url")}`;
        kept.set(mark, line.text.slice(start, end));
        text += line.text.slice(at, start) + mark;
        at = end;
      }
      text += line.text.slice(at) + line.ending;
    }
    return { ...file, text };
  });
  return { files: { ...files, files: marked }, kept };
}

/** The files with the real values again. */
export function putBack(files: ConfigFiles, kept: ReadonlyMap<string, string>): ConfigFiles {
  const valueOf = (mark: string) => {
    const value = kept.get(mark);
    if (value === undefined) throw new Error("A password is missing. Type it again.");
    return value;
  };
  return {
    ...files,
    files: files.files.map((file) => ({
      ...file,
      text: file.text.replace(/KEPT-VALUE-[\w-]{16}/g, valueOf),
    })),
  };
}
```

`secretPartsOf` finds the settings themselves, `rc login` commands and the addresses of webhooks. A
comment that repeats a password isn't found this way, so look for the value in the other lines too.
`isMark(value)` tells a mark from a value that somebody typed.

- **Never let a mark reach a game server.** The mark would then be the password. Put the values back
  before you use the text. `getFiles()` and `onSave` give your page the files with their marks.
- The downloads of the editor never hold a mark. They have a placeholder on a line that is switched
  off in its place, as in a copy without passwords.
- Make every mark by chance or with a secret key. Never make it out of the value alone.
- Use the same mark for the same value in `files` and in `baseline`. The review otherwise says that
  the password changed.
- In `onReveal`, check every time whether this person may see the value, and whether the mark
  belongs to this config. Send the answer in the body, and keep the mark and the value out of
  addresses and logs.

## Map pictures

The package has no pictures. Without `mapImage`, or when it gives nothing for a map, the editor
shows a plain panel with a small drawing. It loads a picture only when it comes into view.

```tsx
<ConfigBuilder
  mapImage={(map, size) => `/maps/${size === "small" ? "sm" : "lg"}/${encodeURIComponent(map)}.jpg`}
/>
```

`map` is the name from the file, such as `SpanishFarm`, and can be any text for a map that somebody
made. Encode it, or a file could make your page ask for any address of your site. A picture that
can't be loaded is replaced by the plain panel, but give nothing for a map that you have no picture
of. That saves the request.

The website has 160 pictures of 80 maps in the folder
[`apps/web/public/maps`](https://github.com/Amitoj02/holdfast-config-builder/tree/main/apps/web/public/maps),
5.4 MB together: `sm` with 360 × 220 pixels and `lg` with 1360 × 400. You can copy them to your
page. They were drawn by a program for this project and aren't pictures from the game. The
repository has no license for them besides its own, the MIT License.
[`map-image.ts`](https://github.com/Amitoj02/holdfast-config-builder/blob/main/apps/web/src/map-image.ts)
has the list of their names.

## Any other page

`holdfast-config-builder/standalone` is one file that contains React, for pages without React and
without a build step. Copy `standalone.js`, `style.css` and the folder `fonts` from
`node_modules/holdfast-config-builder/dist` into a folder of your website, for example
`config-builder`:

```html
<link rel="stylesheet" href="./config-builder/style.css" />
<div id="editor" style="position: relative; height: 90vh"></div>
<script type="module">
  import { mountConfigBuilder } from "./config-builder/standalone.js";

  const editor = mountConfigBuilder(document.getElementById("editor"), {
    fileActions: true,
    showName: true,
  });
  // editor.update({ replacedAtStart: ["server_name"] });
  // editor.unmount();
</script>
```

Open the page through a web server. Most browsers don't load such a script from a file on the disk.

The properties are the same as in React, except that there is no `style`, and that `brand` and
`reviewActions` take a text or a function that fills an element:

```js
mountConfigBuilder(element, {
  brand: (place) => {
    const link = document.createElement("a");
    link.href = "/";
    link.textContent = "Our club";
    place.append(link);
  },
});
```

`mountConfigBuilder` returns an object with the methods of the table above and two more:

| Method            | What it does                                                  |
| ----------------- | ------------------------------------------------------------- |
| `update(changes)` | Changes some of the properties and keeps the others.          |
| `unmount()`       | Removes the editor from the page. Its edits are gone with it. |

With a build step and without React, for example with Angular, import from
`holdfast-config-builder/standalone` as well. Its types don't need React.

## Colors, fonts and corners

Set variables on `.hcb`, the outermost element of the editor. On `:root` or on an element around the
editor they have no effect, because the editor sets its own values on `.hcb`.

```css
.hcb {
  --hcb-acc: #b8a5f2;
  --hcb-acc-ink: #1c1236;
  --hcb-pri-h: #cdbff7;
  --hcb-r: 8px;
}
```

| Variable                          | Usual value                           | What it is for                                                                                                          |
| --------------------------------- | ------------------------------------- | ----------------------------------------------------------------------------------------------------------------------- |
| `--hcb-bg`                        | `#161b1f`                             | The background.                                                                                                         |
| `--hcb-panel`                     | `#1b2125`                             | The list of rounds and dialogs.                                                                                         |
| `--hcb-raise`                     | `#242b30`                             | Buttons, menus and the panel of a map without a picture.                                                                |
| `--hcb-hover`                     | `#2c353b`                             | Buttons and menu entries under the pointer.                                                                             |
| `--hcb-sel`                       | `#25302f`                             | The selected round.                                                                                                     |
| `--hcb-rowh`                      | `#20272c`                             | A round under the pointer.                                                                                              |
| `--hcb-deep`                      | `#11161a`                             | Boxes to type in, and the text of the config.                                                                           |
| `--hcb-line`, `--hcb-line2`       | `#2d363c`, `#414d55`                  | Lines between parts, and the edges of controls.                                                                         |
| `--hcb-ink`                       | `#e9eeed`                             | Text.                                                                                                                   |
| `--hcb-ink2`, `--hcb-ink3`        | `#b6c0c3`, `#94a0a5`                  | Text that explains, and text that matters least.                                                                        |
| `--hcb-acc`, `--hcb-acc-ink`      | `#93cdbd`, `#0f211c`                  | The main color, and text on it.                                                                                         |
| `--hcb-acc-soft`                  | `rgba(147, 205, 189, 0.13)`           | The background of what is chosen or changed.                                                                            |
| `--hcb-pri`, `--hcb-pri-h`        | `--hcb-acc`, `#a9dccd`                | The background of the main button, and under the pointer. A gradient works too. Its text has the color `--hcb-acc-ink`. |
| `--hcb-tog`, `--hcb-tog-k`        | `--hcb-acc`, `--hcb-acc-ink`          | A switch that is on, and its knob.                                                                                      |
| `--hcb-bar`                       | `#64737b`                             | The bars that show with how many players a round runs.                                                                  |
| `--hcb-bad`, `--hcb-bad-soft`     | `#f09a8a`, `rgba(224, 107, 88, 0.13)` | Problems that have to be fixed, and the background of such a note.                                                      |
| `--hcb-warn`, `--hcb-warn-soft`   | `#e6bd78`, `rgba(224, 172, 88, 0.11)` | What is worth a look, and the background of such a note.                                                                |
| `--hcb-good`                      | `#9fd0a4`                             | What went well.                                                                                                         |
| `--hcb-code-v`                    | `#c9e2d8`                             | Values in the text of the config.                                                                                       |
| `--hcb-body`                      | Archivo                               | The font of the text.                                                                                                   |
| `--hcb-head`                      | Archivo                               | The font of the headings.                                                                                               |
| `--hcb-head-w`, `--hcb-head-s`    | `600`, `88%`                          | The weight of the headings, and their width. Set the width to `100%` for a font that has only one.                      |
| `--hcb-head-scale`                | `1`                                   | Makes all headings larger or smaller, for a font that looks smaller or larger than others: `1.1`.                       |
| `--hcb-mono`                      | JetBrains Mono                        | The font of the text of the config.                                                                                     |
| `--hcb-size`, `--hcb-size-narrow` | `14.5px`, `15px`                      | The size of the text, and in an editor below 660 pixels.                                                                |
| `--hcb-r`                         | `4px`                                 | How round the corners are.                                                                                              |

The style sheet brings Archivo, Inter and JetBrains Mono as files next to it, and a browser only
loads those that are used. For Inter, set `--hcb-body: "Inter Variable", sans-serif`.

The editor is made for a dark background. Nobody has tried it with a light one. When you change
colors, check the contrast again.

### When the page changes the editor

The editor takes back what a page says about elements such as `p`, `ul` or `button`, and what it
says with one class, such as `.content p`. Stronger rules still reach it: those with an id, those
with two classes and an element, and those with `!important`. Leave the editor out of them:

```css
#content p:not(.hcb *) {
  margin-bottom: 1.5em;
}
```

The other way round, every rule of the editor starts with `.hcb`, so it changes nothing else on your
page.

## Content-Security-Policy

The editor works with strict rules. This is all that it needs if its files are on your own site:

```text
script-src 'self'; style-src 'self'; font-src 'self'; img-src 'self' data:
```

It uses no `eval`, no inline scripts, no workers and no HTML from texts, so it also works with
`require-trusted-types-for 'script'`. It opens no connection by itself. `data:` is for one icon in
the style sheet. If your pictures of maps are on another site, `img-src` has to allow that site too.

With `style-src 'self'`, browsers ignore a `style` attribute in your HTML and scripts inside the
page, as in the example above. Put the height into a style sheet and the script into a file.

## Only the data

`holdfast-config-builder/core` has no React in it and works in Node.js too. Save this as `read.mjs`
next to a config with the name `friday.txt` and run it with `node read.mjs`:

```js
import { readFile, writeFile } from "node:fs/promises";
import {
  describeChanges,
  findProblems,
  openDoc,
  readConfig,
  readConfigFile,
  setRule,
  toBytes,
  valueOf,
} from "holdfast-config-builder/core";

const file = readConfigFile("friday.txt", await readFile("friday.txt"));
const files = { entry: file.name, files: [file] };

const doc = openDoc(files);
const config = readConfig(doc);
for (const { number, values } of config.rounds) {
  console.log(number, valueOf(values.map_name), valueOf(values.game_mode));
}
console.log("Missing files:", config.missing);
for (const { level, title } of findProblems(config)) console.log(level, title);

const result = setRule(doc, doc.rounds[0].id, "round_time_minutes", 45);
if (result.kind === "done") {
  for (const { title, text } of describeChanges(files, result.doc.files)) console.log(title, text);
  await writeFile("friday-new.txt", toBytes(result.doc.files.files[0]));
}
```

| Function                                                                                             | What it does                                                                                                   |
| ---------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------- |
| `readConfigFile(name, bytes)`, `toBytes(file)`                                                       | Turn bytes into a file and back, without losing one. The first throws for a file that isn't plain text.        |
| `openDoc(files)`                                                                                     | Starts editing. Gives every round an id that stays the same.                                                   |
| `readConfig(doc)`                                                                                    | What the config says: the rounds, the server settings, the lines of every file, and what is missing or broken. |
| `valueOf(value)`                                                                                     | The value of a setting, or `undefined` when it isn't set or nobody can tell. `value.state` says which.         |
| `findProblems(config)`                                                                               | Problems in plain words. `block` has to be fixed, `warn` is worth a look. Some have a `fix`.                   |
| `describeChanges(before, after)`                                                                     | What differs between two versions of the files, in plain words and without passwords.                          |
| `setRule`, `setServer`, `setSecret`, `swapSides`, `addRounds`, `moveRound`, `removeRound` and others | Edits. Each returns an `EditResult` and changes nothing by itself.                                             |
| `editableText(doc, file)`, `editText(doc, file, text)`                                               | A file as text to type in, with `(hidden-1)` in place of each secret, and the way back.                        |
| `withoutSecrets(files)`, `hasSecrets(files)`                                                         | A copy with placeholders, and whether there is anything to take out.                                           |
| `withoutMarks(files)`                                                                                | A copy with placeholders in place of the [marks](#passwords-that-your-page-keeps-back) only.                   |
| `coverSecrets(text, files)`                                                                          | Covers the secrets of a config in any other text, such as an error message.                                    |
| `writeConfig(name, { server, rounds })`                                                              | A new file, written in full.                                                                                   |
| `sampleConfig()`, `PRESETS`                                                                          | The sample, and the starting points for a new config.                                                          |

An edit returns one of these:

| `kind`      | What it means                                                                                                                                        |
| ----------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| `"done"`    | `doc` is the new version, and `label` says what was done.                                                                                            |
| `"ask"`     | The value is in a shared file. Call the function again with `"everywhere"` or `"here"` as its last value. `files` and `rounds` say who would get it. |
| `"refused"` | It can't be done. `why` is a sentence for people.                                                                                                    |
| `"same"`    | Nothing would change.                                                                                                                                |

## What it needs

- Chrome or Edge 111, Firefox 115, Safari 16.2, or a newer version of them. These are the first ones
  with everything that the editor uses.
- React 18 or 19, only for `holdfast-config-builder` itself.
- Node.js 20 or newer, for `holdfast-config-builder/core`.
- TypeScript 5.7 or newer, if you use it, with `moduleResolution` set to `bundler`, `node16` or
  `nodenext`.

It was tested in Chrome 159, Firefox 162 and WebKit 27.2, the engine of Safari. It was not tested in
the oldest versions above, on an iPhone or on a Mac.

## Accessibility

- Everything works with a keyboard alone. Rounds can be moved with Alt and the arrow keys. `/` or
  Ctrl+K finds a setting, and Ctrl+Z and Ctrl+Y undo and redo. On a Mac, Cmd works in place of Ctrl.
- The editor only listens to keys while the focus is inside it.
- The tests run [axe](https://github.com/dequelabs/axe-core) on every view and dialog at four
  widths, and they check the contrast and the size of the text. That doesn't replace a test with a
  screen reader, which nobody has done yet.
- It respects the setting for reduced motion.
- The words of the editor are English. They can't be changed.

## License

MIT. See `LICENSE`.

This is an independent project. It is not made, approved or supported by the makers of Holdfast:
Nations At War, and it contains no program code, pictures or texts of the game.
`THIRD_PARTY_NOTICES.md` lists the fonts and libraries that come with the package.
