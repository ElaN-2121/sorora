import mongoose from 'mongoose';
import { SUPPORTED_LANGUAGES } from './User.js';
import { decrypt, encrypt, hmacDigest } from '../utils/encryption.js';

const simSmsSchema = new mongoose.Schema(
  {
    direction: {
      type: String,
      enum: ['inbound', 'outbound'],
      default: 'inbound',
      index: true,
    },
    fromHash: {
      type: String,
      default: null,
    },
    fromEncrypted: {
      type: String,
      default: null,
    },
    toHash: {
      type: String,
      default: null,
      index: true,
    },
    toEncrypted: {
      type: String,
      default: null,
    },
    textEncrypted: {
      type: String,
      default: null,
    },
    state: {
      type: String,
      enum: ['sent', 'failed', null],
      default: null,
    },
    menuState: {
      type: String,
      default: 'MAIN',
      trim: true,
    },
    language: {
      type: String,
      enum: SUPPORTED_LANGUAGES,
      default: 'en',
    },
    lastInboundText: {
      type: String,
      default: '',
    },
    lastReplies: {
      type: [String],
      default: [],
    },
    simulated: {
      type: Boolean,
      default: true,
    },
  },
  {
    timestamps: true,
  }
);

simSmsSchema.index(
  { fromHash: 1 },
  {
    unique: true,
    partialFilterExpression: { direction: 'inbound', fromHash: { $type: 'string' } },
  }
);

simSmsSchema
  .virtual('from')
  .get(function getFrom() {
    return this.fromEncrypted ? decrypt(this.fromEncrypted) : null;
  })
  .set(function setFrom(value) {
    if (value !== undefined && value !== null) {
      const normalized = String(value).trim();
      this.fromHash = hmacDigest(normalized);
      this.fromEncrypted = encrypt(normalized);
    }
  });

simSmsSchema
  .virtual('to')
  .get(function getTo() {
    return this.toEncrypted ? decrypt(this.toEncrypted) : null;
  })
  .set(function setTo(value) {
    if (value !== undefined && value !== null) {
      const normalized = String(value).trim();
      this.toHash = hmacDigest(normalized);
      this.toEncrypted = encrypt(normalized);
    }
  });

simSmsSchema
  .virtual('text')
  .get(function getText() {
    return this.textEncrypted ? decrypt(this.textEncrypted) : null;
  })
  .set(function setText(value) {
    if (value !== undefined && value !== null) {
      this.textEncrypted = encrypt(String(value));
    }
  });

export const SimSms = mongoose.model('SimSms', simSmsSchema);
