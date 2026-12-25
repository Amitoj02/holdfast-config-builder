import type { ConfigFiles } from "../../core/files";
import { PRESETS } from "../../core/presets";
import { plural } from "../../core/words";
import { writeConfig } from "../../core/write";
import { useActions, useEditor, useHost } from "../state/context";
import { Button, cx, Dialog, Icon, MapPicture, Note } from "../ui";
import { hasOwnEdits } from "./take-files";

const BLANK = "New rotation";

/** Ways to start a new config. `preset` is the one to point at. */
export function NewRotation({ preset }: { preset: string | undefined }) {
  const { closeDialog, openDialog, openFiles, openReview } = useActions();
  const { finish, mapImage } = useHost();
  const name = useEditor((state) => state.doc.name);
  const count = useEditor((state) => state.changes.length);
  const isRisky = useEditor(hasOwnEdits);

  const start = (name: string, files: ConfigFiles, label: string) =>
    openFiles(files, { name, isNew: true, label, message: `${name} is ready to edit` });
  const startBlank = () => {
    const server = { server_name: "My Holdfast Server" };
    start(BLANK, writeConfig(BLANK, { server, rounds: [] }), "start with a blank setup");
  };

  return (
    <Dialog
      className={cx("new")}
      title="Start a new rotation"
      subtitle="Each one opens straight in the editor, and you can change everything."
      onClose={closeDialog}
    >
      {isRisky && (
        <Note
          title={`${name} has ${plural(count, "change")} you haven't ${finish === "save" ? "saved" : "exported"}.`}
          action={
            <Button onClick={openReview}>
              {finish === "save" ? "Save it first" : "Export it first"}
            </Button>
          }
        >
          Starting something new replaces it here. Undo brings it back.
        </Note>
      )}
      <div className={cx("starts")}>
        {PRESETS.map(({ id, name, about, maps, configName, files }) => (
          <button
            key={id}
            type="button"
            className={cx("start", id === preset && "on")}
            data-first={id === preset || undefined}
            onClick={() => start(configName, files(), `start from ${name}`)}
          >
            <span className={cx("tri")}>
              {maps.map((map) => (
                <MapPicture key={map} image={mapImage?.(map, "small")} />
              ))}
            </span>
            <b>{name}</b>
            <small>{about}</small>
          </button>
        ))}
        <button type="button" className={cx("start", "plain")} onClick={startBlank}>
          <Icon name="plus" size={26} />
          <b>Blank setup</b>
          <small>No rounds yet, just the usual server settings.</small>
        </button>
        <button
          type="button"
          className={cx("start", "plain")}
          onClick={() => openDialog({ type: "open" })}
        >
          <Icon name="open" size={26} />
          <b>Open a file</b>
          <small>Continue with a .txt config that you already use.</small>
        </button>
      </div>
    </Dialog>
  );
}
