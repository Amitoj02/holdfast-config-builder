import { useLayoutEffect, useMemo, useRef } from "react";

import type { ConfigFile } from "../../core/files";
import type { Config } from "../../core/types";
import { list, plural } from "../../core/words";
import { NOT_MISSING } from "../state/actions";
import { pickFiles } from "../state/chosen-files";
import { useActions, useHost } from "../state/context";
import type { FoundFiles } from "../state/snapshot";
import { filesFor } from "../state/sort-files";
import { Button, cx, Dialog, Note } from "../ui";
import { findingsIn, sayReaders, type Finding } from "./findings";
import { openFound } from "./take-files";

/** What was found in files, before they take the place of the config. */
export function Report({ found }: { found: FoundFiles }) {
  const actions = useActions();
  const { files, added = [], leftOut = [] } = found;
  const { config, missing, readers, broken, kept, worthALook, more } = useMemo(
    () => findingsIn(files),
    [files],
  );
  const rounds = config.rounds.length;
  const isComplete = missing.length === 0;

  // The button for the missing file is gone once it is there.
  const open = useRef<HTMLButtonElement>(null);
  const isReady = isComplete && added.length > 0;
  useLayoutEffect(() => {
    if (isReady) open.current?.focus({ preventScroll: true });
  }, [isReady]);

  return (
    <Dialog
      className={cx("report")}
      title={files.entry}
      subtitle={rounds === 0 ? "No rounds found" : `${plural(rounds, "round")} found`}
      onClose={actions.closeDialog}
      footer={
        <>
          <Button onClick={() => actions.openDialog({ type: "open" })}>Choose another file</Button>
          <Button
            ref={open}
            data-first={isComplete || undefined}
            kind={isComplete ? "pri" : undefined}
            onClick={() => openFound(actions, files)}
          >
            {isComplete
              ? "Open in the editor"
              : `Open without ${missing.length === 1 ? "it" : "them"}`}
          </Button>
        </>
      }
    >
      {added.length > 0 && <Added config={config} names={added} />}
      {!isComplete && <Missing found={found} names={missing} readers={readers} />}
      {broken && (
        <Note kind="bad" title={broken.title}>
          {broken.why}
        </Note>
      )}
      <List title="Kept exactly as written" findings={kept} />
      <List title="Worth a look" findings={worthALook} />
      {more > 0 && <p className={cx("hint")}>And {more} more. Review lists all of them.</p>}
      <List title="Left out" findings={leftOut.map((text) => ({ code: [], text }))} />
    </Dialog>
  );
}

function List({ title, findings }: { title: string; findings: readonly Finding[] }) {
  if (findings.length === 0) return null;
  return (
    <>
      <h3>{title}</h3>
      <ul className={cx("kept")}>
        {findings.map(({ code, text }) => (
          <li key={text}>
            {code.map((line, index) => (
              <code key={index}>{line}</code>
            ))}
            <span>{text}</span>
          </li>
        ))}
      </ul>
    </>
  );
}

function Added({ config, names }: { config: Config; names: readonly string[] }) {
  const isOne = names.length === 1;
  const rules = names
    .flatMap((name) => config.lines.get(name) ?? [])
    .filter(({ kind }) => kind === "setting").length;
  return (
    <Note
      kind="good"
      title={isOne ? `${names[0]} added` : `${plural(names.length, "shared file")} added`}
    >
      {sayReaders(config, ({ file }) => names.includes(file))} {plural(rules, "rule")} from{" "}
      {isOne ? "it" : list(names)}.
    </Note>
  );
}

interface MissingProps {
  found: FoundFiles;
  names: readonly string[];
  readers: string;
}

function Missing({ found, names, readers }: MissingProps) {
  const actions = useActions();
  const { finish } = useHost();
  const isOne = names.length === 1;

  const add = async () => {
    const spare = filesFor(names, found.spare ?? []);
    if (spare.length > 0) {
      actions.openDialog(withFiles(found, spare));
      return;
    }
    const { files, refused } = await pickFiles({ isMultiple: !isOne });
    // A single file is the one that was asked for, whatever its name is on this device.
    const [first] = files;
    const wanted = isOne && first ? [{ ...first, name: names[0]! }] : filesFor(names, files);
    if (wanted.length > 0) actions.openDialog(withFiles(found, wanted));
    const why = refused[0] ?? (wanted.length === 0 && NOT_MISSING);
    if (why) actions.showMessage(why);
  };

  return (
    <Note
      kind="bad"
      title={isOne ? `${names[0]} is missing` : `${names.length} shared files are missing`}
      action={
        <Button data-first kind="line" onClick={add}>
          {isOne ? "Add the file" : "Add the files"}
        </Button>
      }
    >
      {!isOne && `${list(names)}. `}
      {readers} rules from {isOne ? "this file" : "these files"}. You can look around without{" "}
      {isOne ? "it" : "them"}, but{" "}
      {finish === "save"
        ? "some rules stay unknown until then."
        : `exporting stays off until ${isOne ? "it is" : "they are"} here, because the result could not be trusted.`}
    </Note>
  );
}

/** The same report with more shared files. */
function withFiles(found: FoundFiles, more: readonly ConfigFile[]): FoundFiles {
  const { files, added = [] } = found;
  return {
    ...found,
    files: { ...files, files: [...files.files, ...more] },
    added: [...added, ...more.map(({ name }) => name)],
  };
}
