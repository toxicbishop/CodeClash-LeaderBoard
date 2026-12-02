import Papa from 'papaparse';

export function parseRosterCsv(text: string) {
  const { data, errors } = Papa.parse<string[]>(text, { delimiter: ',', skipEmptyLines: true });
  if (errors.length) throw new Error(`Invalid CSV. ${errors[0].message}`);

  const headers = (data.shift() ?? []).map((cell) => cell.trim().toLowerCase());
  const handles = headers.filter((name) => name === 'handle' || name === 'external_id');
  if (handles.length !== 1 || headers.filter((name) => name === 'full_name').length !== 1) {
    throw new Error('Include one handle column (handle or external_id) and one full_name column.');
  }
  const handleColumn = headers.indexOf(handles[0]);
  const nameColumn = headers.indexOf('full_name');
  const seen = new Set<string>();
  if (!data.length) throw new Error('Include at least one participant below the header.');
  return data.map((cells, index) => {
    const row = index + 2;
    if (cells.length !== headers.length) throw new Error(`Row ${row} has the wrong number of columns.`);
    const handle = cells[handleColumn].trim().replace(/^@/, '').toLowerCase();
    const full_name = cells[nameColumn].trim();
    if (!handle || !full_name || handle.length > 255 || full_name.length > 255) {
      throw new Error(`Row ${row} needs a handle and full name of up to 255 characters each.`);
    }
    if (seen.has(handle)) throw new Error(`Row ${row} repeats the handle "${handle}".`);
    seen.add(handle);
    return { handle, full_name };
  });
}
