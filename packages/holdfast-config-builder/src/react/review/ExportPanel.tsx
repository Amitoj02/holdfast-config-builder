import { useState } from "react";

import type { ConfigFile, ConfigFiles } from "../../core/files";
import { allSecretsOf, hasSecrets, withoutMarks } from "../../core/secrets";
import { plural } from "../../core/words";
import { download, nameWithoutFolders } from "../download";
import { useActions, useEditor, useStore } from "../state/context";
import { Button, cx, Icon } from "../ui";
import { FileList } from "./FileList";
import { filesToDownload, saySecrets, sayWhich } from "./files";

/** Hands the files to the person who made them, with and without passwords. */
export function ExportPanel({ mustFix }: { mustFix: number }) {
  const { markExported } = useActions();
  const store = useStore();
  const state = useEditor();
  const { config, doc } = state;
  const [message, setMessage] = useState("");
  const isBlocked = mustFix > 0;
  const names = filesToDownload(state).map(({ name }) => name);
  const pick = ({ files }: ConfigFiles) => files.filter(({ name }) => names.includes(name));
  const all = withoutMarks(doc.files);
  const files = pick(all);
  const which = sayWhich(state);

  /** Gives false when a file can't be written. */
  const hand = (files: readonly ConfigFile[], what = nameThem(files)): boolean => {
    try {
      void download(files).then(() => setMessage(sayHanded(files, what)));
      store.remember({ ...doc.files, files });
      return true;
    } catch (error) {
      setMessage((error as Error).message);
      return false;
    }
  };
  const downloadAll = () => {
    if (hand(files)) markExported();
  };
  /** Passwords only ever leave in a file, because other programs can read what was copied. */
  const withPasswords = hasSecrets({ ...doc.files, files }, allSecretsOf(doc));
  const copyText = async () => {
    const [file] = withPasswords ? pick(store.withoutSecrets()) : files;
    try {
      await navigator.clipboard.writeText(file!.text);
      setMessage(
        `Copied${withPasswords ? " without the passwords" : ""}. Paste it into a text file.`,
      );
      if (!withPasswords) markExported();
    } catch {
      setMessage("Your browser blocked copying. Open View config and select the text there.");
    }
  };
  const downloadCopy = () => {
    const copies = pick(store.withoutSecrets());
    hand(copies, `A copy of ${nameThem(copies)} without passwords`);
  };

  return (
    <>
      <h3>{doc.files.files.length + config.missing.length > 1 ? "Your files" : "Your file"}</h3>
      <FileList
        isBlocked={isBlocked}
        onDownload={(name) => hand(all.files.filter((file) => file.name === name))}
      />
      <Button kind="pri" icon="save" isWide disabled={isBlocked} onClick={downloadAll}>
        {files.length === 1 ? "Download .txt" : `Download ${nameThem(files)}`}
      </Button>
      {files.length === 1 && (
        <Button icon="copy" isWide disabled={isBlocked} onClick={() => void copyText()}>
          Copy the text
        </Button>
      )}
      {withPasswords && (
        <Button icon="save" isWide disabled={isBlocked} onClick={downloadCopy}>
          Copy without passwords
        </Button>
      )}
      {isBlocked && (
        <p className={cx("hint")}>
          Fix {mustFix === 1 ? "the problem" : `the ${mustFix} problems`} first. Your edits are
          safe.
        </p>
      )}
      {which && !isBlocked && <p className={cx("hint")}>{which}</p>}
      <p className={cx("hint")}>
        <Icon name="lock" size={14} />
        {saySecrets(config, files)}
      </p>
      <p className={cx("msg")} role="status">
        {message}
      </p>
    </>
  );
}

function nameThem(files: readonly ConfigFile[]): string {
  const [first] = files;
  return first && files.length === 1
    ? nameWithoutFolders(first.name)
    : plural(files.length, "file");
}

function sayHanded(files: readonly ConfigFile[], what: string): string {
  if (files.length === 1) return `${what} was handed to your browser.`;
  return `${what} were handed to your browser. It may ask whether several downloads are allowed. If a file is missing, download it from the list above.`;
}
