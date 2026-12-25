import { useActions, useEditor, useRoundImage } from "../state/context";
import { cx, MapPicture } from "../ui";
import { sayOrder, sayRound } from "./say-round";

/** What the config means for the people who play on the server, one round after another. */
export function Plan() {
  const { goTo } = useActions();
  const imageOf = useRoundImage();
  const config = useEditor((state) => state.config);
  if (config.broken || config.rounds.length === 0) return null;
  return (
    <section>
      <h3>What players will get</h3>
      <p className={cx("hint")}>{sayOrder(config)}</p>
      <ol className={cx("plan")}>
        {config.rounds.map((round) => {
          const { title, text } = sayRound(round, config);
          return (
            <li key={round.id}>
              <button
                type="button"
                onClick={() => goTo({ target: "game_mode", round: round.id, isFromReview: true })}
              >
                <MapPicture image={imageOf(round)} />
                <span>
                  <b>{title}</b>
                  <span>{text}</span>
                </span>
              </button>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
