/**
 * Class names of the editor: `cx("row", isOn && "on")` is `hcb-row hcb-on`. The prefix keeps them
 * apart from the classes of the page around it. Names that have it already stay as they are.
 */
export function cx(...names: readonly (string | false | null | undefined)[]): string {
  return names
    .flatMap((name) => (name ? name.split(" ") : []))
    .map((name) => (name.startsWith("hcb-") ? name : `hcb-${name}`))
    .join(" ");
}
