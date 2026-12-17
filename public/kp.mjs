export function kpValue(row) {
  const raw = row.Kp ?? row.kp_index;
  if (typeof raw !== 'number' && (typeof raw !== 'string' || !raw.trim())) return null;
  const value = Number(raw);
  return Number.isFinite(value) && value >= 0 && value <= 9 ? value : null;
}
