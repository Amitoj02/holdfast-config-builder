// @vitest-environment jsdom
import { act, fireEvent, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { ConfigFiles } from "../../src/core/files";
import { SECRET_SETTINGS } from "../../src/core/secrets";
import type { ConfigBuilderProps } from "../../src/react/props";
import { catchDownloads } from "./downloads";
import { prepareBuilderTests, show, type } from "./show-builder";

const OLD = "not-a-real-old-1";
const NEW = "not-a-real-new-1";
const RULES = "shared/rules.txt";
const ROUND = `!map_rotation start
map_name SpanishFarm
game_mode ArmyBattlefield
round_time_minutes 20
!map_rotation end
`;
const files = (text: string, ...shared: [name: string, text: string][]): ConfigFiles => ({
  entry: "friday.txt",
  files: [{ name: "friday.txt", text }, ...shared.map(([name, text]) => ({ name, text }))],
});
/** A config that repeats a secret where people read it. */
const repeating = (name: string) =>
  files(
    `${name} ${OLD}
# Say ${OLD} to join
server_welcome_message Join with ${OLD}
rc broadcast Join with ${OLD}
${ROUND}`,
  );

const button = (name: string | RegExp) => screen.getByRole("button", { name });
const box = () => screen.getByRole<HTMLTextAreaElement>("textbox", { name: /^Text of/ });

/** An editor with everything that anybody could read in it or behind it so far. */
function open(props: ConfigBuilderProps) {
  const onChange = vi.fn();
  const writeText = vi.fn();
  vi.stubGlobal("navigator", { clipboard: { writeText } });
  const downloads = catchDownloads();
  const { editor, root, field } = show({ onChange, ...props });
  const seen: string[] = [];
  const look = () =>
    seen.push(root.innerHTML, ...[...root.querySelectorAll("textarea")].map(({ value }) => value));
  return {
    editor,
    field,
    look,
    downloads,
    /** Changes the main file as text and looks at everything on the way. */
    retype: (change: (text: string) => string) => {
      if (!screen.queryByRole("button", { name: "Edit as text" })) {
        fireEvent.click(button("View config"));
      }
      look();
      fireEvent.click(button("Edit as text"));
      look();
      type(box(), change(box().value));
      fireEvent.click(button("Done"));
      look();
    },
    everything: async () => {
      look();
      const stored = editor().getFiles({ withoutSecrets: true }).files;
      return [
        ...seen,
        ...writeText.mock.calls.flat(),
        ...(await downloads.texts()).map(([, text]) => text),
        ...stored.map(({ text }) => text),
        JSON.stringify(onChange.mock.calls),
      ].join("\n");
    },
  };
}

prepareBuilderTests();
afterEach(() => vi.unstubAllGlobals());

describe("a secret that isn't in its place any more", () => {
  it.each(
    [...SECRET_SETTINGS, "rc login"].flatMap((name) => [
      [name, "was replaced", `${name} ${NEW}\n`] as const,
      [name, "was taken out", ""] as const,
    ]),
  )("is nowhere in the editor or in a copy: %s %s", async (name, _, next) => {
    const { editor, retype, downloads, everything } = open({ files: repeating(name) });
    retype((text) => text.replace(`${name} (hidden-1)\n`, next));
    retype((text) => text.replace("message Join", "message Come"));

    fireEvent.click(button("Review & export"));
    fireEvent.click(button("Copy the text"));
    await screen.findByText("Copied without the passwords. Paste it into a text file.");
    fireEvent.click(button("Copy without passwords"));
    await screen.findByText("A copy of friday.txt without passwords was handed to your browser.");
    expect(downloads.names).toEqual(["friday.txt"]);

    expect(await everything()).not.toContain(OLD);
    // The server gets the file as it is, with the lines that nobody has changed.
    expect(editor().getFiles().files[0]!.text).toBe(
      repeating(name)
        .files[0]!.text.replace(`${name} ${OLD}\n`, next)
        .replace("message Join", "message Come"),
    );
  });

  it("isn't in the names of steps", () => {
    const { field } = open({ files: repeating("server_password") });
    fireEvent.click(button(/^Server settings/));
    type(field("server_password"), NEW);
    type(field("server_welcome_message"), `Join with ${OLD} tonight`);
    expect(button(/^Undo/).ariaLabel).toBe(
      "Undo: set welcome message to “Join with •••••••• tonight”",
    );
  });

  it.each(["Download .txt", "Download friday.txt"])(
    "stays hidden once a file with it was handed out by “%s”",
    async (name) => {
      const text = `# Say ${OLD} to join\nimport ${RULES}\n${ROUND}`;
      const { retype, downloads, editor } = open({
        files: files(text, [RULES, "server_region europe\n"]),
      });
      retype((text) => `server_password ${OLD}\n${text}`);
      fireEvent.click(button("Review & export"));
      fireEvent.click(button(name));
      await screen.findByText("friday.txt was handed to your browser.");
      expect((await downloads.texts())[0]![1]).toContain(`server_password ${OLD}\n`);

      retype((text) => text.replace("server_password (hidden-1)\n", ""));
      expect(editor().getFiles().files[0]!.text).toBe(text);
      expect(editor().getFiles({ withoutSecrets: true }).files[0]!.text).toContain(
        "# Say (hidden) to join\n",
      );
    },
  );

  it("is covered in the message of a page that can't save", async () => {
    const onSave = vi.fn().mockRejectedValue(new Error(`No room for ${OLD}.`));
    const { editor, retype, everything } = open({
      files: repeating("server_password"),
      finish: "save",
      onSave,
    });
    retype((text) => text.replace("server_password (hidden-1)", `server_password ${NEW}`));
    await act(() => editor().save());
    expect(button("Dismiss").parentElement!.textContent).toContain("No room for ••••••••.");
    expect(await everything()).not.toContain(OLD);
    expect(onSave).toHaveBeenCalledExactlyOnceWith(editor().getFiles());
  });

  it("is an ordinary word for another editor on the page", async () => {
    const first = open({ files: repeating("server_password") });
    first.retype((text) => text.replace("server_password (hidden-1)\n", ""));
    const comment = files(`# Say ${OLD} to join\n${ROUND}`);
    const second = show({ files: comment });
    expect(second.editor().getFiles({ withoutSecrets: true })).toEqual(comment);
    expect(await first.everything()).not.toContain(OLD);
  });
});

describe("the files that somebody downloads", () => {
  it("have a copy without passwords when they repeat one that is in another file", async () => {
    const { downloads, everything, retype } = open({
      files: files(`server_password ${OLD}\nimport ${RULES}\n${ROUND}`, [
        RULES,
        `# Say ${OLD} to join\nserver_region europe\n`,
      ]),
    });
    fireEvent.click(button("View config"));
    fireEvent.click(screen.getByRole("tab", { name: RULES }));
    retype((text) => text.replace("europe", "usa"));
    fireEvent.click(button("Review & export"));
    expect(screen.getByText("This is rules.txt, the only file that has changed.")).toBeTruthy();
    expect(
      screen.getByText(/^This file contains passwords or webhook values, so take care/),
    ).toBeTruthy();
    fireEvent.click(button("Copy the text"));
    await screen.findByText("Copied without the passwords. Paste it into a text file.");
    fireEvent.click(button("Copy without passwords"));
    await screen.findByText("A copy of rules.txt without passwords was handed to your browser.");
    expect((await downloads.texts())[0]).toEqual([
      "rules.txt",
      "# Say (hidden) to join\nserver_region usa\n",
    ]);
    expect(await everything()).not.toContain(OLD);
  });
});
