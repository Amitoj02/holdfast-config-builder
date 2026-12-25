import { useCallback, useRef } from "react";

import { Dialogs } from "../dialogs";
import { Review } from "../review/Review";
import { useActions, useEditor, useHost, useStore } from "../state/context";
import { useJump, useKeepFocus } from "../state/focus";
import { pressKey } from "../state/keys";
import { useSize } from "../state/size";
import { cx, Message, Tooltip } from "../ui";
import { ConfigView } from "./ConfigView";
import { Foot } from "./Foot";
import { inert } from "./inert";
import { PhoneBar } from "./PhoneBar";
import { RotationList } from "./RotationList";
import { RoundPanel } from "./RoundPanel";
import { ServerPanel } from "./ServerPanel";
import { Toolbar } from "./Toolbar";
import { WayBack } from "./WayBack";

const REGION = { round: "Selected round", server: "Server settings", review: "Review" };

/** The frame of the editor: what is where, and what covers what when there is less room. */
export function Layout() {
  const store = useStore();
  const actions = useActions();
  const { className, style } = useHost();
  const state = useEditor();
  const { view, pane, selected, configView, dialog, message, announcement } = state;

  const root = useRef<HTMLElement | null>(null);
  const measure = useSize(store);
  const setRoot = useCallback(
    (element: HTMLElement | null) => {
      root.current = element;
      measure(element);
    },
    [measure],
  );
  const detail = useRef<HTMLDivElement>(null);
  useJump(detail, state.jump);
  useKeepFocus(root);

  const isNarrow = state.size === "narrow";
  const isReview = view === "review";
  const isPageOpen = isNarrow && pane === "detail" && !isReview;
  const hasPage = view === "server" || selected !== null;
  // What is typed there is about the text as it is now, so nothing else may change it.
  const isTyping = configView.isOpen && configView.text !== null;
  // Without the room for both, the config lies over the page of a round, and on a phone over all.
  const isUnderConfig =
    isTyping || (configView.isOpen && !state.isRoomy && (isNarrow || !isReview));

  const isBesideConfig = configView.isOpen && state.isRoomy;
  const content = (
    <div
      className={cx("detail", isReview && "full")}
      role="region"
      aria-label={REGION[view]}
      ref={detail}
      // Another round begins at the top, with nothing half typed from the one before.
      key={view === "round" ? selected : view}
      {...inert(isUnderConfig || (isNarrow && !isPageOpen && !isReview))}
    >
      {isPageOpen && hasPage && <PhoneBar />}
      {view === "round" && <RoundPanel />}
      {view === "server" && <ServerPanel />}
      {isReview && <Review />}
    </div>
  );

  return (
    <section
      className={["hcb", isBesideConfig && cx("push"), className].filter(Boolean).join(" ")}
      style={style}
      ref={setRoot}
      // A click between two controls belongs to the editor too, and then its keys work.
      tabIndex={-1}
      aria-label="Config builder"
      onKeyDown={(event) => pressKey(event, store, actions)}
    >
      <div className={cx("under", isTyping && "typing")} {...inert(dialog !== null)}>
        <div {...inert(isTyping)}>
          {!(isPageOpen && hasPage) && <Toolbar />}
          {state.cameFromReview && !isReview && <WayBack />}
        </div>
        <div className={cx("body")}>
          {isReview ? (
            content
          ) : (
            <div className={cx("panes", isNarrow && `at-${pane}`)}>
              <RotationList isCovered={isPageOpen || (isNarrow ? isUnderConfig : isTyping)} />
              {content}
            </div>
          )}
          {configView.isOpen && <ConfigView />}
        </div>
        {isNarrow && !isReview && <Foot isCovered={isTyping} />}
      </div>
      <Dialogs />
      <div className={cx("layer")}>
        <Tooltip />
      </div>
      {message && (
        <Message
          key={message.id}
          time={message.time}
          isHidden={message.isHidden}
          onUndo={message.hasUndo ? actions.undo : undefined}
          onClose={actions.closeMessage}
        >
          {message.text}
        </Message>
      )}
      <div className={cx("sr")} role="status">
        {/* The same words again are only read again when they are a new element. */}
        <span key={announcement.id}>{announcement.text}</span>
      </div>
    </section>
  );
}
