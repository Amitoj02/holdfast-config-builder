/** Reading, changing, checking and comparing configs, without any screen. */
export type {
  AsideLine,
  Change,
  ClassLimit,
  Config,
  Doc,
  EditResult,
  Field,
  KeptLines,
  Line,
  Place,
  PlacedLine,
  PlayerRange,
  PlayerRanges,
  Problem,
  Round,
  RoundField,
  RoundMeta,
  RoundValues,
  SecretState,
  ServerField,
  ServerValues,
  SharedChoice,
  ShipLine,
  SourceLine,
  StructureProblem,
  SwappedValue,
  Value,
  ValuesOf,
} from "./types";

export { fileOf, readConfigFile, toBytes, type ConfigFile, type ConfigFiles } from "./files";
export { matchRounds } from "./match-rounds";
export { openDoc, readConfig, valueOf } from "./read";
export { ROUND_FIELDS, SERVER_FIELDS, type FieldInfo } from "./fields";
export { fileNameFor, writeConfig, type NewConfig, type NewRound } from "./write";
export { longSample, PRESETS, sampleConfig, type Preset } from "./presets";
export { sourceLines } from "./source";

// What it says, in plain words
export {
  isUsed,
  keptLinesOf,
  labelOf,
  nameOf,
  rangesOf,
  runsWith,
  say,
  sayPlayers,
  serverKeptLinesOf,
  whyUnused,
} from "./words";
export { findProblems } from "./checks";
export { changesBetween, describeChanges } from "./changes";

// Passwords and webhooks
export {
  coverSecrets,
  hasSecrets,
  isMark,
  isPlaceholder,
  SECRET_SETTINGS,
  secretPartsOf,
  withoutMarks,
  withoutSecrets,
  type SecretSetting,
} from "./secrets";

// Edits
export { editableText, editText } from "./text-edit";
export { addSharedFile, renameDoc, replaceFiles } from "./edit/files";
export {
  addRounds,
  applyChange,
  COPYABLE_RULES,
  copyRules,
  duplicateRound,
  moveRound,
  planChange,
  planCopy,
  removeRound,
  type ChangePlan,
  type CopyableRule,
  type CopyPlan,
} from "./edit/rounds";
export {
  addRule,
  removeRule,
  setHere,
  setLimits,
  setRange,
  setRangeStart,
  setRule,
  setSecret,
  setServer,
  setShips,
  swapSides,
  whyLocked,
  type ExtraRule,
  type SimpleRoundField,
  type SimpleServerField,
} from "./edit/rules";
