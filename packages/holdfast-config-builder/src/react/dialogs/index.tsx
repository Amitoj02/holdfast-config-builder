import { useEditor, useHost } from "../state/context";
import { roundOf } from "../state/select";
import { AddMaps } from "./AddMaps";
import { ChangeMap } from "./ChangeMap";
import { CopyRules } from "./CopyRules";
import { DropFiles } from "./DropFiles";
import { FindSetting } from "./FindSetting";
import { NewRotation } from "./NewRotation";
import { OpenFiles } from "./OpenFiles";
import { Report } from "./Report";
import { SharedChange } from "./SharedChange";

/** The dialog that is open, and the place for files that are dropped on the editor. */
export function Dialogs() {
  const { fileActions } = useHost();
  return (
    <>
      <OpenDialog />
      {fileActions && <DropFiles />}
    </>
  );
}

function OpenDialog() {
  const dialog = useEditor((state) => state.dialog);
  const round = useEditor((state) =>
    state.dialog && "round" in state.dialog ? roundOf(state, state.dialog.round) : undefined,
  );
  switch (dialog?.type) {
    case "add-maps":
      return <AddMaps search={dialog.search} />;
    case "change-map":
      return round && <ChangeMap round={round} />;
    case "new":
      return <NewRotation preset={dialog.preset} />;
    case "open":
      return <OpenFiles chosen={dialog.chosen} />;
    case "report":
      return <Report found={dialog} />;
    case "copy-rules":
      return round && <CopyRules from={round} />;
    case "find":
      return <FindSetting />;
    case "shared":
      return <SharedChange question={dialog} />;
    default:
      return null;
  }
}
