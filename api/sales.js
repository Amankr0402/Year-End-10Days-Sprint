// Reads the sprint rows on the server so the sheet ID never reaches the browser.
// Set SHEET_ID in Vercel: Project > Settings > Environment Variables.
// Uses the CSV export, not the gviz query API: gviz leaves out rows hidden by a filter in the sheet.
const TAB_GID = '1347888101'; // "Sales/Rev (Auto)"
const COLUMNS = ['Date', 'Agent', 'Sale (Revenue)', 'Duplicate', 'Plan', 'Count', 'Organic/Renewal'];
const FIRST = Date.UTC(2026, 11, 22), LAST = Date.UTC(2026, 11, 31);

function parseCsv(text) {
  const rows = [[]];
  let cell = '', quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c !== '"') cell += c;
      else if (text[i + 1] === '"') { cell += '"'; i++; }
      else quoted = false;
    } else if (c === '"') quoted = true;
    else if (c === ',' || c === '\n') {
      rows[rows.length - 1].push(cell);
      cell = '';
      if (c === '\n') rows.push([]);
    } else if (c !== '\r') cell += c;
  }
  rows[rows.length - 1].push(cell);
  return rows;
}

const number = s => Number(String(s).replace(/[^\d.-]/g, '')) || 0;

module.exports = async (req, res) => {
  const fail = (code, error) => {
    res.statusCode = code;
    res.setHeader('Content-Type', 'application/json');
    res.setHeader('Cache-Control', 'no-store');
    res.end(JSON.stringify({ error }));
  };
  const id = (process.env.SHEET_ID || '').trim();
  if (!id) return fail(500, 'SHEET_ID is not set in Vercel');
  try {
    const url = `https://docs.google.com/spreadsheets/d/${id}/export?` +
      new URLSearchParams({ format: 'csv', gid: TAB_GID, range: 'B:I' });
    const r = await fetch(url, { signal: AbortSignal.timeout(9000) });
    if (!r.ok || !/text\/csv/.test(r.headers.get('content-type'))) throw Error('not a CSV: ' + r.status);
    const [head, ...body] = parseCsv(await r.text());
    const at = COLUMNS.map(name => head.findIndex(h => h.trim() === name));
    if (at.includes(-1)) throw Error('missing column: ' + COLUMNS[at.indexOf(-1)]);
    const rows = [];
    for (const line of body) {
      // Only the columns listed above are sent on; phone numbers are dropped here.
      const v = at.map(i => (line[i] || '').trim());
      const d = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(v[0]);
      const day = d && Date.UTC(+d[3], d[2] - 1, +d[1]);
      if (!d || day < FIRST || day > LAST) continue;
      v[0] = `Date(${d[3]},${d[2] - 1},${+d[1]})`;
      v[2] = number(v[2]);
      v[5] = number(v[5]);
      rows.push({ c: v.map(x => ({ v: x })) });
    }
    res.statusCode = 200;
    res.setHeader('Content-Type', 'application/json');
    res.setHeader('Cache-Control', 'public, max-age=0, s-maxage=30');
    res.end(JSON.stringify({ rows }));
  } catch (e) {
    console.error('Sheet read failed:', e.name, e.message);
    fail(502, 'Could not read the sheet');
  }
};
