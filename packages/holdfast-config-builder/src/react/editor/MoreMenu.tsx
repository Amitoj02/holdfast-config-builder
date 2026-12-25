import { useActions, useHost } from "../state/context";
import { Menu } from "../ui";

/** What a narrow editor has no room for in its bar. */
export function MoreMenu() {
  const { openConfigView, openDialog } = useActions();
  const { fileActions } = useHost();
  return (
    <Menu
      label="More"
      kind="ghost"
      items={[
        fileActions && {
          icon: "file",
          name: "New",
          onPick: () => openDialog({ type: "new" }),
        },
        fileActions && {
          icon: "open",
          name: "Open .txt",
          onPick: () => openDialog({ type: "open" }),
        },
        { icon: "search", name: "Find a setting", onPick: () => openDialog({ type: "find" }) },
        { icon: "code", name: "View config", onPick: () => openConfigView() },
      ]}
    />
  );
}
