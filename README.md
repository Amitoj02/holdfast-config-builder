# Holdfast Config Builder

Holdfast Config Builder is an editor for the server configs of the game Holdfast: Nations At War. A
config is the text file that tells a server which maps it plays and by which rules. The builder
shows that file as a list of rounds with buttons and switches, so you don't have to know any of its
commands.

**This is an unofficial tool.** The makers of the game have nothing to do with it.

The website isn't online yet. Until then, you can [run it on your own computer](#work-on-it) or
[put it on a website of your own](#put-the-website-on-your-own-domain).

![The rounds of a config on the left, and the map, mode, sides and rules of one round](docs/editor.jpg)

![The review, with a problem to fix, what players will get and the buttons for the file](docs/review.jpg)

You can:

- Add maps, put them in order, copy a round and swap its sides.
- Set the time, friendly fire, respawns, class limits and other rules for each round.
- Try out a number of players and see which rounds the server would skip.
- Set the name, passwords, Discord webhooks and map voting of the server.
- See every change in plain words before you take the file, and undo each step.

Everything happens in your browser. Your files are not sent anywhere.

## Open your own config

1. Choose **Open .txt**, then **Choose files**.
2. Select your config **and all shared files that it reads**, in one go. A shared file is one that
   your config names on a line such as `import shared/event-rules.txt`. You can also drop the files,
   or their whole folder, on the builder.
3. The builder finds out by itself which one is the main file. It asks you when there could be more
   than one.

When something in a file needs your attention, the builder shows it before it opens the file. If a
shared file is missing, you can add it there. You can also look around without it, but some rules
are then **Unknown**, and you can't download anything until the file is there.

A rule from a shared file belongs to every round that reads this file. When you change one, the
builder asks whether you want it in all of these rounds or only in this one.

No config yet? **New** has four ways to start and an empty one.

An edit changes only the lines that belong to it. Every other line of your file stays as it was:
comments, order, spaces, and lines that the builder doesn't know.

## Get your file

Choose **Review & export**. It lists what has to be fixed, what is worth a look, what players will
get and what you changed.

| Button                     | What it does                                                                                                                                                                                    |
| -------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Download .txt**          | Downloads the file with your passwords in it. This is the one for your server. If you changed several files, you get each of them. Your browser may ask whether several downloads are allowed.  |
| **Copy the text**          | Copies the text of the file, so that you can paste it somewhere. **Passwords and webhooks are left out**, and the builder says so. The button is there when only one file has to be downloaded. |
| **Copy without passwords** | Downloads the same files without passwords and webhooks, for showing them to somebody. It is there when the file has some.                                                                      |

You can't download a file with a problem under **Must fix**. Your edits are safe in the meantime.

A browser can't make folders. When a shared file belongs in one, the builder names the folder, and
you have to put the file there yourself.

## Passwords and webhooks

- They are hidden on the screen until you choose **Show** next to them.
- **They are in the file that you download**, because your server needs them. So take care who gets
  that file. Give others the copy without passwords.
- They don't appear in the list of changes or on the undo button.
- Your browser keeps your draft on your device, so that it is still there when you come back. **The
  draft is kept without them.** After you come back, type them again before you download. A comment or
  another line that had one of them says `(hidden)` then.
- **A password that only stands in a note can't be recognized**, so look through a copy before you
  share it. The draft keeps such a note as it is.

The draft stays until you throw it away. For that, choose **About this tool** at the end of the
review, or the name of the tool at the top left. Then choose **Throw the draft away**. There is one
draft for each browser. The website stores nothing else and uses no cookies.

### What `#server_admin_password <ADMIN_PASSWORD>` means

You see a line like this in a new config and in a copy without passwords:

```text
#server_admin_password <ADMIN_PASSWORD>
```

The `#` at the start switches the line off, so the server ignores it. The words in `< >` only show
where the password goes. The builder writes it this way because everybody can read these words here.
On a line that is switched on, they would be your real password.

To set the password, type it in the builder under **Server settings**. Or change the line in the
file: replace all of `<ADMIN_PASSWORD>`, the `<` and the `>` too, with your password, and take the
`#` away.

```text
server_admin_password your-own-password
```

As long as the line is switched off, the file sets no admin password. It is the same for the other
ones:

| Line                                             | As long as it is switched off    |
| ------------------------------------------------ | -------------------------------- |
| `#server_password <SERVER_PASSWORD>`             | Anyone can join the server.      |
| `#discord_webhook_warning_id <WEBHOOK_ID>`       | No message goes to that channel. |
| `#discord_webhook_warning_token <WEBHOOK_TOKEN>` | No message goes to that channel. |

## Put the file on your server

How this works depends on your host, so look into its help pages. In general:

1. **Keep a copy of the file that is on the server now.** If something goes wrong, you can put it
   back.
2. Upload your file to the folder with the server's configs, with the file manager of your hosting
   panel or with an FTP or SFTP program. Put shared files into the folder that their `import` line
   names.
3. Make sure that the server starts with this file. The start command names it behind
   `-serverConfigFilePath`. Many panels have a field for it.
4. Restart the server, join it, and check the name, the first map and that you can sign in as admin.

Don't use `serverconfig_default.txt` as the name of your file. An update of the game can overwrite
it.

**Some hosting panels write their own values into the file at every start**: the name, the region,
the welcome message, the passwords, the ports and the player limits. What you set for these in the
file is then replaced. If your server ignores one of them, change it in the panel. A panel may also
need the line to be there and switched on before it can write a value into it. So type an admin
password in the builder even if your panel has a field for one.

A server can start and still have skipped a line that it doesn't understand. So "No problems found"
doesn't mean that a file works. It means that the builder found nothing wrong.

## What it can't do

- It doesn't connect to a server. It can't read a file from it, put one on it or see what is
  running.
- It has controls for 60 of the 186 settings that it knows. The others keep their lines, for example
  placed objects, timed commands and mods. They are summed up under **Kept from your file**.
- To change such a line, choose **View config**, then **Edit as text**. There you can type anything.
  Passwords show as `(hidden-1)` there and stay as they are when you leave that text alone.
- It knows 80 maps with their modes. Type the name of any other map as it has to be in the file. The
  builder then writes it as it is and can't tell whether it works.
- It can't undo what you did in an earlier visit. The draft comes back without its steps.

## What it knows about the game

The names, limits and modes are the ones of game version 5.20. They come from the official Holdfast
wiki and the official lists of changes. A newer version of the game can have settings and maps that
the builder doesn't know yet. They stay in your file as they are.

Many things about configs are not documented. The builder then says so and doesn't guess:

- What the server does with a setting that is in a round twice, or with a note behind a value. The
  builder shows such a line and doesn't change it.
- What happens above a limit, such as more than 5 seconds of spawn protection. The builder asks you
  to fix that.
- Whether capital letters matter in names. An edit elsewhere never changes how your file writes
  them.
- Most limits. Only a few are documented. Where a button stops at another number, that is a choice
  of the builder. A higher number that is in your file stays.
- The name of the class that replaced Cannoneer and Rocketeer in version 5.00. You can't pick it in
  class limits.

If you find a mistake in what the builder says about the game, open an issue and add the link of the
official page.

## Browsers

The builder needs Chrome or Edge 111, Firefox 115, Safari 16.2, or a newer version of them. It
adapts to phones.

It was tested in Chrome 159 and Firefox 162, and in WebKit 27.2, the engine of Safari. It was not
tested on an iPhone or a Mac.

## Use the editor in your own page

The website is made with a package that you can use too, with React or without. It isn't on npm yet.
[The README of the package](packages/holdfast-config-builder/README.md) says how to install it and
what it can do.

## Put the website on your own domain

The website is a set of plain files. It needs no server program and no database, and it works on any
domain and in any folder.

```sh
npm install
npm run build
```

Upload everything in `apps/web/dist` to your web server. The page has to come from a web server,
because most browsers don't run it from a file on the disk. Use `https`. Without it, browsers block
**Copy the text**.

The page loads nothing from other sites. Its own rules also make the browser refuse the usual ways to
send something to one in the background: requests, sockets, pictures, videos, fonts, style sheets,
scripts, frames and forms. This list isn't everything that a browser can do. The rules don't stop a
peer connection, which is made for calls, and they don't stop the page from opening another address,
as a link does.

If you set the environment variable `VITE_REPOSITORY_URL` to an address before you build, the page
links to it as **Source code**.

The workflow [`website.yml`](.github/workflows/website.yml) puts the website on GitHub Pages. It
only runs when somebody starts it. In a copy of the repository on GitHub, choose **GitHub Actions**
as the source under **Settings > Pages**, then start the workflow **Website** under **Actions**.

## Work on it

You need Node.js 22.22.2, 24.15 or 26, or a newer version of them.

```sh
npm install
npm run dev
```

The second command shows an address. Open it in your browser.

| Command                        | What it does                                                                                                                 |
| ------------------------------ | ---------------------------------------------------------------------------------------------------------------------------- |
| `npm run dev`                  | Starts the website with the source of the package.                                                                           |
| `npm run build`                | Builds the package, then the website.                                                                                        |
| `npm run preview`              | Shows the website that was built.                                                                                            |
| `npm test`                     | Runs the tests that need no browser.                                                                                         |
| `npm run test:browser`         | Tests the website that was built, and the editor in another page, in Chrome, Firefox and WebKit.                             |
| `npm run check:package`        | Unpacks what `npm pack` makes, checks the list of files and the types, with React and without, and runs the core in Node.js. |
| `npm run typecheck`            | Checks the types.                                                                                                            |
| `npm run lint`                 | Finds mistakes in the code.                                                                                                  |
| `npm run format`               | Formats all files.                                                                                                           |
| `npm run generate -- <folder>` | Writes what the package knows about the game again. See [below](#settings-maps-and-pictures).                                |

Run `npm run build` before `test:browser` and `check:package`. The browser tests use the Chrome that
is installed on your computer. Get the other two browsers once with
`npx playwright install firefox webkit`.

`node scripts/check-configs.ts <folder>` tries every control on every config in a folder and checks
that nothing else in the files changes. It prints the names of the files and counts, never text from
them.

| Folder                                       | What is in it                                                      |
| -------------------------------------------- | ------------------------------------------------------------------ |
| `packages/holdfast-config-builder/src/core`  | Reading, writing, checking and changing configs, without a screen. |
| `packages/holdfast-config-builder/src/react` | The editor.                                                        |
| `packages/holdfast-config-builder/test`      | Its tests.                                                         |
| `apps/web/src`                               | The website around the editor, and the draft that it keeps.        |
| `apps/web/e2e`                               | The tests in browsers.                                             |
| `apps/web/public/maps`                       | The pictures of the maps.                                          |
| `scripts`                                    | Programs for the build and for the data.                           |

### Settings, maps and pictures

`npm run generate` writes the files in `packages/holdfast-config-builder/src/core/data/generated`:
the settings with their limits, the names, and the modes of each map. It reads them from two
registries and a table, `directive-registry.json`, `enum-registry.json` and `compatibility.md`.
These are notes on the official wiki and are not public, because they quote it. Only facts are taken
from them. The written files are part of the repository, so nobody needs the notes to build the
project.

- **A new version of the game:** update the notes, run `npm run generate -- <folder>`, and run the
  tests. They compare the lists that are kept by hand with the written ones. Then run
  `node scripts/check-new-files.ts <folder>`. It checks what the builder writes into new files
  against the rules in the notes.
- **A map or a mode that the editor should offer:** add it to `src/core/data/game.ts` in the
  package. The map also has to be in the written files with at least one documented mode.
- **A picture of a map:** put `<name>.jpg` into `apps/web/public/maps/sm` with 360 × 220 pixels and
  into `lg` with 1360 × 400, and add the name to `apps/web/src/map-image.ts`. A map without a
  picture gets a plain panel. The pictures were drawn by a program for this project. They aren't
  from the game.

## Report a mistake or send a change

Open an issue in this repository. Say what you did, what you saw and what you expected. Name your
browser. A small config that shows the mistake helps most. **Issues are public**, so use **Copy
without passwords** first, and look through the text for names and numbers that you don't want to
show.

To send a change, open a pull request. Run `npm run format`, `npm run lint`, `npm run typecheck`,
`npm test` and `npm run build` before it. Add a test for what you change. Never add a real config or
a real password to the repository.

## License

Holdfast Config Builder has the [MIT License](LICENSE). The fonts and libraries that come with it
are listed in [THIRD_PARTY_NOTICES.md](packages/holdfast-config-builder/THIRD_PARTY_NOTICES.md).

This is an independent project. It is not made, approved or supported by the makers of Holdfast:
Nations At War, and it contains no program code, pictures or texts of the game. The names of the
game, its maps and its settings belong to their owners.
