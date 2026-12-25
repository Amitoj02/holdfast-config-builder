import { useActions, useEditor, useRoundImage } from "../state/context";
import { mapNameOf, roundOf } from "../state/select";
import { cx, Icon, IconButton, MapPicture } from "../ui";
import { History } from "./History";
import { MoreMenu } from "./MoreMenu";

/** The bar of a narrow editor above a round or the server settings: where you are and the way back. */
export function PhoneBar() {
  const { showList } = useActions();
  const imageOf = useRoundImage();
  const state = useEditor();
  const round = state.view === "round" ? roundOf(state) : undefined;
  return (
    <header className={cx("crumb")}>
      <IconButton icon="left" kind="ghost" label="Back to the rotation" onClick={showList} />
      {round ? <MapPicture image={imageOf(round)} /> : <Icon name="server" size={22} />}
      <span>
        <h2>{round ? mapNameOf(round) : "Server settings"}</h2>
        <small>
          {round
            ? `Round ${round.number} of ${state.config.rounds.length}`
            : "For the whole server"}
        </small>
      </span>
      <History />
      <MoreMenu />
    </header>
  );
}
