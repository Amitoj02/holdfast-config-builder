import { serverKeptLinesOf } from "../../core/words";
import { useEditor } from "../state/context";
import { RuleGroup } from "./round-group";
import { KeptList, sumUp } from "./round-kept";

/** The lines for the whole server that have no control, as the last part of the settings. */
export function ServerKept() {
  const config = useEditor((state) => state.config);
  const kept = serverKeptLinesOf(config);
  if (kept.length === 0) return null;
  return (
    <section>
      <RuleGroup id="server-kept" field="kept" title="Kept from your file" summary={sumUp(kept)}>
        <KeptList kept={kept} />
      </RuleGroup>
    </section>
  );
}
