const { csvCell } = require("../utils/normalizeUtils");

function toCsv(columns, rows) {
  const headerLine = columns.map((c) => csvCell(c.label)).join(",");
  const dataLines = rows.map((row) =>
    columns.map((c) => csvCell(typeof c.value === "function" ? c.value(row) : row[c.value])).join(",")
  );
  return [headerLine, ...dataLines].join("\r\n");
}

function sendCsvDownload(res, filename, columns, rows) {
  const csv = toCsv(columns, rows);
  res.setHeader("Content-Type", "text/csv; charset=utf-8");
  res.setHeader("Content-Disposition", `attachment; filename="${filename}"`);
  res.status(200).send(`\uFEFF${csv}`);
}

module.exports = { toCsv, sendCsvDownload };
