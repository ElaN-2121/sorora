import mongoose from 'mongoose';
import { decryptJson, encryptJson } from '../utils/encryption.js';

const referralConsentSchema = new mongoose.Schema(
  {
    shareFields: {
      type: [String],
      default: [],
    },
    anonymous: {
      type: Boolean,
      default: true,
    },
  },
  { _id: false }
);

const referralSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    serviceId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Service',
      required: true,
      index: true,
    },
    consent: {
      type: referralConsentSchema,
      required: true,
    },
    contactChannel: {
      type: String,
      enum: ['none', 'sms'],
      required: true,
    },
    status: {
      type: String,
      enum: ['pending', 'accepted', 'completed', 'withdrawn', 'declined'],
      default: 'pending',
      index: true,
    },
    caseCode: {
      type: String,
      required: true,
      unique: true,
      index: true,
    },
    sharedPayloadEncrypted: {
      type: String,
      default: null,
      select: false,
    },
    withdrawnAt: {
      type: Date,
      default: null,
    },
  },
  {
    timestamps: true,
  }
);

referralSchema
  .virtual('sharedPayload')
  .get(function getSharedPayload() {
    return this.sharedPayloadEncrypted ? decryptJson(this.sharedPayloadEncrypted) : null;
  })
  .set(function setSharedPayload(value) {
    if (value === null || value === undefined) {
      this.sharedPayloadEncrypted = null;
      return;
    }
    this.sharedPayloadEncrypted = encryptJson(value);
  });

referralSchema.methods.toReferralDTO = function toReferralDTO() {
  return {
    id: this._id.toString(),
    serviceId: this.serviceId.toString(),
    consent: {
      shareFields: [...(this.consent?.shareFields || [])],
      anonymous: Boolean(this.consent?.anonymous ?? true),
    },
    contactChannel: this.contactChannel,
    status: this.status,
    caseCode: this.caseCode,
    createdAt: this.createdAt ? this.createdAt.toISOString() : undefined,
  };
};

export const Referral = mongoose.model('Referral', referralSchema);
