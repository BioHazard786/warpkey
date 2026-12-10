/** RFC 4180 CSV: quoted cells may hold commas, newlines and doubled quotes. */
export const parseCsv = (text: string): string[][] => {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  // A quote seen inside a quoted cell: either the first of "" or the closing one.
  let pending = false;

  const endCell = () => {
    row.push(cell);
    cell = "";
  };
  const endRow = () => {
    endCell();
    if (row.length > 1 || row[0] !== "") {
      rows.push(row);
    }
    row = [];
  };

  for (const char of text.replace(/^\uFEFF/u, "")) {
    if (pending) {
      pending = false;
      if (char === '"') {
        cell += char;
        continue;
      }
      quoted = false;
    }
    if (quoted) {
      if (char === '"') {
        pending = true;
      } else {
        cell += char;
      }
    } else if (char === '"' && cell === "") {
      quoted = true;
    } else if (char === ",") {
      endCell();
    } else if (char === "\n") {
      endRow();
    } else if (char !== "\r") {
      cell += char;
    }
  }
  if (quoted && !pending) {
    throw new Error("A quoted value in this file is never closed.");
  }
  if (cell !== "" || row.length > 0) {
    endRow();
  }
  return rows;
};

const quote = (value: string) =>
  /[",\r\n]/u.test(value) ? `"${value.replaceAll('"', '""')}"` : value;

/** RFC 4180 text that parseCsv (and spreadsheets) read back cell for cell. */
export const toCsv = (rows: string[][]): string =>
  rows.map((row) => row.map(quote).join(",")).join("\r\n");
