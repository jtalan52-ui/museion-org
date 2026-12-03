// Convert browser-only collection records without modifying the source data.
export const STATUSES = ['On display', 'In storage', 'On loan', 'Conservation', 'Needs inspection'];
export function planImport(raw, existingIds) {
  let data;
  try { data = JSON.parse(raw); } catch { throw new Error('The browser data is not valid JSON. Nothing was changed.'); }
  if (!data || !Array.isArray(data.objects)) throw new Error('No collection objects were found in the browser data.');
  const seen = new Set(existingIds), candidates = [], skipped = [];
  data.objects.forEach((o, index) => {
    if (!o || typeof o.id !== 'string' || !o.id.trim() || typeof o.name !== 'string' || !o.name.trim() || !STATUSES.includes(o.status)) {
      skipped.push(`Record ${index + 1}: missing ID, name or supported status`); return;
    }
    const id = o.id.trim();
    if (seen.has(id)) { skipped.push(`${id}: ID already exists or is repeated`); return; }
    seen.add(id);
    candidates.push({ id, name: o.name.trim(), detail: typeof o.detail === 'string' ? o.detail : null,
      collection: typeof o.collection === 'string' ? o.collection : null,
      location: typeof o.location === 'string' ? o.location : null, status: o.status,
      month: typeof o.m === 'string' ? o.m : null, history: Array.isArray(o.hist) ? o.hist : [] });
  });
  return { candidates, skipped };
}
