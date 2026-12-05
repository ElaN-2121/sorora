import mongoose from 'mongoose';
import { decrypt, encrypt } from '../utils/encryption.js';

export const REPORT_CATEGORIES = [
  'physical',
  'sexual',
  'emotional',
  'economic',
  'online',
  'other',
];

const reportSchema = new mongoose.Schema(
  {
    caseCode: {
      type: String,
      required: true,
      unique: true,
      index: true,
    },
    category: {
      type: String,
      enum: REPORT_CATEGORIES,
      required: true,
    },
    zoneId: {
      type: String,
      default: null,
      index: true,
    },
    descriptionEncrypted: {
      type: String,
      default: null,
    },
    contactChannel: {
      type: String,
      enum: ['none', 'sms'],
      required: true,
    },
    status: {
      type: String,
      enum: ['submitted', 'forwarded', 'reviewed', 'closed'],
      default: 'submitted',
    },
    forwardedServiceId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Service',
      default: null,
    },
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
      index: true,
    },
  },
  {
    timestamps: true,
  }
);

reportSchema
  .virtual('description')
  .get(function getDescription() {
    return this.descriptionEncrypted ? decrypt(this.descriptionEncrypted) : undefined;
  })
  .set(function setDescription(value) {
    if (value === undefined || value === null || value === '') {
      this.descriptionEncrypted = null;
      return;
    }
    this.descriptionEncrypted = encrypt(String(value));
  });

reportSchema.methods.toReportCreateDTO = function toReportCreateDTO() {
  return {
    caseCode: this.caseCode,
    status: this.status,
  };
};

reportSchema.methods.toReportStatusDTO = function toReportStatusDTO(forwardedServiceName = null) {
  const dto = { status: this.status };
  if (forwardedServiceName) {
    dto.forwardedTo = {
      name: forwardedServiceName,
      simulated: true,
    };
  }
  return dto;
};

export const Report = mongoose.model('Report', reportSchema);
