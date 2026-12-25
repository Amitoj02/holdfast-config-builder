import { useState, type ReactNode } from "react";

import { coverOf, hasPlaceholder, type SecretSetting } from "../../core/secrets";
import type { Config, SecretState, Value } from "../../core/types";
import { labelOf, nounOf } from "../../core/words";
import { useActions, useEditor, useHost } from "../state/context";
import { Button, cx, Icon, Switch, TextField } from "../ui";
import { FieldRow, isShared } from "./FieldRow";
import { asSet, useTypedText } from "./server-rows";

/** What is known about a secret. `none`: the file has no line for it. */
export type Secret = SecretState | "none";

/** Password managers would otherwise offer to fill in or to keep what belongs to a game server. */
const NOT_FOR_PASSWORD_MANAGERS = {
  autoComplete: "new-password",
  "data-1p-ignore": true,
  "data-bwignore": true,
  "data-lpignore": "true",
} as const;

/** A Discord webhook's whole address fits, so that it isn't cut without a word. */
const LONGEST_SECRET = 300;

export const EMPTY_LINE = "The file has this setting without a value.";

/** A file that doesn't set a secret is no gap: the row says what that means, and has a box to type. */
export function useSecret(setting: SecretSetting): Value<Secret> {
  const value = useEditor(({ config }) => config.server[setting]);
  return value.state === "unset" ? asSet("none") : value;
}

/** What the file has on the line of a secret. Never show it before somebody asks for it. */
function writtenIn({ lines }: Config, value: Value<Secret>): string {
  const at = value.state === "set" ? value.places[0] : undefined;
  return (at && lines.get(at.file)?.[at.line]?.value) ?? "";
}

export function AdminPassword() {
  const { finish } = useHost();
  const secret = useSecret("server_admin_password");
  const isStillPlaceholder = useEditor(({ config }) => hasPlaceholder(config, secret));
  const needed = "Your admins need a password to sign in.";
  const note = (state: Secret): string => {
    switch (state) {
      case "typed":
        return finish === "save"
          ? "Saved with the draft, and hidden in the config view."
          : "Written into the file you export, so take care who you share it with. The config view keeps it hidden.";
      case "held":
        return "Your admins sign in with it. It stays as it is until you change it.";
      case "placeholder":
        return "The file has a placeholder until you type one here. Everyone can read it, so anyone could sign in as admin with it.";
      case "off":
        return isStillPlaceholder
          ? `The file has a placeholder until you type one here. ${needed}`
          : `Its line is switched off until you type one here. ${needed}`;
      case "empty":
        return `${EMPTY_LINE} ${needed}`;
      case "none":
        return `Not set. The file leaves it out until you type one here. ${needed}`;
    }
  };
  return (
    <SecretRow
      setting="server_admin_password"
      secret={secret}
      note={note}
      placeholder="Type a password"
    />
  );
}

export function JoinPassword() {
  const { goTo, setSecret } = useActions();
  const setting = "server_password";
  const secret = useSecret(setting);
  // Somebody turned it on and has not typed one yet. Nothing is in the file until then.
  const [isAsked, setIsAsked] = useState(false);
  const note = (state: Secret): string => {
    switch (state) {
      case "typed":
      case "held":
        return "Only people with the password can join.";
      case "placeholder":
        return "The file has a placeholder that everyone can read, so it keeps nobody out. Type your own.";
      case "empty":
        return `${EMPTY_LINE} What the server does then is not documented.`;
      case "off":
      case "none":
        return isAsked ? "Anyone can join until you type a password." : "Anyone can join.";
    }
  };
  const isInFile = secret.state === "set" && secret.value !== "off" && secret.value !== "none";
  const turn = (isOn: boolean) => {
    setIsAsked(isOn);
    if (isOn) goTo({ target: setting, isQuiet: true });
    else if (isInFile) setSecret(setting, null);
  };
  return (
    <FieldRow
      field={setting}
      value={secret}
      note={note}
      onSetHere={() => turn(true)}
      more={
        secret.state === "set" &&
        (isInFile || isAsked) && (
          <div className={cx("nest")}>
            <SecretBox
              setting={setting}
              secret={secret}
              placeholder="Type a password"
              // The box stays while somebody empties it to type another one.
              onType={() => setIsAsked(true)}
            />
          </div>
        )
      }
    >
      {(_, describedBy) => (
        <Switch
          label={labelOf(setting)}
          isOn={isInFile || isAsked}
          onChange={turn}
          words={["Needed", "Off"]}
          describedBy={describedBy}
        />
      )}
    </FieldRow>
  );
}

interface SecretRowProps {
  setting: SecretSetting;
  secret: Value<Secret>;
  note: (state: Secret) => string;
  placeholder: string;
  /** What to know about it, below the box. */
  more?: ReactNode;
}

/** A secret that is typed into its row: hidden, with a button that shows it. */
export function SecretRow({ setting, secret, note, placeholder, more }: SecretRowProps) {
  return (
    <FieldRow field={setting} value={secret} note={note} more={more} isStacked onSetHere={() => {}}>
      {(_, describedBy) => (
        <SecretBox
          setting={setting}
          secret={secret}
          placeholder={placeholder}
          describedBy={describedBy}
          canRemove
        />
      )}
    </FieldRow>
  );
}

interface SecretBoxProps {
  setting: SecretSetting;
  secret: Value<Secret>;
  placeholder: string;
  describedBy?: string | undefined;
  /** Offers to take away a value that the page keeps back. One in the box is taken away there. */
  canRemove?: boolean;
  onType?(): void;
}

function SecretBox(props: SecretBoxProps) {
  const { setting, secret, placeholder, describedBy, canRemove, onType } = props;
  const { setSecret } = useActions();
  const written = useEditor(({ config }) => writtenIn(config, secret));
  const state = secret.state === "set" ? secret.value : "none";
  const isHeld = state === "held";
  const isTyped = state === "typed";

  const [isChanging, setIsChanging] = useState(false);
  if (isChanging && !isHeld) setIsChanging(false);
  const [isShown, setIsShown] = useState(false);
  if (isShown && !isTyped) setIsShown(false);

  const write = (text: string, isQuick: boolean) => {
    setSecret(setting, text.trim() === "" ? null : text, isQuick);
    onType?.();
  };
  const box = useTypedText({
    text: isTyped ? written : "",
    isShared: isShared(secret),
    onType: write,
    // Emptying the box takes the secret away. Before that, there is nothing in it to take away.
    onEmpty: () => isTyped && write("", true),
  });
  const [label, name] = [labelOf(setting), nounOf(setting)];

  if (isHeld && !isChanging) {
    return (
      <HeldSecret key={written} setting={setting} mark={written}>
        <Button aria-label={`Change the ${name}`} onClick={() => setIsChanging(true)}>
          Change
        </Button>
        {canRemove && (
          <Button
            kind="ghost"
            aria-label={`Remove the ${name}`}
            onClick={() => setSecret(setting, null)}
          >
            Remove
          </Button>
        )}
      </HeldSecret>
    );
  }
  return (
    <div className={cx("secret")}>
      <TextField
        label={label}
        type={isShown ? "text" : "password"}
        placeholder={placeholder}
        maxLength={LONGEST_SECRET}
        aria-describedby={describedBy}
        // The button that opened it is gone, and the next thing to do is to type.
        autoFocus={isChanging}
        {...NOT_FOR_PASSWORD_MANAGERS}
        {...box}
      />
      {isHeld ? (
        <Button aria-label={`Keep the ${name}`} onClick={() => setIsChanging(false)}>
          Keep it
        </Button>
      ) : (
        <Button
          disabled={!isTyped}
          aria-label={`${isShown ? "Hide" : "Show"} the ${name}`}
          onClick={() => setIsShown(!isShown)}
        >
          {isShown ? "Hide" : "Show"}
        </Button>
      )}
    </div>
  );
}

type Reveal =
  | { readonly step: "hidden" | "asking" }
  | { readonly step: "shown"; readonly value: string }
  | { readonly step: "failed"; readonly why: string };

const HIDDEN: Reveal = { step: "hidden" };

/** A secret that the page keeps back. Its value is here only as long as somebody looks at it. */
function HeldSecret(props: { setting: SecretSetting; mark: string; children: ReactNode }) {
  const { setting, mark, children } = props;
  const { onReveal } = useHost();
  const doc = useEditor((state) => state.doc);
  const [reveal, setReveal] = useState(HIDDEN);
  const [lastDoc, setLastDoc] = useState(doc);
  if (doc !== lastDoc) {
    setLastDoc(doc);
    setReveal(HIDDEN);
  }

  const [label, name] = [labelOf(setting), nounOf(setting)];
  const show = async (ask: NonNullable<typeof onReveal>) => {
    const asking: Reveal = { step: "asking" };
    // An answer that comes after the config changed is for nobody any more.
    const finish = (next: Reveal) => setReveal((now) => (now === asking ? next : now));
    setReveal(asking);
    try {
      finish({ step: "shown", value: await ask(mark) });
    } catch (error) {
      const why = error instanceof Error ? coverOf({ doc })(error.message) : "";
      finish({ step: "failed", why: why || `The ${name} could not be shown. Try again.` });
    }
  };
  return (
    <div className={cx("secret")}>
      {reveal.step === "shown" ? (
        <TextField label={label} value={reveal.value} onChange={() => {}} readOnly />
      ) : (
        <span className={cx("unk")}>
          <Icon name="lock" size={15} />
          Set
        </span>
      )}
      {onReveal &&
        (reveal.step === "shown" ? (
          <Button aria-label={`Hide the ${name}`} onClick={() => setReveal(HIDDEN)}>
            Hide
          </Button>
        ) : (
          <Button
            aria-label={`Show the ${name}`}
            aria-disabled={reveal.step === "asking"}
            onClick={() => reveal.step !== "asking" && void show(onReveal)}
          >
            Show
          </Button>
        ))}
      {children}
      {reveal.step === "failed" && (
        <span className={cx("set-b")} role="alert">
          <Icon name="stop" size={14} />
          {reveal.why}
        </span>
      )}
    </div>
  );
}
