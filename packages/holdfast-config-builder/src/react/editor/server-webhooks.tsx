import type { SecretSetting } from "../../core/secrets";
import { useActions, useEditor } from "../state/context";
import { Button, cx, Icon } from "../ui";
import { EMPTY_LINE, SecretRow, useSecret, type Secret } from "./server-secrets";

interface Webhook {
  readonly id: SecretSetting;
  readonly token: SecretSetting;
  readonly about: string;
}

const WARNINGS: Webhook = {
  id: "discord_webhook_warning_id",
  token: "discord_webhook_warning_token",
  about: "For the channel that shows admin messages, slaps, slays, revives and kicks.",
};
const BANS_AND_MUTES: Webhook = {
  id: "discord_webhook_banmute_id",
  token: "discord_webhook_banmute_token",
  about: "For the channel that shows kicks and mutes of voice and text chat.",
};
const SETTINGS = [WARNINGS, BANS_AND_MUTES].flatMap(({ id, token }) => [id, token]);

/** Whether the file has a line for a Discord webhook, or somebody wants to add one. */
function useHasWebhooks(): boolean {
  return useEditor(
    ({ config, openGroups }) =>
      openGroups.has("webhooks") ||
      SETTINGS.some((setting) => ["set", "unclear"].includes(config.server[setting].state)),
  );
}

/** The button for a file without webhooks. Most servers have none, so nothing else is shown. */
export function AddWebhooks() {
  const { goTo } = useActions();
  if (useHasWebhooks()) return null;
  return (
    <div className={cx("addr")}>
      <Button icon="plus" onClick={() => goTo({ target: WARNINGS.id, isQuiet: true })}>
        Add Discord webhooks
      </Button>
    </div>
  );
}

export function Webhooks() {
  if (!useHasWebhooks()) return null;
  return (
    <section>
      <h3>Discord webhooks</h3>
      <p className={cx("hint")}>
        The server can write to Discord when an admin does something. Make two webhooks in Discord,
        one for each channel, and copy their addresses. The number in an address is the ID, and
        everything after the next slash is the token.
      </p>
      <WebhookRows {...WARNINGS} />
      <WebhookRows {...BANS_AND_MUTES} />
    </section>
  );
}

function WebhookRows({ id, token, about }: Webhook) {
  const idIn = useSecret(id);
  const tokenIn = useSecret(token);
  // Null when nobody can tell.
  const [hasId, hasToken] = [idIn, tokenIn].map((secret) =>
    secret.state === "set" ? secret.value === "typed" || secret.value === "held" : null,
  );
  const missing = hasId && hasToken === false ? "token" : hasToken && hasId === false ? "ID" : null;
  return (
    <>
      <SecretRow
        setting={id}
        secret={idIn}
        note={(state) => sayLine(state, about)}
        placeholder="Paste the ID"
      />
      <SecretRow
        setting={token}
        secret={tokenIn}
        note={(state) =>
          sayLine(state, "Belongs to the ID above. When you change one, change the other too.")
        }
        placeholder="Paste the token"
        more={
          missing && (
            <div className={cx("tip")}>
              <Icon name="warn" size={16} />
              <p>
                <b>The {missing} of this webhook is missing.</b> The ID and the token belong
                together, and no message can arrive with only one of them.
              </p>
            </div>
          )
        }
      />
    </>
  );
}

/** What the line in the file means, behind what the setting is for. */
function sayLine(state: Secret, about: string): string {
  switch (state) {
    case "placeholder":
      return `${about} The file has a placeholder here, so no message can arrive.`;
    case "off":
      return `${about} Its line is switched off until you type one here.`;
    case "empty":
      return `${about} ${EMPTY_LINE}`;
    default:
      return about;
  }
}
