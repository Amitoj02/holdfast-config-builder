import { OLD_NETWORK_MODES } from "../../core/checks";
import { REGIONS } from "../../core/data/game";
import { SERVER_FIELDS } from "../../core/fields";
import type { Config } from "../../core/types";
import { list, plural } from "../../core/words";
import { useActions, useEditor, useHost } from "../state/context";
import { Button, cx, Icon, Note } from "../ui";
import { FieldRow } from "./FieldRow";
import { BrokenRounds } from "./round-start";
import { ServerKept } from "./server-kept";
import { PlayerRanges } from "./server-ranges";
import { asSet, ChoiceRow, NumberRow, TextRow } from "./server-rows";
import { AdminPassword, JoinPassword } from "./server-secrets";
import { WhatComesNext } from "./server-voting";
import { AddWebhooks, Webhooks } from "./server-webhooks";

export function ServerPanel() {
  const isNarrow = useEditor(({ size }) => size === "narrow");
  const isBroken = useEditor(({ config }) => config.broken !== null);
  // Where the first round starts is then unknown, and with it which settings are for the server.
  if (isBroken) return <BrokenRounds />;
  return (
    <article className={cx("server")} aria-label="Server settings">
      <header className={cx("srv-h")}>
        {!isNarrow && <h2>Server settings</h2>}
        <Scope />
      </header>
      <MissingFiles />
      <section>
        <h3>Name and access</h3>
        <TextRow
          field="server_name"
          note="What players see in the server list."
          placeholder="Type a name"
          whyNeeded="The server needs a name."
        />
        <TextRow field="server_welcome_message" placeholder="Type a message" />
        <Region />
        <JoinPassword />
        <AdminPassword />
        <HostNote />
        <AddWebhooks />
      </section>
      <Webhooks />
      <PlayerRanges />
      <WhatComesNext />
      <section>
        <h3>Network, artillery and era</h3>
        <NetworkMode />
        <NumberRow
          field="artillery_fieldgun_respawn_timer"
          note="Destroyed guns come back after this time, on every map."
          step={10}
          max={3600}
          unit="seconds"
        />
        <NumberRow
          field="artillery_rocketlauncher_respawn_timer"
          step={10}
          max={3600}
          unit="seconds"
        />
        <Era />
      </section>
      <SharedSettings />
      <ServerKept />
    </article>
  );
}

/** Says how far a change here reaches. */
function Scope() {
  const rounds = useEditor(({ config }) => config.rounds.length);
  const hasShared = useEditor(({ config }) => sharedFilesOf(config).length > 0);
  const reach = rounds > 1 ? `, so all ${rounds} rounds` : "";
  return (
    <p className={cx("scope")}>
      <Icon name="info" size={15} />
      {`Changes here affect the whole server${reach}.${hasShared ? " Shared settings ask you first." : ""}`}
    </p>
  );
}

/** The settings above it are the ones that a common hosting panel has fields for. */
function HostNote() {
  const { replacedAtStart } = useHost();
  // The page knows the host, and then each row says it by itself.
  if (replacedAtStart) return null;
  return (
    <p className={cx("hint")}>
      Some hosting panels replace these settings every time the server starts. If yours does, set
      them in the panel.
    </p>
  );
}

/** Shared files for the whole server that nobody has added yet. */
function MissingFiles() {
  const { chooseSharedFile } = useActions();
  const config = useEditor((state) => state.config);
  return missingFilesOf(config).map((file) => (
    <section key={file} data-field="imports">
      <Note
        kind="bad"
        title={`Some of the server's settings are in ${file}, which isn't here.`}
        action={<Button onClick={() => chooseSharedFile(file)}>Add the file</Button>}
      >
        You see only what this file sets. Add the shared file to see and change the rest.
      </Note>
    </section>
  ));
}

/** The imports that are still lines of their own, because there is no file to put in their place. */
function missingFilesOf({ missing, serverLines }: Config): readonly string[] {
  const named = serverLines.flatMap(({ content }) =>
    content.kind === "import" ? [content.value] : [],
  );
  return missing.filter((file) => named.includes(file));
}

function sharedFilesOf({ doc, serverLines }: Config): readonly string[] {
  return [...new Set(serverLines.map(({ file }) => file))].filter(
    (file) => file !== doc.files.entry,
  );
}

function Region() {
  return (
    <ChoiceRow
      field="server_region"
      options={REGIONS.map(({ id, name }) => ({ value: id, name }))}
      note={(region) =>
        REGIONS.some(({ id }) => id === region)
          ? undefined
          : `The builder doesn't know “${region}”. It stays exactly as written until you pick another one.`
      }
      sayOther="Not in the builder's list"
      width={220}
    />
  );
}

const NETWORK_MODES = [
  { value: "Standard", name: "Standard", about: "The normal choice, made for full servers" },
  { value: "Competitive", name: "Competitive", about: "For melee arenas, 64 players at most" },
];

const isRetired = (mode: string) =>
  OLD_NETWORK_MODES.some((old) => old.toLowerCase() === mode.toLowerCase());

function NetworkMode() {
  const isOld = useEditor(({ config: { server } }) => {
    const mode = server.network_broadcast_mode;
    return mode.state === "set" && isRetired(mode.value);
  });
  return (
    <ChoiceRow
      field="network_broadcast_mode"
      options={NETWORK_MODES}
      note={(mode) => {
        if (mode === "Standard") return "The normal choice, made for full servers.";
        if (mode === "Competitive") {
          return "More precise, for melee arenas. The whole server is limited to 64 players.";
        }
        return isRetired(mode)
          ? `“${mode}” was retired. Pick one of the two current modes.`
          : `Holdfast doesn't list “${mode}”. Pick one of its two modes.`;
      }}
      sayOther={isOld ? "Retired by Holdfast" : "Not listed by Holdfast"}
      width={320}
    />
  );
}

/** The era can't be switched: no side, class or map of one fits the other. */
function Era() {
  const { openDialog } = useActions();
  const { fileActions } = useHost();
  const value = useEditor(({ config }) => config.server.frontlines_mode);
  return (
    <FieldRow
      field="frontlines_mode"
      // Holdfast's own page says that a file without this setting means Nations at War.
      value={value.state === "unset" ? asSet(false) : value}
      note={(isFrontlines) =>
        isFrontlines
          ? "Every round uses First World War sides, classes and maps."
          : `Every round uses Napoleonic sides, classes and maps. Frontlines would switch the whole server${fileActions ? ", so it starts as a new setup" : ""}.`
      }
      onSetHere={() => {}}
    >
      {(isFrontlines) =>
        isFrontlines || !fileActions ? (
          <span className={cx("unk")}>{isFrontlines ? "Frontlines" : "Nations at War"}</span>
        ) : (
          <Button isSmall onClick={() => openDialog({ type: "new", preset: "ww1" })}>
            Start a Frontlines setup
          </Button>
        )
      }
    </FieldRow>
  );
}

/** Which settings come from files that other configs can read as well. */
function SharedSettings() {
  const config = useEditor((state) => state.config);
  const { sharedWith } = useHost();
  const files = sharedFilesOf(config);
  if (files.length === 0) return null;
  return (
    <section data-field="imports">
      <h3>Shared settings</h3>
      {files.map((file) => {
        const count = SERVER_FIELDS.filter(({ id }) => {
          const value = config.server[id];
          return value.state === "set" && value.shared === file;
        }).length;
        const others = sharedWith?.[file] ?? [];
        return (
          <p className={cx("hint")} key={file}>
            {count === 0 ? "Some lines" : plural(count, "setting")} here{" "}
            {count === 1 ? "comes" : "come"} from <code>{file}</code>
            {others.length > 0 &&
              `, which ${list(others)} ${others.length === 1 ? "uses" : "use"} too`}
            . When you change one, you choose whether the shared file changes or only this config.
          </p>
        );
      })}
    </section>
  );
}
