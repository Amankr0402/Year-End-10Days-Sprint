// Reads the sprint rows on the server so the sheet ID never reaches the browser.
// Set SHEET_ID in Vercel: Project > Settings > Environment Variables.
const TAB = 'Sales/Rev (Auto)';
// Phone numbers (column C) are deliberately not requested.
const QUERY = "select B,D,E,F,G,H,I where B >= date '2026-12-22' and B <= date '2026-12-31'";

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
    const url = `https://docs.google.com/spreadsheets/d/${id}/gviz/tq?` +
      new URLSearchParams({ sheet: TAB, headers: 1, tq: QUERY, tqx: 'out:json' });
    const r = await fetch(url, { signal: AbortSignal.timeout(8000) });
    const text = await r.text();
    const data = JSON.parse(text.slice(text.indexOf('{'), text.lastIndexOf('}') + 1));
    if (data.status === 'error') throw Error('query failed');
    const rows = data.table.rows.map(x => ({ c: x.c.map(c => c && { v: c.v }) }));
    res.statusCode = 200;
    res.setHeader('Content-Type', 'application/json');
    res.setHeader('Cache-Control', 'public, max-age=0, s-maxage=30');
    res.end(JSON.stringify({ rows }));
  } catch (e) {
    console.error('Sheet read failed:', e.name);
    fail(502, 'Could not read the sheet');
  }
};
