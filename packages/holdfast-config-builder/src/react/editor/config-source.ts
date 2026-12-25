import { useMemo, useState } from "react";

import { sourceLines } from "../../core/source";
import type { Doc, SourceLine } from "../../core/types";

/** More changed lines than this are another config, and not an edit that somebody wants to see. */
const MOST_CHANGES = 60;

/** The lines of a file, with those lit that the last edit changed. */
export function useSource(doc: Doc, file: string): readonly SourceLine[] {
  const [shown, setShown] = useState<{ doc: Doc; file: string; before?: Doc }>({ doc, file });
  if (shown.doc !== doc || shown.file !== file) {
    setShown({ doc, file, ...(shown.file === file && { before: shown.doc }) });
  }
  return useMemo(() => {
    const lines = sourceLines(shown.doc, shown.file, shown.before);
    // The builder's own comments follow an edit, which is nothing to look at.
    const isLit = (line: SourceLine) => line.isChanged && line.kind !== "comment";
    const count = lines.filter(isLit).length;
    return lines.map((line) =>
      line.isChanged ? { ...line, isChanged: isLit(line) && count < MOST_CHANGES } : line,
    );
  }, [shown]);
}
