import crypto from 'node:crypto';
import mongoose from 'mongoose';
import { Report, REPORT_CATEGORIES, Service } from '../models/index.js';
import { AppError } from '../utils/errors.js';
import { logReportEvent } from './auditLogger.js';

const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const VALID_CONTACT_CHANNELS = ['none', 'sms'];

function generateCaseCode() {
  let suffix = '';
  for (let i = 0; i < 6; i += 1) {
    suffix += CODE_CHARS[crypto.randomInt(CODE_CHARS.length)];
  }
  return `RPT-${suffix}`;
}

async function createUniqueReportCaseCode() {
  for (let attempt = 0; attempt < 10; attempt += 1) {
    const code = generateCaseCode();
    const exists = await Report.exists({ caseCode: code });
    if (!exists) {
      return code;
    }
  }
  throw new AppError(500, 'INTERNAL_ERROR', 'Unable to allocate report case code');
}

export async function createReport({
  category,
  description,
  zoneId,
  shareWithServiceId,
  contactChannel,
  userId = null,
}) {
  if (!REPORT_CATEGORIES.includes(category)) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Invalid report category');
  }

  if (!VALID_CONTACT_CHANNELS.includes(contactChannel)) {
    throw new AppError(400, 'VALIDATION_ERROR', "contactChannel must be 'none' or 'sms'");
  }

  if (description !== undefined && description !== null && typeof description !== 'string') {
    throw new AppError(400, 'VALIDATION_ERROR', 'description must be a string');
  }

  if (zoneId !== undefined && zoneId !== null && typeof zoneId !== 'string') {
    throw new AppError(400, 'VALIDATION_ERROR', 'zoneId must be a string');
  }

  let forwardedService = null;
  if (shareWithServiceId !== undefined && shareWithServiceId !== null && shareWithServiceId !== '') {
    if (!mongoose.isValidObjectId(shareWithServiceId)) {
      throw new AppError(400, 'VALIDATION_ERROR', 'Invalid shareWithServiceId');
    }
    forwardedService = await Service.findById(shareWithServiceId);
    if (!forwardedService) {
      throw new AppError(404, 'NOT_FOUND', 'Service not found');
    }
  }

  const caseCode = await createUniqueReportCaseCode();
  const status = forwardedService ? 'forwarded' : 'submitted';

  const report = await Report.create({
    caseCode,
    category,
    zoneId: zoneId ? zoneId.trim() : null,
    description: description || undefined,
    contactChannel,
    status,
    forwardedServiceId: forwardedService ? forwardedService._id : null,
    userId,
  });

  await logReportEvent({
    actor: userId ? String(userId) : 'anonymous',
    action: forwardedService ? 'report.created_and_forwarded' : 'report.created',
    caseCode,
    metadata: {
      category,
      contactChannel,
      status,
      ...(forwardedService ? { forwardedServiceId: forwardedService._id.toString() } : {}),
    },
  });

  return report.toReportCreateDTO();
}

export async function getReportByCaseCode(caseCode) {
  if (typeof caseCode !== 'string' || caseCode.trim().length === 0) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Valid caseCode is required');
  }

  const report = await Report.findOne({ caseCode: caseCode.trim() });
  if (!report) {
    throw new AppError(404, 'NOT_FOUND', 'Report not found');
  }

  let forwardedServiceName = null;
  if (report.forwardedServiceId) {
    const service = await Service.findById(report.forwardedServiceId);
    forwardedServiceName = service?.name || null;
  }

  return report.toReportStatusDTO(forwardedServiceName);
}

export async function forwardReport({ caseCode, serviceId, actor = 'anonymous' }) {
  if (typeof caseCode !== 'string' || caseCode.trim().length === 0) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Valid caseCode is required');
  }
  if (!mongoose.isValidObjectId(serviceId)) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Invalid serviceId');
  }

  const [report, service] = await Promise.all([
    Report.findOne({ caseCode: caseCode.trim() }),
    Service.findById(serviceId),
  ]);

  if (!report) {
    throw new AppError(404, 'NOT_FOUND', 'Report not found');
  }
  if (!service) {
    throw new AppError(404, 'NOT_FOUND', 'Service not found');
  }

  report.forwardedServiceId = service._id;
  report.status = 'forwarded';
  await report.save();

  await logReportEvent({
    actor: String(actor),
    action: 'report.forwarded',
    caseCode: report.caseCode,
    metadata: {
      forwardedServiceId: service._id.toString(),
      status: 'forwarded',
    },
  });

  return report.toReportStatusDTO(service.name);
}
