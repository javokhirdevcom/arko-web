import { Router } from 'express';
import { crewReport, dailySummary, siteReport, workerReport } from '../../services/reportService.js';
import { generateCrewReportPdf, generateWorkerReportPdf } from '../../services/pdfGenerator.js';
import { whatsapp } from '../../services/whatsapp/whatsappService.js';
import { getSettings } from '../../services/settingsService.js';
import { formatEuro } from '../../utils/helpers.js';
import { formatDateNl } from '../../utils/time.js';
import { HttpError, parseInput, unprocessable } from '../../utils/http.js';
import { idParams, rangeQuery } from '../schemas.js';

export const reportsRouter = Router();

function fileSafe(name: string): string {
  return name
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-zA-Z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
}

async function requireManagerChannel(): Promise<string> {
  const settings = await getSettings();
  if (!settings.managerPhone) throw unprocessable('Stel eerst het WhatsApp-nummer van de manager in bij Instellingen');
  if (!whatsapp.isConnected()) throw new HttpError(503, 'WhatsApp is niet verbonden. Scan de QR-code bij Instellingen.', 'WA_DISCONNECTED');
  return settings.managerPhone;
}

reportsRouter.get('/worker/:id', async (req, res) => {
  const { id } = parseInput(idParams, req.params);
  const range = parseInput(rangeQuery, req.query);
  res.json(await workerReport(id, range));
});

reportsRouter.get('/worker/:id/pdf', async (req, res) => {
  const { id } = parseInput(idParams, req.params);
  const range = parseInput(rangeQuery, req.query);
  const report = await workerReport(id, range);
  const pdf = await generateWorkerReportPdf(report);
  const fileName = `ARKO_${fileSafe(report.worker.name)}_${range.from}_${range.to}.pdf`;
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `attachment; filename="${fileName}"`);
  res.setHeader('Content-Length', pdf.length.toString());
  res.end(pdf);
});

reportsRouter.post('/worker/:id/whatsapp', async (req, res) => {
  const { id } = parseInput(idParams, req.params);
  const range = parseInput(rangeQuery, req.body ?? {});
  const managerPhone = await requireManagerChannel();
  const report = await workerReport(id, range);
  const pdf = await generateWorkerReportPdf(report);
  const fileName = `ARKO_${fileSafe(report.worker.name)}_${range.from}_${range.to}.pdf`;
  await whatsapp.sendDocument(
    managerPhone,
    pdf,
    fileName,
    `📄 ${report.worker.name}: ${report.totals.days} dagen, ${formatEuro(report.totals.grandTotal)} (${formatDateNl(range.from)} – ${formatDateNl(range.to)})`,
  );
  res.json({ sent: true, fileName });
});

reportsRouter.get('/site/:id', async (req, res) => {
  const { id } = parseInput(idParams, req.params);
  const range = parseInput(rangeQuery, req.query);
  res.json(await siteReport(id, range));
});

reportsRouter.get('/daily', async (req, res) => {
  const range = parseInput(rangeQuery, req.query);
  res.json(await dailySummary(range));
});

reportsRouter.get('/crew/pdf', async (req, res) => {
  const range = parseInput(rangeQuery, req.query);
  const pdf = await generateCrewReportPdf(await crewReport(range));
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `attachment; filename="ARKO_Ploeg_${range.from}_${range.to}.pdf"`);
  res.setHeader('Content-Length', pdf.length.toString());
  res.end(pdf);
});

/** Sends the crew report for any range now (the same PDF the Sunday cron sends). */
reportsRouter.post('/crew/whatsapp', async (req, res) => {
  const range = parseInput(rangeQuery, req.body ?? {});
  const managerPhone = await requireManagerChannel();
  const report = await crewReport(range);
  const pdf = await generateCrewReportPdf(report);
  await whatsapp.sendDocument(
    managerPhone,
    pdf,
    `ARKO_Ploeg_${range.from}_${range.to}.pdf`,
    `📊 Ploegrapport ${formatDateNl(range.from)} – ${formatDateNl(range.to)}: ${formatEuro(report.grandTotal)}`,
  );
  res.json({ sent: true });
});
