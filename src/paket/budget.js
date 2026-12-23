// Signal accepts about 100 MB per file. 92 MB leaves room to spare.
export const PACKAGE_LIMIT = 92_000_000;
export const FIRST_PASS_LIMIT = 1_200_000;

/**
 * The size every photo above it has to shrink to, so that all fit together.
 * Small photos stay as they are and leave their share to the others.
 */
export function sizeLevel(sizes, budget) {
  const sorted = [...sizes].sort((a, b) => a - b);
  let rest = budget;
  for (let i = 0; i < sorted.length; i++) {
    const share = rest / (sorted.length - i);
    if (sorted[i] > share) return Math.floor(share);
    rest -= sorted[i];
  }
  return Infinity;
}
