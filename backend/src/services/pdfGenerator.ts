import fs from 'node:fs';
import PDFDocument from 'pdfkit';
import { env } from '../config/env.js';
import { formatDateNl, todayISO, weekdayNameNl } from '../utils/time.js';
import { formatEuro } from '../utils/helpers.js';
import { logger } from '../utils/logger.js';
import type { CrewReport, Totals, WorkerReport } from './reportService.js';

type Doc = InstanceType<typeof PDFDocument>;

const COLORS = { brand: '#1d4ed8', text: '#0f172a', muted: '#64748b', line: '#e2e8f0', zebra: '#f8fafc' };
const MARGIN = 40;

let customFont: Buffer | null | undefined;
function loadCustomFont(): Buffer | null {
  if (customFont !== undefined) return customFont;
  customFont = null;
  if (env.PDF_FONT_PATH) {
    try {
      customFont = fs.readFileSync(env.PDF_FONT_PATH);
    } catch (err) {
      logger.warn({ err, path: env.PDF_FONT_PATH }, 'PDF_FONT_PATH could not be read; using Helvetica');
    }
  }
  return customFont;
}

/**
 * The built-in Helvetica font uses WinAnsi encoding, which lacks a few Turkish letters.
 * Without a custom TTF (PDF_FONT_PATH) those letters are transliterated so names stay readable.
 */
function safe(text: string): string {
  if (loadCustomFont()) return text;
  return text
    .replace(/ş/g, 's')
    .replace(/Ş/g, 'S')
    .replace(/ğ/g, 'g')
    .replace(/Ğ/g, 'G')
    .replace(/ı/g, 'i')
    .replace(/İ/g, 'I')
    .replace(/[^\x20-\x7E -ÿ€]/g, '');
}

function createDoc(title: string): Doc {
  const doc = new PDFDocument({ size: 'A4', margin: MARGIN, info: { Title: title, Author: 'ARKO-WEB' }, bufferPages: true });
  const font = loadCustomFont();
  if (font) {
    doc.registerFont('Body', font);
    doc.registerFont('Bold', font);
  } else {
    doc.registerFont('Body', 'Helvetica');
    doc.registerFont('Bold', 'Helvetica-Bold');
  }
  doc.font('Body');
  return doc;
}

function toBuffer(doc: Doc): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    doc.on('data', (c: Buffer) => chunks.push(c));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);
    doc.end();
  });
}

function header(doc: Doc, title: string, subtitle: string) {
  doc.rect(0, 0, doc.page.width, 70).fill(COLORS.brand);
  doc.fillColor('#ffffff').font('Bold').fontSize(18).text('ARKO', MARGIN, 20, { lineBreak: false });
  doc.font('Body').fontSize(10).text('Schildersbedrijf', MARGIN, 44, { lineBreak: false });
  doc.fontSize(9).text(`Gegenereerd: ${formatDateNl(todayISO())}`, MARGIN, 30, {
    align: 'right',
    width: doc.page.width - MARGIN * 2,
  });
  doc.fillColor(COLORS.text).font('Bold').fontSize(16).text(safe(title), MARGIN, 90);
  doc.font('Body').fontSize(10).fillColor(COLORS.muted).text(safe(subtitle));
  doc.moveDown(0.8);
  doc.fillColor(COLORS.text);
}

interface Column {
  label: string;
  width: number;
  align?: 'left' | 'right' | 'center';
}

function table(doc: Doc, columns: Column[], rows: string[][], opts: { boldLast?: boolean } = {}) {
  const startX = MARGIN;
  const rowH = 18;
  const bottom = doc.page.height - MARGIN - 20;

  const drawHeader = () => {
    const y = doc.y;
    doc.rect(startX, y, columns.reduce((s, c) => s + c.width, 0), rowH).fill(COLORS.text);
    let x = startX;
    doc.font('Bold').fontSize(8.5).fillColor('#ffffff');
    for (const c of columns) {
      doc.text(safe(c.label), x + 4, y + 5, { width: c.width - 8, align: c.align ?? 'left', lineBreak: false });
      x += c.width;
    }
    doc.y = y + rowH;
  };

  drawHeader();
  rows.forEach((row, i) => {
    if (doc.y + rowH > bottom) {
      doc.addPage();
      doc.y = MARGIN;
      drawHeader();
    }
    const y = doc.y;
    const isLast = opts.boldLast && i === rows.length - 1;
    if (isLast) doc.rect(startX, y, columns.reduce((s, c) => s + c.width, 0), rowH).fill('#dbeafe');
    else if (i % 2 === 1) doc.rect(startX, y, columns.reduce((s, c) => s + c.width, 0), rowH).fill(COLORS.zebra);
    let x = startX;
    doc.font(isLast ? 'Bold' : 'Body').fontSize(8.5).fillColor(COLORS.text);
    columns.forEach((c, ci) => {
      doc.text(safe(row[ci] ?? ''), x + 4, y + 5, { width: c.width - 8, align: c.align ?? 'left', lineBreak: false, ellipsis: true });
      x += c.width;
    });
    doc.y = y + rowH;
  });
  doc.x = MARGIN;
  doc.moveDown(0.6);
}

function summaryBox(doc: Doc, items: Array<[string, string]>) {
  const width = doc.page.width - MARGIN * 2;
  const cellW = width / items.length;
  const y = doc.y;
  if (y + 46 > doc.page.height - MARGIN) {
    doc.addPage();
    doc.y = MARGIN;
  }
  const top = doc.y;
  doc.roundedRect(MARGIN, top, width, 42, 6).fillAndStroke('#f1f5f9', COLORS.line);
  items.forEach(([label, value], i) => {
    const x = MARGIN + i * cellW;
    doc.font('Body').fontSize(8).fillColor(COLORS.muted).text(safe(label), x + 8, top + 8, { width: cellW - 16, lineBreak: false });
    doc.font('Bold').fontSize(12).fillColor(COLORS.text).text(safe(value), x + 8, top + 21, { width: cellW - 16, lineBreak: false });
  });
  doc.x = MARGIN;
  doc.y = top + 52;
}

function fmtExtra(extra: number): string {
  return extra === 0 ? '-' : extra === 1 ? '+1.0' : '+0.5';
}

function totalsItems(t: Totals): Array<[string, string]> {
  return [
    ['Gewerkte dagen', String(t.days)],
    ['Basis', formatEuro(t.baseTotal)],
    ['Autobonus', `${formatEuro(t.carTotal)} (${t.carDays}x)`],
    ['Extra', `${formatEuro(t.extraTotal)} (${t.extraDays} d)`],
    ['Totaal', formatEuro(t.grandTotal)],
  ];
}

function workerSection(doc: Doc, report: WorkerReport) {
  const columns: Column[] = [
    { label: 'Datum', width: 78 },
    { label: 'Adres', width: 180 },
    { label: 'Dagtarief', width: 62, align: 'right' },
    { label: 'Auto', width: 52, align: 'right' },
    { label: 'Extra', width: 44, align: 'center' },
    { label: 'Dagtotaal', width: 99, align: 'right' },
  ];
  const rows = report.rows.map((r) => [
    `${weekdayNameNl(r.date).slice(0, 2)} ${formatDateNl(r.date)}`,
    `${r.address}${r.city ? `, ${r.city}` : ''}`,
    formatEuro(r.baseRate),
    r.carBonus ? `+${formatEuro(r.carBonus)}` : '-',
    fmtExtra(r.extra),
    formatEuro(r.total),
  ]);
  rows.push(['Totaal', `${report.totals.days} dagen`, formatEuro(report.totals.baseTotal), formatEuro(report.totals.carTotal), String(report.totals.extraDays), formatEuro(report.totals.grandTotal)]);
  summaryBox(doc, totalsItems(report.totals));
  if (report.rows.length === 0) {
    doc.font('Body').fontSize(10).fillColor(COLORS.muted).text('Geen gewerkte dagen in deze periode.');
    doc.fillColor(COLORS.text).moveDown();
    return;
  }
  table(doc, columns, rows, { boldLast: true });
  if (report.pendingExtras > 0) {
    doc.font('Body').fontSize(8.5).fillColor('#b45309').text(`Let op: ${report.pendingExtras} Extra-aanvraag(en) wachten nog op goedkeuring en zijn niet meegeteld.`);
    doc.fillColor(COLORS.text).moveDown(0.5);
  }
}

function addPageNumbers(doc: Doc) {
  const range = doc.bufferedPageRange();
  for (let i = range.start; i < range.start + range.count; i++) {
    doc.switchToPage(i);
    // Writing inside the bottom margin would make pdfkit start a new page; lift the margin temporarily.
    const bottomMargin = doc.page.margins.bottom;
    doc.page.margins.bottom = 0;
    doc.font('Body').fontSize(8).fillColor(COLORS.muted).text(`Pagina ${i + 1} van ${range.count}`, MARGIN, doc.page.height - MARGIN + 10, {
      width: doc.page.width - MARGIN * 2,
      align: 'center',
      lineBreak: false,
    });
    doc.page.margins.bottom = bottomMargin;
  }
}

export async function generateWorkerReportPdf(report: WorkerReport): Promise<Buffer> {
  const title = `Werkoverzicht ${report.worker.name}`;
  const doc = createDoc(title);
  header(
    doc,
    title,
    `Periode ${formatDateNl(report.range.from)} t/m ${formatDateNl(report.range.to)}  ·  Huidig dagtarief ${formatEuro(report.worker.dailyRate)}`,
  );
  workerSection(doc, report);
  addPageNumbers(doc);
  return toBuffer(doc);
}

export async function generateCrewReportPdf(report: CrewReport): Promise<Buffer> {
  const title = 'Weekrapport schilders';
  const doc = createDoc(title);
  header(doc, title, `Periode ${formatDateNl(report.range.from)} t/m ${formatDateNl(report.range.to)}`);

  const crewTotals = report.workers.reduce(
    (t, w) => ({ days: t.days + w.totals.days, cars: t.cars + w.totals.carDays }),
    { days: 0, cars: 0 },
  );
  summaryBox(doc, [
    ['Schilders', String(report.workers.length)],
    ['Mandagen', String(crewTotals.days)],
    ['Autodagen', String(crewTotals.cars)],
    ['Totale loonkosten', formatEuro(report.grandTotal)],
  ]);

  doc.font('Bold').fontSize(12).text('Overzicht per schilder');
  doc.moveDown(0.3);
  const perWorker = report.workers.map((w) => [
    w.worker.name,
    String(w.totals.days),
    formatEuro(w.totals.baseTotal),
    formatEuro(w.totals.carTotal),
    String(w.totals.extraDays),
    formatEuro(w.totals.grandTotal),
  ]);
  perWorker.push(['Totaal', String(crewTotals.days), '', '', '', formatEuro(report.grandTotal)]);
  table(
    doc,
    [
      { label: 'Schilder', width: 160 },
      { label: 'Dagen', width: 50, align: 'center' },
      { label: 'Basis', width: 80, align: 'right' },
      { label: 'Auto', width: 70, align: 'right' },
      { label: 'Extra (d)', width: 60, align: 'center' },
      { label: 'Totaal', width: 95, align: 'right' },
    ],
    perWorker,
    { boldLast: true },
  );

  doc.font('Bold').fontSize(12).text('Overzicht per dag');
  doc.moveDown(0.3);
  table(
    doc,
    [
      { label: 'Datum', width: 100 },
      { label: 'Schilders', width: 60, align: 'center' },
      { label: 'Namen', width: 200 },
      { label: 'Loonkosten', width: 155, align: 'right' },
    ],
    report.daily.map((d) => [
      `${weekdayNameNl(d.date).slice(0, 2)} ${formatDateNl(d.date)}`,
      String(d.workerCount),
      d.workers.map((w) => w.name).join(', '),
      formatEuro(d.total),
    ]),
  );

  for (const w of report.workers) {
    doc.addPage();
    doc.y = MARGIN;
    doc.font('Bold').fontSize(14).fillColor(COLORS.text).text(safe(w.worker.name));
    doc.font('Body').fontSize(9).fillColor(COLORS.muted).text(`Dagtarief ${formatEuro(w.worker.dailyRate)}`);
    doc.fillColor(COLORS.text).moveDown(0.5);
    workerSection(doc, w);
  }

  addPageNumbers(doc);
  return toBuffer(doc);
}
