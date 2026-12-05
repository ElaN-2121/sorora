import mongoose from 'mongoose';

export const AUDIT_CATEGORIES = [
  'consent',
  'referral',
  'report',
  'alert',
  'contact',
  'escalation',
];

const auditTargetSchema = new mongoose.Schema(
  {
    type: {
      type: String,
      required: true,
      trim: true,
    },
    id: {
      type: String,
      required: true,
      trim: true,
    },
  },
  { _id: false }
);

const auditLogSchema = new mongoose.Schema(
  {
    actor: {
      type: String,
      required: true,
      trim: true,
    },
    action: {
      type: String,
      required: true,
      trim: true,
    },
    category: {
      type: String,
      enum: AUDIT_CATEGORIES,
      required: true,
      index: true,
    },
    target: {
      type: auditTargetSchema,
      required: true,
    },
    time: {
      type: Date,
      required: true,
      default: () => new Date(),
      index: true,
    },
    metadata: {
      type: mongoose.Schema.Types.Mixed,
      default: undefined,
    },
  },
  {
    versionKey: false,
  }
);

export const AuditLog = mongoose.model('AuditLog', auditLogSchema);
