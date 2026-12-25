/** A script that changes a config without any screen. It is compiled, and Node.js runs it. */
import {
  changesBetween,
  findProblems,
  openDoc,
  readConfig,
  readConfigFile,
  setRule,
  toBytes,
  type Change,
  type Problem,
} from "holdfast-config-builder/core";

const BEFORE = `server_name Friday Lineup
import shared/rules.txt
!map_rotation start
map_name SpanishFarm
game_mode ArmyBattlefield
round_time_minutes 20
faction_attacking French
faction_defending British
!map_rotation end
`;
const AFTER = BEFORE.replace("round_time_minutes 20", "round_time_minutes 35");

const file = readConfigFile("friday.txt", new TextEncoder().encode(BEFORE));
const opened = openDoc({ entry: file.name, files: [file] });
const edit = setRule(opened, opened.rounds[0]!.id, "round_time_minutes", 35);
if (edit.kind !== "done") throw new Error(`The round was not changed: ${edit.kind}`);

const written = new TextDecoder().decode(toBytes(edit.doc.files.files[0]!));
if (written !== AFTER) throw new Error(`Something else was written:\n${written}`);
const changes: readonly Change[] = changesBetween(opened, edit.doc);
if (changes.length !== 1) throw new Error(`There are ${changes.length} changes instead of one.`);
const problems: readonly Problem[] = findProblems(readConfig(edit.doc));
if (!problems.some(({ level, file }) => level === "block" && file === "shared/rules.txt")) {
  throw new Error("Nobody noticed that a shared file is missing.");
}
console.log(`The core works in Node.js: ${changes[0]!.title}, ${changes[0]!.text}`);
