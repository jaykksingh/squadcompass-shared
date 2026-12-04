const segments = (raw: string): number[] =>
  (raw.split(/[-+]/, 1)[0] ?? '').split('.').map((s) => {
    const n = Number.parseInt(s, 10);
    return Number.isFinite(n) ? n : 0;
  });

/**
 * Compare two versions: -1, 0 or 1. Missing segments count as 0 (`1.2` = `1.2.0`),
 * pre-release and build suffixes are ignored, and a missing input compares equal.
 */
export function compareSemver(a: string | null | undefined, b: string | null | undefined): number {
  if (!a || !b) return 0;
  const av = segments(a);
  const bv = segments(b);
  for (let i = 0; i < Math.max(av.length, bv.length); i += 1) {
    const lhs = av[i] ?? 0;
    const rhs = bv[i] ?? 0;
    if (lhs !== rhs) return lhs > rhs ? 1 : -1;
  }
  return 0;
}

/** True when `current` is older than `target`. */
export function isVersionBelow(current: string | null | undefined, target: string | null | undefined): boolean {
  return compareSemver(current, target) < 0;
}
