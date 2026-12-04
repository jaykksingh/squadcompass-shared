/** Decimal hours (`0.86`) -> `51 min`, `1 hr`, `1 hr 30 min`. Non-finite or non-positive -> `0 min`. */
export function formatHoursWorked(hours: number): string {
  if (!Number.isFinite(hours) || hours <= 0) return '0 min';
  const total = Math.round(hours * 60);
  const hr = Math.floor(total / 60);
  const min = total % 60;
  if (hr === 0) return `${min} min`;
  if (min === 0) return `${hr} hr`;
  return `${hr} hr ${min} min`;
}
