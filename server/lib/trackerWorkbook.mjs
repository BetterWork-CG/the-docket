import ExcelJS from "exceljs";
import { goalLabel, progressLabel, statusLabel } from "../../shared/trackerText.mjs";

const SUMMARY_HEADINGS = ["Category", "Unit", "Goal type", "Goal", "Goal period", "Total in range", "Goal-period progress", "Status"];
const SUMMARY_WIDTHS = [28, 12, 14, 10, 26, 16, 24, 42];
const ENTRY_HEADINGS = ["Date", "Category", "Amount", "Unit", "Note"];
const ENTRY_WIDTHS = [14, 28, 10, 12, 60];
const PRAISE_HEADINGS = ["Date received", "Type", "From", "What was said", "Link", "Goal"];
const PRAISE_WIDTHS = [14, 22, 24, 70, 36, 32];
const GOAL_TYPE_LABELS = { none: "None", minimum: "Reach at least", limit: "Stay under" };

// Strip characters Excel's XML cannot hold so a pasted note never breaks the file.
const clean = (value) => String(value ?? "").replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F￾￿]/g, "").slice(0, 32000);

const isoToDate = (iso) => {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d));
};

const styleHeader = (sheet, widths) => {
  const header = sheet.getRow(1);
  header.font = { bold: true };
  widths.forEach((width, index) => { sheet.getColumn(index + 1).width = width; });
  sheet.views = [{ state: "frozen", ySplit: 1 }];
  sheet.autoFilter = { from: { row: 1, column: 1 }, to: { row: Math.max(1, sheet.rowCount), column: widths.length } };
};

export const buildTrackerWorkbook = async ({ from, to, summary = [], entries = [], praise = null }) => {
  const book = new ExcelJS.Workbook();
  book.created = new Date();
  const categories = new Map(summary.map((row) => [row.category.id, row]));

  const summarySheet = book.addWorksheet("Summary");
  summarySheet.addRow(SUMMARY_HEADINGS);
  for (const row of summary) {
    const inRange = entries
      .filter((entry) => entry.categoryId === row.category.id)
      .reduce((sum, entry) => sum + entry.amount, 0);
    summarySheet.addRow([
      clean(row.category.name),
      clean(row.category.unit),
      GOAL_TYPE_LABELS[row.hasGoal ? row.category.goalType : "none"],
      row.hasGoal ? row.goalAmount : null,
      row.hasGoal ? `${row.category.periodStart} to ${row.category.periodEnd}` : "",
      Math.round(inRange * 100) / 100,
      row.hasGoal ? progressLabel(row) : "",
      row.hasGoal ? statusLabel(row) : goalLabel(row),
    ]);
  }
  styleHeader(summarySheet, SUMMARY_WIDTHS);

  const entrySheet = book.addWorksheet("Entries");
  entrySheet.addRow(ENTRY_HEADINGS);
  const sorted = [...entries].sort((a, b) => a.entryDate.localeCompare(b.entryDate) || a.id - b.id);
  for (const entry of sorted) {
    const category = categories.get(entry.categoryId)?.category;
    entrySheet.addRow([isoToDate(entry.entryDate), clean(category?.name), entry.amount, clean(category?.unit), clean(entry.note)]);
  }
  entrySheet.getColumn(1).numFmt = "yyyy-mm-dd";
  styleHeader(entrySheet, ENTRY_WIDTHS);

  if (Array.isArray(praise)) {
    const praiseSheet = book.addWorksheet("Praise & feedback");
    praiseSheet.addRow(PRAISE_HEADINGS);
    const sortedPraise = [...praise].sort((a, b) => a.receivedDate.localeCompare(b.receivedDate) || a.id - b.id);
    for (const item of sortedPraise) {
      praiseSheet.addRow([isoToDate(item.receivedDate), clean(item.typeName), clean(item.fromName), clean(item.text), clean(item.link), clean(item.goalTitle)]);
    }
    praiseSheet.getColumn(1).numFmt = "yyyy-mm-dd";
    praiseSheet.getColumn(4).alignment = { wrapText: true, vertical: "top" };
    styleHeader(praiseSheet, PRAISE_WIDTHS);
  }

  book.title = `My Tracker ${from} to ${to}`;
  return Buffer.from(await book.xlsx.writeBuffer());
};
