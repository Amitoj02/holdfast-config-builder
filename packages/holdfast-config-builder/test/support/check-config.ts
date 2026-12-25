import { openDoc, readConfig } from "../../src/core/read";
import { withShared } from "./configs";
import { prove, type Failure } from "./prove";
import { roundtripFailures } from "./roundtrip";

export { fileFor, importsIn } from "./configs";

export interface Checked {
  readonly files: number;
  /** Null when the rounds can't be told apart. */
  readonly rounds: number | null;
  readonly edits: number;
  readonly failures: readonly Failure[];
}

/** All checks of one main file and the shared files that it reads. */
export function checkConfig(
  name: string,
  names: readonly string[],
  read: (name: string) => Uint8Array,
): Checked {
  const files = withShared(name, names, read);
  const doc = openDoc(files);
  const { rounds, broken } = readConfig(doc);
  const { tried, failures } = prove(doc);
  const counts = [...tried.values()].flatMap((ways) => Object.values(ways));
  return {
    files: files.files.length,
    rounds: broken ? null : rounds.length,
    edits: counts.reduce((sum, count) => sum + count, 0),
    failures: [...roundtripFailures(files, read), ...failures],
  };
}
