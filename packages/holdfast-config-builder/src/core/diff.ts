/**
 * For each line of `after`, the place of the same line in `before`, or null for a line that is new.
 * As many lines as possible are found again, in the order in which they stand.
 */
export function matchLines(
  before: readonly string[],
  after: readonly string[],
): readonly (number | null)[] {
  const found: (number | null)[] = after.map(() => null);
  const shorter = Math.min(before.length, after.length);
  let start = 0;
  while (start < shorter && before[start] === after[start]) {
    found[start] = start;
    start++;
  }
  let oldEnd = before.length;
  let newEnd = after.length;
  while (oldEnd > start && newEnd > start && before[oldEnd - 1] === after[newEnd - 1]) {
    oldEnd--;
    newEnd--;
    found[newEnd] = oldEnd;
  }

  // Compares a line of `before` with all lines of `after` at once: every line of `after` is one bit
  // of a big number. That takes milliseconds, also for long files that have nothing in common.
  const places = new Map<string, bigint>();
  for (let at = start; at < newEnd; at++) {
    const line = after[at]!;
    places.set(line, (places.get(line) ?? 0n) | (1n << BigInt(at - start)));
  }
  const all = (1n << BigInt(newEnd - start)) - 1n;
  // After each line of `before`, the bits that are 0 are the lines of `after` that make the longest
  // match so far one longer.
  const rows = [all];
  for (let at = start; at < oldEnd; at++) {
    const row = rows.at(-1)!;
    const same = row & (places.get(before[at]!) ?? 0n);
    rows.push(((row + same) | (row - same)) & all);
  }
  const makesLonger = (row: number, at: number) => ((rows[row]! >> BigInt(at)) & 1n) === 0n;

  let row = oldEnd - start;
  let at = newEnd - start - 1;
  while (row > 0 && at >= 0) {
    if (!makesLonger(row, at)) at--;
    else if (makesLonger(row - 1, at)) row--;
    else {
      row--;
      found[start + at] = start + row;
      at--;
    }
  }
  return found;
}
