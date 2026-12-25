import { useMemo } from "react";

import { sampleConfig } from "../../core/presets";
import { pickFiles, type ChosenFiles } from "../state/chosen-files";
import { useActions, useEditor, useHost } from "../state/context";
import { sortFiles } from "../state/sort-files";
import { cx, Dialog, Icon, Note, type IconName } from "../ui";
import { EXAMPLE } from "./example";
import { hasOwnEdits, takeFiles } from "./take-files";

/** Opens files from this device. `chosen` came already, and something is still open about them. */
export function OpenFiles({ chosen }: { chosen: ChosenFiles | undefined }) {
  const actions = useActions();
  const host = useHost();
  const name = useEditor((state) => state.doc.name);
  const isRisky = useEditor(hasOwnEdits);
  const { files = [], refused = [] } = chosen ?? {};
  const sorted = useMemo(() => (files.length > 0 ? sortFiles(files) : null), [files]);
  const choices = sorted?.kind === "ask" ? sorted.choices : [];
  const start = useMemo(() => sampleConfig(), []);
  const pick = async () => takeFiles(actions, await pickFiles({ isMultiple: true }));

  return (
    <Dialog
      className={cx("open")}
      title={choices.length > 0 ? "Which one is the main file?" : "Open a config"}
      subtitle={
        choices.length > 0
          ? "More than one of these files has rounds. The server starts with one of them."
          : "Files stay on your device."
      }
      onClose={actions.closeDialog}
    >
      {refused.length > 0 && (
        <div role="alert">
          <Note
            kind="bad"
            title={
              refused.length === 1 ? "This file can't be opened" : "These files can't be opened"
            }
          >
            {refused.join(" ")}
          </Note>
        </div>
      )}
      <ul className={cx("fls", "big")}>
        {choices.map(({ file, about }, index) => (
          <Row
            key={file.name}
            isFirst={index === 0}
            name={file.name}
            about={about}
            onPick={() => takeFiles(actions, { files, refused }, file)}
          />
        ))}
        {choices.length === 0 && (
          <Row
            icon="open"
            isFirst
            name="Choose files"
            about="A .txt config with its shared files. You can also drop them on the editor."
            onPick={pick}
          />
        )}
      </ul>
      {choices.length === 0 && (
        <>
          <h3>Or try an example</h3>
          <ul className={cx("fls", "big")}>
            <Row
              name={EXAMPLE.files.entry}
              about={EXAMPLE.about}
              onPick={() => {
                actions.openDialog({ type: "report", files: EXAMPLE.files, spare: EXAMPLE.spare });
              }}
            />
            {!host.files && (
              <Row
                name={start.files.entry}
                about="The lineup you started with, as it was"
                onPick={() => {
                  const { entry } = start.files;
                  const [label, message] = [`open ${entry}`, `Opened ${entry}`];
                  actions.openFiles(start.files, { label, message, name: start.name, isNew: true });
                }}
              />
            )}
          </ul>
        </>
      )}
      {isRisky && (
        <p className={cx("hint")}>Opening a file replaces {name}. Undo brings it back.</p>
      )}
    </Dialog>
  );
}

interface RowProps {
  icon?: IconName;
  name: string;
  about: string;
  isFirst?: boolean;
  onPick(): void;
}

function Row({ icon = "file", name, about, isFirst, onPick }: RowProps) {
  return (
    <li>
      <button type="button" data-first={isFirst || undefined} onClick={onPick}>
        <Icon name={icon} size={24} />
        <span>
          <b>{name}</b>
          <small>{about}</small>
        </span>
        <Icon name="right" size={16} />
      </button>
    </li>
  );
}
