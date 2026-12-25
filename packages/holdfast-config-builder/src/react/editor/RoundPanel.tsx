import { mapOf } from "../../core/data/game";
import { whyLocked } from "../../core/edit/locked";
import { sharedFileOf, valueOf } from "../../core/read";
import type { Round } from "../../core/types";
import { useActions, useEditor, useHost, useRoundImage } from "../state/context";
import { roundOf } from "../state/select";
import { Button, cx, MapPicture, Menu, Note } from "../ui";
import { sayShared, ShowLines } from "./FieldRow";
import { mapOfRound } from "./list-words";
import { AddRule, MeleeGroup, NameGroup, SappersGroup } from "./round-extra";
import { KeptRules, SharedRules } from "./round-kept";
import { LimitsGroup } from "./round-limits";
import { useRoundMenu } from "./round-menu";
import { ModeRow } from "./round-mode";
import { missingIn, PlayersRow } from "./round-players";
import { ArenaGroup, PlayersGroup, SpawnGroup, TicketsGroup } from "./round-rules";
import { ShipsGroup } from "./round-ships";
import { Matchup, Remark } from "./round-sides";
import { BrokenRounds, EmptyRotation } from "./round-start";
import { FriendlyFireRow, SoldiersRows, TimeRow } from "./round-top";

/** The selected round with all of its rules. */
export function RoundPanel() {
  const isBroken = useEditor(({ config }) => config.broken !== null);
  const round = useEditor((state) => roundOf(state));
  if (isBroken) return <BrokenRounds />;
  if (!round) return <EmptyRotation />;
  return (
    <article className={cx("round")} aria-label={`Round ${round.number}, ${mapOfRound(round)}`}>
      <MapStrip round={round} />
      <MissingFiles round={round} />
      <Scope round={round} />
      <div className={cx("two")}>
        <ModeRow round={round} />
        <TimeRow round={round} />
      </div>
      <Matchup round={round} />
      <div className={cx("grid")}>
        <div>
          <FriendlyFireRow round={round} />
        </div>
        <div>
          <SoldiersRows round={round} />
        </div>
      </div>
      <PlayersRow round={round} />
      <MoreRules round={round} />
    </article>
  );
}

/** The picture of the map, with what can be done with the round. */
function MapStrip({ round }: { round: Round }) {
  const { duplicateRound, openDialog } = useActions();
  const imageOf = useRoundImage();
  const isNarrow = useEditor(({ size }) => size === "narrow");
  const count = useEditor(({ config }) => config.rounds.length);
  const { map_name: value } = round.values;
  const isLocked = value.state === "unknown" || value.state === "unclear";
  return (
    <header className={cx("strip")} data-field="map_name">
      <MapPicture image={imageOf(round, "large")} />
      {!isNarrow && (
        <div className={cx("strip-t")}>
          <span>
            Round {round.number} of {count}
          </span>
          <h2>{mapOfRound(round)}</h2>
        </div>
      )}
      <div className={cx("strip-b")}>
        <Button
          icon="map"
          disabled={isLocked}
          onClick={() => openDialog({ type: "change-map", round: round.id })}
        >
          Change map
        </Button>
        <Button icon="copy" onClick={() => duplicateRound(round.id)}>
          {isNarrow ? "Duplicate" : "Duplicate round"}
        </Button>
        {isNarrow && <RoundMenu round={round} />}
      </div>
    </header>
  );
}

/** What the row in the list offers, for an editor that is too narrow to show both. */
function RoundMenu({ round }: { round: Round }) {
  const { moveRound } = useActions();
  const items = useRoundMenu(round, (by) => moveRound(round.id, round.number + by));
  return <Menu label="More for this round" items={items} />;
}

/** Asks for the shared files that a round reads and that aren't there. */
function MissingFiles({ round }: { round: Round }) {
  const { chooseSharedFile } = useActions();
  const config = useEditor((state) => state.config);
  return missingIn(round, config).map((file) => (
    <Note
      key={file}
      kind="bad"
      data-field="imports"
      title={`Some of this round's rules are in ${file}, which isn't here.`}
      action={<Button onClick={() => chooseSharedFile(file)}>Add the file</Button>}
    >
      You see only what this file sets. Add the shared file to see and change the rest.
    </Note>
  ));
}

/** What a change here is good for, and what is special about the map. */
function Scope({ round }: { round: Round }) {
  const config = useEditor((state) => state.config);
  const { sharedWith } = useHost();
  const { files } = config.doc;
  const hasShared = round.imports.some((path) => sharedFileOf(files, path) !== undefined);
  const { map_name: value } = round.values;
  const map = valueOf(value);
  const why =
    value.state === "unset"
      ? "This file does not set the map."
      : whyLocked(config, "map_name", value);
  return (
    <>
      <Remark icon="info">
        Changes here affect round {round.number} only.{hasShared && " Shared rules ask you first."}
      </Remark>
      {value.state === "set" && value.shared !== null && (
        <Remark icon="link">
          Map: {sayShared(config, value.shared, sharedWith?.[value.shared])}
        </Remark>
      )}
      {map !== undefined && !mapOf(map) && (
        <Remark icon="map">
          This map isn't in the builder's list. Its name stays exactly as written, and nobody can
          tell here which modes fit.
        </Remark>
      )}
      {why !== null && (
        <Remark icon={value.state === "unset" ? "info" : "lock"}>
          {why} <ShowLines value={value} />
        </Remark>
      )}
    </>
  );
}

function MoreRules({ round }: { round: Round }) {
  const { openDialog } = useActions();
  return (
    <div className={cx("more")}>
      <div className={cx("more-h")}>
        <h3>More rules</h3>
        <Button
          icon="search"
          kind="ghost"
          isSmall
          tip="Shortcut: /"
          onClick={() => openDialog({ type: "find" })}
        >
          Find a setting
        </Button>
      </div>
      <TicketsGroup round={round} />
      <ShipsGroup round={round} />
      <ArenaGroup round={round} />
      <LimitsGroup round={round} />
      <SappersGroup round={round} />
      <MeleeGroup round={round} />
      <NameGroup round={round} />
      <SpawnGroup round={round} />
      <PlayersGroup round={round} />
      <SharedRules round={round} />
      <KeptRules round={round} />
      <div className={cx("addr")}>
        <AddRule round={round} />
      </div>
    </div>
  );
}
