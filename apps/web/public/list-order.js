// The newest rows are chosen before any slicing/pagination. A timestamp is
// authoritative when available; generated numeric IDs settle ties (or order
// rows without creation dates). Keep full bigint precision in browser lists.
export function newestCreatedRows(rows, stamp = row => row.created_at, id = row => row.id) {
  const time = value => {
    if (typeof value === 'number') return Number.isFinite(value) ? value : null;
    if (typeof value !== 'string' || !value.trim()) return null;
    const trimmed = value.trim().replace(' ', 'T');
    const normalized = /^\d{4}-\d{2}-\d{2}$/.test(trimmed) ? trimmed + 'T00:00:00+07:00'
      : /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?$/.test(trimmed) ? trimmed + '+07:00' : trimmed;
    const ms = Date.parse(normalized);
    return Number.isFinite(ms) ? ms : null;
  };
  const serial = value => /^\d+$/.test(String(value ?? '')) ? BigInt(value) : null;
  return rows.map(row => ({row, time:time(stamp(row)), id:serial(id(row))})).sort((a, b) => {
    if (a.time !== b.time) return a.time === null ? 1 : b.time === null ? -1 : b.time - a.time;
    if (a.id !== null && b.id !== null) return a.id < b.id ? 1 : a.id > b.id ? -1 : 0;
    return a.id === null ? b.id === null ? 0 : 1 : -1;
  }).map(entry => entry.row);
}

export const newestRecordRows = rows => newestCreatedRows(
  rows, row => row.created_at || row.intake_submitted_at, row => row.medical_record_id,
);
