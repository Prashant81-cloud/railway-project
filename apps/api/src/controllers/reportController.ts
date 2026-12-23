import crypto from "crypto";
import type { Request, Response } from "express";
import PDFDocument from "pdfkit";
import { getDatabaseStatus } from "../config/db";
import { ComplianceResult } from "../models/ComplianceResult";
import { OperationalEvent } from "../models/OperationalEvent";
import { ReconstructionRun } from "../models/ReconstructionRun";
import { Recording } from "../models/Recording";
import { ReviewQueueItem } from "../models/ReviewQueueItem";
import { ScenarioClassification } from "../models/ScenarioClassification";
import { Transaction } from "../models/Transaction";
import { recordAudit } from "../services/auditService";

function ensureDb(res: Response): boolean {
  if (!getDatabaseStatus().connected) {
    res.status(503).json({ success: false, message: "Database is unavailable." });
    return false;
  }
  return true;
}

function csvCell(value: unknown): string {
  const str = String(value ?? "");
  const safe = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
  return `"${safe.replace(/"/g, '""')}"`;
}

async function buildEnrichedRows(query: {
  fromDate?: string;
  toDate?: string;
  gateNumber?: string;
  status?: string;
  scenarioId?: string;
}) {
  const latestRuns = await ReconstructionRun.aggregate<{
    _id: unknown;
    attemptNumber: number;
  }>([
    { $match: { status: "COMPLETED" } },
    { $sort: { attemptNumber: -1 } },
    { $group: { _id: "$recordingId", attemptNumber: { $first: "$attemptNumber" } } },
  ]);

  if (latestRuns.length === 0) return [];

  const txDocs = await Transaction.find({
    $or: latestRuns.map((r) => ({
      recordingId: r._id,
      reconstructionAttempt: r.attemptNumber,
    })),
  })
    .sort({ createdAt: -1 })
    .populate("recordingId");

  const rows = [];
  for (const tx of txDocs) {
    const rec = tx.recordingId as unknown as {
      _id: string;
      title: string;
      recordingDate: Date;
      stationName?: string | null;
      stationCode?: string | null;
      gateNumber?: string | null;
    } | null;

    if (!rec) continue;
    const recDate = new Date(rec.recordingDate);
    if (query.fromDate && !Number.isNaN(Date.parse(query.fromDate)) && recDate < new Date(query.fromDate)) {
      continue;
    }
    if (query.toDate && !Number.isNaN(Date.parse(query.toDate))) {
      const end = new Date(query.toDate);
      end.setUTCHours(23, 59, 59, 999);
      if (recDate > end) continue;
    }

    const gate = tx.gateNumber ?? rec.gateNumber ?? "UNKNOWN";
    if (query.gateNumber && !gate.toLowerCase().includes(query.gateNumber.toLowerCase())) {
      continue;
    }

    const [cls, comp, review, events] = await Promise.all([
      ScenarioClassification.findOne({ transactionId: tx._id }).sort({ attemptNumber: -1 }),
      ComplianceResult.findOne({ transactionId: tx._id }).sort({ attemptNumber: -1 }),
      ReviewQueueItem.findOne({ transactionId: tx._id }),
      OperationalEvent.find({ _id: { $in: tx.eventIds } }).sort({ "timestamp.start": 1 }),
    ]);

    if (query.status && comp?.overallStatus !== query.status) continue;
    if (query.scenarioId && cls?.scenarioId !== query.scenarioId) continue;

    const masterPns = events.map((e) => e.entities.masterPN).filter(Boolean) as string[];
    const gatePns = events.map((e) => e.entities.gatePN).filter(Boolean) as string[];
    const instEv =
      events.find((e) => e.eventType === "PN_COMMUNICATED" && e.entities.masterPN) ??
      events.find((e) => e.eventType === "GATE_CLOSURE_INSTRUCTION");
    const confEv =
      events.find((e) => e.eventType === "PN_COMMUNICATED" && e.entities.gatePN) ??
      events.find((e) => e.eventType === "GATE_CLOSED_CONFIRMATION");
    const observedInterval =
      instEv && confEv ? Number((confEv.timestamp.start - instEv.timestamp.start).toFixed(1)) : null;

    const failedChecks = comp?.individualRuleResults.filter((r) => r.status === "FAIL") ?? [];
    const hasTimingDev = failedChecks.some((r) => r.expectedCondition.toLowerCase().includes("elapsed time"));
    const hasPnDev = failedChecks.some((r) => r.expectedCondition.toLowerCase().includes("pn"));
    const hasSeqDev = failedChecks.some((r) => r.expectedCondition.toLowerCase().includes("order:"));

    const timingCheck = comp?.individualRuleResults.find((r) =>
      r.expectedCondition.toLowerCase().includes("elapsed time")
    );
    const commTypes = [...new Set(events.map((e) => e.eventType))].join(", ") || "—";
    const transcriptExcerpt = events
      .slice(0, 3)
      .map((e) => `[${e.timestamp.start.toFixed(1)}s] ${e.speakerRole}: ${e.evidenceText}`)
      .join(" | ");
    const evidenceStatus =
      comp?.missingEvidence && comp.missingEvidence.length > 0
        ? "MISSING_EVIDENCE"
        : comp?.contradictoryEvidence && comp.contradictoryEvidence.length > 0
          ? "CONTRADICTORY"
          : events.some((e) => e.extractionStatus !== "EXTRACTED")
            ? "UNCERTAIN"
            : events.length > 0
              ? "AVAILABLE"
              : "NONE";

    rows.push({
      reportDate: recDate.toISOString().slice(0, 10),
      recordingId: String(rec._id),
      recordingTitle: rec.title,
      transactionObjectId: String(tx._id),
      transactionId: tx.transactionId,
      station: rec.stationName || rec.stationCode || "—",
      gateNumber: gate,
      trainNumber: tx.primaryTrainNumber || "—",
      direction: tx.direction || "—",
      scenarioId: cls?.scenarioId || "UNCLASSIFIED",
      scenarioName: cls?.scenarioName || "Unclassified",
      communicationType: commTypes,
      classificationStatus: cls?.classificationStatus || "UNCLASSIFIED",
      complianceStatus: comp?.overallStatus || "NOT_EVALUATED",
      transactionAssociationStatus: tx.transactionStatus,
      ruleSetVersion: comp?.ruleSetVersion || "none",
      ruleInvolved: comp?.applicableRuleIds?.join(", ") || "—",
      masterPN: masterPns.join(", ") || "—",
      gatePN: gatePns.join(", ") || "—",
      instructionTime: instEv ? instEv.timestamp.start : null,
      confirmationTime: confEv ? confEv.timestamp.start : null,
      observedIntervalSeconds: observedInterval,
      expectedInterval: timingCheck ? "110–130 s (Provisional)" : "—",
      evidenceStatus,
      transcriptExcerpt: transcriptExcerpt || "—",
      reviewStatus: review?.reviewStatus || "NOT_QUEUED",
      hasTimingDev,
      hasPnDev,
      hasSeqDev,
    });
  }
  return rows;
}

export async function getDailySummary(req: Request, res: Response): Promise<void> {
  if (!ensureDb(res)) return;

  const rows = await buildEnrichedRows({
    fromDate: typeof req.query.fromDate === "string" ? req.query.fromDate : undefined,
    toDate: typeof req.query.toDate === "string" ? req.query.toDate : undefined,
  });

  const byDate = new Map<
    string,
    {
      date: string;
      gates: Set<string>;
      recordings: Set<string>;
      transactions: number;
      compliant: number;
      potentialDeviations: number;
      timingDeviations: number;
      pnDeviations: number;
      sequenceDeviations: number;
      manualReviews: number;
    }
  >();

  for (const r of rows) {
    if (!byDate.has(r.reportDate)) {
      byDate.set(r.reportDate, {
        date: r.reportDate,
        gates: new Set(),
        recordings: new Set(),
        transactions: 0,
        compliant: 0,
        potentialDeviations: 0,
        timingDeviations: 0,
        pnDeviations: 0,
        sequenceDeviations: 0,
        manualReviews: 0,
      });
    }
    const bucket = byDate.get(r.reportDate)!;
    bucket.gates.add(r.gateNumber);
    bucket.recordings.add(r.recordingId);
    bucket.transactions += 1;
    if (r.complianceStatus === "COMPLIANT") bucket.compliant += 1;
    if (r.complianceStatus === "POTENTIAL_DEVIATION") bucket.potentialDeviations += 1;
    if (r.hasTimingDev) bucket.timingDeviations += 1;
    if (r.hasPnDev) bucket.pnDeviations += 1;
    if (r.hasSeqDev) bucket.sequenceDeviations += 1;
    if (
      r.complianceStatus === "REVIEW_REQUIRED" ||
      ["PENDING", "ASSIGNED", "IN_REVIEW", "NEEDS_MORE_INFORMATION"].includes(r.reviewStatus)
    ) {
      bucket.manualReviews += 1;
    }
  }

  const data = [...byDate.values()]
    .sort((a, b) => b.date.localeCompare(a.date))
    .map((b) => ({
      date: b.date,
      gatesMonitored: b.gates.size,
      conversationsAnalysed: b.recordings.size,
      totalTransactions: b.transactions,
      compliant: b.compliant,
      protocolDeviations: b.potentialDeviations,
      timingDeviations: b.timingDeviations,
      pnDeviations: b.pnDeviations,
      sequenceDeviations: b.sequenceDeviations,
      manualReviews: b.manualReviews,
    }));

  res.status(200).json({ success: true, data });
}

export async function getGateWiseReport(req: Request, res: Response): Promise<void> {
  if (!ensureDb(res)) return;

  const rows = await buildEnrichedRows({
    fromDate: typeof req.query.fromDate === "string" ? req.query.fromDate : undefined,
    toDate: typeof req.query.toDate === "string" ? req.query.toDate : undefined,
  });

  const byGate = new Map<
    string,
    {
      gateNumber: string;
      station: string;
      totalTransactions: number;
      compliant: number;
      potentialDeviations: number;
      reviewRequired: number;
      notEvaluated: number;
    }
  >();

  for (const r of rows) {
    const key = `${r.station}::${r.gateNumber}`;
    if (!byGate.has(key)) {
      byGate.set(key, {
        gateNumber: r.gateNumber,
        station: r.station,
        totalTransactions: 0,
        compliant: 0,
        potentialDeviations: 0,
        reviewRequired: 0,
        notEvaluated: 0,
      });
    }
    const b = byGate.get(key)!;
    b.totalTransactions += 1;
    if (r.complianceStatus === "COMPLIANT") b.compliant += 1;
    else if (r.complianceStatus === "POTENTIAL_DEVIATION") b.potentialDeviations += 1;
    else if (r.complianceStatus === "REVIEW_REQUIRED" || r.complianceStatus === "INSUFFICIENT_EVIDENCE")
      b.reviewRequired += 1;
    else b.notEvaluated += 1;
  }

  res.status(200).json({ success: true, data: [...byGate.values()] });
}

export async function getExceptionDetailsReport(req: Request, res: Response): Promise<void> {
  if (!ensureDb(res)) return;

  const rows = await buildEnrichedRows({
    fromDate: typeof req.query.fromDate === "string" ? req.query.fromDate : undefined,
    toDate: typeof req.query.toDate === "string" ? req.query.toDate : undefined,
    gateNumber: typeof req.query.gateNumber === "string" ? req.query.gateNumber : undefined,
    status: typeof req.query.status === "string" ? req.query.status : undefined,
    scenarioId: typeof req.query.scenarioId === "string" ? req.query.scenarioId : undefined,
  });

  res.status(200).json({ success: true, data: rows });
}

export async function exportCsvReport(req: Request, res: Response): Promise<void> {
  if (!ensureDb(res)) return;

  const rows = await buildEnrichedRows({
    fromDate: typeof req.query.fromDate === "string" ? req.query.fromDate : undefined,
    toDate: typeof req.query.toDate === "string" ? req.query.toDate : undefined,
    gateNumber: typeof req.query.gateNumber === "string" ? req.query.gateNumber : undefined,
    status: typeof req.query.status === "string" ? req.query.status : undefined,
    scenarioId: typeof req.query.scenarioId === "string" ? req.query.scenarioId : undefined,
  });

  const headers = [
    "Date",
    "Recording ID",
    "Transaction ID",
    "Station",
    "LC Gate",
    "Train Number",
    "Direction",
    "Scenario",
    "Classification Status",
    "Compliance Status",
    "Rule Set Version",
    "Master PN",
    "Gate PN",
    "Instruction Time (s)",
    "Confirmation Time (s)",
    "Observed Interval (s)",
    "Review Status",
  ];

  const lines = [
    headers.map(csvCell).join(","),
    ...rows.map((r) =>
      [
        r.reportDate,
        r.recordingId,
        r.transactionId,
        r.station,
        r.gateNumber,
        r.trainNumber,
        r.direction,
        r.scenarioName,
        r.classificationStatus,
        r.complianceStatus,
        r.ruleSetVersion,
        r.masterPN,
        r.gatePN,
        r.instructionTime ?? "",
        r.confirmationTime ?? "",
        r.observedIntervalSeconds ?? "",
        r.reviewStatus,
      ]
        .map(csvCell)
        .join(",")
    ),
  ];

  await recordAudit({
    req,
    action: "REPORT_EXPORT_CSV",
    entityType: "Report",
    updatedValue: { rowCount: rows.length },
  });

  res.setHeader("Content-Type", "text/csv; charset=utf-8");
  res.setHeader("Content-Disposition", 'attachment; filename="compliance-report.csv"');
  res.status(200).send(lines.join("\n"));
}

export async function getTransactionReportJson(req: Request, res: Response): Promise<void> {
  if (!ensureDb(res)) return;

  const tx = await Transaction.findById(req.params.transactionId);
  if (!tx) {
    res.status(404).json({ success: false, message: "Transaction not found." });
    return;
  }

  const [recording, events, classification, compliance, review] = await Promise.all([
    Recording.findById(tx.recordingId),
    OperationalEvent.find({ _id: { $in: tx.eventIds } }).sort({ "timestamp.start": 1 }),
    ScenarioClassification.findOne({ transactionId: tx._id }).sort({ attemptNumber: -1 }),
    ComplianceResult.findOne({ transactionId: tx._id }).sort({ attemptNumber: -1 }),
    ReviewQueueItem.findOne({ transactionId: tx._id }),
  ]);

  res.status(200).json({
    success: true,
    data: {
      reportId: `RPT-${crypto.randomUUID().slice(0, 8).toUpperCase()}`,
      generatedAt: new Date().toISOString(),
      recording,
      transaction: tx,
      events,
      classification,
      compliance,
      review,
      limitations: [
        "Decision-support report only. Does not replace railway authorities or official procedures.",
        "Voice logger audio establishes communicated statements, not physical gate position, official train cancellation, or external PN validity.",
      ],
    },
  });
}

export async function exportTransactionPdf(req: Request, res: Response): Promise<void> {
  if (!ensureDb(res)) return;

  const tx = await Transaction.findById(req.params.transactionId);
  if (!tx) {
    res.status(404).json({ success: false, message: "Transaction not found." });
    return;
  }

  const [recording, events, classification, compliance, review] = await Promise.all([
    Recording.findById(tx.recordingId),
    OperationalEvent.find({ _id: { $in: tx.eventIds } }).sort({ "timestamp.start": 1 }),
    ScenarioClassification.findOne({ transactionId: tx._id }).sort({ attemptNumber: -1 }),
    ComplianceResult.findOne({ transactionId: tx._id }).sort({ attemptNumber: -1 }),
    ReviewQueueItem.findOne({ transactionId: tx._id }),
  ]);

  const reportId = `RPT-${crypto.randomUUID().slice(0, 8).toUpperCase()}`;

  await recordAudit({
    req,
    action: "REPORT_EXPORT_PDF",
    entityType: "Transaction",
    entityId: String(tx._id),
    updatedValue: { reportId },
  });

  res.setHeader("Content-Type", "application/pdf");
  res.setHeader(
    "Content-Disposition",
    `attachment; filename="compliance-${tx.transactionId}.pdf"`
  );

  const doc = new PDFDocument({ margin: 50, size: "A4" });
  doc.pipe(res);

  doc.fontSize(16).text("Railway Compliance Monitor — Transaction Report", { align: "center" });
  doc.moveDown(0.3);
  doc
    .fontSize(9)
    .fillColor("#475569")
    .text(`Report ID: ${reportId}  |  Generated: ${new Date().toISOString()}`, { align: "center" });
  doc.moveDown(1);

  doc.fillColor("#0f172a").fontSize(12).text("1. Operational Header");
  doc.fontSize(10).moveDown(0.3);
  doc.text(`Recording: ${recording?.title ?? "—"} (${recording?._id ?? "—"})`);
  doc.text(`Transaction ID: ${tx.transactionId}`);
  doc.text(`Station: ${recording?.stationName || recording?.stationCode || "—"}  |  LC Gate: ${tx.gateNumber ?? recording?.gateNumber ?? "—"}`);
  doc.text(`Train Number: ${tx.primaryTrainNumber ?? "—"}  |  Direction: ${tx.direction ?? "—"}`);
  doc.text(`Recording Date: ${recording ? new Date(recording.recordingDate).toISOString().slice(0, 10) : "—"}`);
  doc.moveDown(0.8);

  doc.fontSize(12).text("2. Scenario Classification");
  doc.fontSize(10).moveDown(0.3);
  doc.text(`Scenario: ${classification?.scenarioName ?? "Unclassified"} (${classification?.scenarioId ?? "—"})`);
  doc.text(`Status: ${classification?.classificationStatus ?? "UNCLASSIFIED"}  |  Version: ${classification?.scenarioDefinitionVersion ?? "—"}`);
  if (classification?.reasoningSummary) doc.text(`Summary: ${classification.reasoningSummary}`);
  doc.moveDown(0.8);

  doc.fontSize(12).text("3. Communication Evidence (Verbatim)");
  doc.fontSize(9).moveDown(0.3);
  if (events.length === 0) {
    doc.text("No events linked.");
  } else {
    for (const ev of events) {
      doc.text(
        `[${ev.timestamp.start.toFixed(1)}s] ${ev.speakerRole} · ${ev.eventType}: "${ev.evidenceText}"`
      );
    }
  }
  doc.moveDown(0.8);

  doc.fontSize(12).text("4. Compliance Evaluation");
  doc.fontSize(10).moveDown(0.3);
  doc.text(`Overall Status: ${compliance?.overallStatus ?? "NOT_EVALUATED"}`);
  doc.text(`Rule Set: ${compliance?.ruleSetVersion ?? "none"}`);
  if (compliance?.evaluationSummary) doc.text(`Summary: ${compliance.evaluationSummary}`);
  if (compliance?.individualRuleResults?.length) {
    doc.moveDown(0.3).fontSize(9);
    for (const chk of compliance.individualRuleResults) {
      doc.text(
        `• [${chk.status}] ${chk.ruleId} v${chk.ruleVersion} (${chk.verificationStatus}) — ${chk.expectedCondition} | Observed: ${chk.actualObservedCondition}`
      );
    }
  }
  doc.moveDown(0.8);

  doc.fontSize(12).text("5. Human Review");
  doc.fontSize(10).moveDown(0.3);
  doc.text(`Review Status: ${review?.reviewStatus ?? "NOT_QUEUED"}`);
  if (review?.assignedReviewerEmail) doc.text(`Assigned Reviewer: ${review.assignedReviewerEmail}`);
  if (review?.latestComment) doc.text(`Latest Comment: ${review.latestComment}`);
  doc.moveDown(0.8);

  doc.fontSize(11).fillColor("#7c2d12").text("Limitations & Disclaimer");
  doc.fontSize(8.5).fillColor("#475569").moveDown(0.2);
  doc.text(
    "This report is strictly a decision-support output. Voice logger analysis establishes what was communicated, not physical gate position, official train cancellation, or external Private Number validity. Provisional rules never issue definitive compliance verdicts."
  );

  doc.end();
}

export async function exportSummaryPdf(req: Request, res: Response): Promise<void> {
  if (!ensureDb(res)) return;

  const rows = await buildEnrichedRows({
    fromDate: typeof req.query.fromDate === "string" ? req.query.fromDate : undefined,
    toDate: typeof req.query.toDate === "string" ? req.query.toDate : undefined,
    gateNumber: typeof req.query.gateNumber === "string" ? req.query.gateNumber : undefined,
    status: typeof req.query.status === "string" ? req.query.status : undefined,
  });

  await recordAudit({
    req,
    action: "REPORT_EXPORT_SUMMARY_PDF",
    entityType: "Report",
    updatedValue: { rowCount: rows.length },
  });

  res.setHeader("Content-Type", "application/pdf");
  res.setHeader("Content-Disposition", 'attachment; filename="compliance-summary.pdf"');

  const doc = new PDFDocument({ margin: 40, size: "A4", layout: "landscape" });
  doc.pipe(res);

  doc.fontSize(15).text("Railway Compliance Monitor — Compliance Summary Report", { align: "center" });
  doc.fontSize(9).fillColor("#475569").text(`Generated: ${new Date().toISOString()}  |  Transactions: ${rows.length}`, { align: "center" });
  doc.moveDown(1);

  doc.fontSize(8).fillColor("#0f172a");
  if (rows.length === 0) {
    doc.text("No transactions match the selected filters.");
  } else {
    for (const r of rows) {
      doc.text(
        `${r.reportDate} | ${r.transactionId} | Gate ${r.gateNumber} | Train ${r.trainNumber} (${r.direction}) | ${r.scenarioName} | ${r.complianceStatus} | M-PN: ${r.masterPN} / G-PN: ${r.gatePN} | Review: ${r.reviewStatus}`
      );
      doc.moveDown(0.25);
    }
  }

  doc.moveDown(1).fontSize(8).fillColor("#475569").text(
    "Disclaimer: Decision-support summary only. Provisional rules do not establish final railway compliance violations."
  );
  doc.end();
}
