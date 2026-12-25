import type { ConfigFile } from "../../core/files";
import { plural } from "../../core/words";
import { folderOf } from "../download";
import { useEditor } from "../state/context";
import { changedFiles } from "../state/select";
import type { Snapshot } from "../state/snapshot";
import { cx, Icon, IconButton } from "../ui";

interface FileListProps {
  isBlocked: boolean;
  onDownload(name: string): void;
}

/** Every file of the config. With more than one, each can be downloaded by itself. */
export function FileList({ isBlocked, onDownload }: FileListProps) {
  const state = useEditor();
  const { files } = state.doc.files;
  return (
    <ul className={cx("fls")}>
      {files.map((file) => (
        <li key={file.name}>
          <Icon name="file" />
          <span>
            <b>{file.name}</b>
            <small>{sayFile(state, file)}</small>
          </span>
          {files.length > 1 && (
            <IconButton
              icon="save"
              kind="ghost"
              label={`Download ${file.name}`}
              disabled={isBlocked}
              onClick={() => onDownload(file.name)}
            />
          )}
        </li>
      ))}
      {state.config.missing.map((name) => (
        <li key={name}>
          <Icon name="file" />
          <span>
            <b>{name}</b>
            <small>Missing</small>
          </span>
        </li>
      ))}
    </ul>
  );
}

function sayFile(state: Snapshot, file: ConfigFile): string {
  const { config, doc } = state;
  const isMain = file.name === doc.files.entry;
  const words = [plural(config.lines.get(file.name)?.length ?? 0, "line")];
  if (isMain && !config.broken) words.push(plural(config.rounds.length, "round"));
  if (doc.files.files.length > 1 && changedFiles(state).includes(file)) words.push("changed");
  const folder = folderOf(file.name);
  return folder ? `${words.join(", ")}. Belongs in the folder ${folder}` : words.join(", ");
}
