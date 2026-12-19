/** A small CSV reader (RFC 4180): quotes, doubled quotes, line breaks inside quotes, CRLF, a byte order mark. */
export type CsvResult = { rows: string[][] } | { error: 'unterminated_quote'; line: number };

export function parseCsv(input: string): CsvResult {
  const text = input.startsWith('\uFEFF') ? input.slice(1) : input;
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let quoted = false;
  let line = 1;
  let quoteLine = 1;
  let started = false; // something is in the current row
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"') {
        if (text[i + 1] === '"') { field += '"'; i++; }
        else quoted = false;
      } else {
        if (ch === '\n') line++;
        field += ch;
      }
      continue;
    }
    if (ch === '"' && field === '') { quoted = true; quoteLine = line; started = true; }
    else if (ch === ',') { row.push(field); field = ''; started = true; }
    else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i++;
      line++;
      if (started || field !== '' || row.length > 0) { row.push(field); rows.push(row); }
      row = []; field = ''; started = false;
    } else { field += ch; started = true; }
  }
  if (quoted) return { error: 'unterminated_quote', line: quoteLine };
  if (started || field !== '' || row.length > 0) { row.push(field); rows.push(row); }
  return { rows };
}
