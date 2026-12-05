import mongoose from 'mongoose';
import { decryptJson, encryptJson } from '../utils/encryption.js';

const alertRecipientSchema = new mongoose.Schema(
  {
    contactId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Contact',
      required: true,
    },
    state: {
      type: String,
      enum: ['sent', 'failed'],
      required: true,
    },
    replyState: {
      type: String,
      enum: ['unanswered', 'answered'],
      default: 'unanswered',
    },
    repliedAt: {
      type: Date,
      default: null,
    },
    replySimulated: {
      type: Boolean,
      default: true,
    },
    simulated: {
      type: Boolean,
      default: true,
    },
  },
  { _id: false }
);

const alertResponderSchema = new mongoose.Schema(
  {
    state: {
      type: String,
      enum: ['sent', 'failed'],
      required: true,
    },
    simulated: {
      type: Boolean,
      default: true,
    },
  },
  { _id: false }
);

const alertSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    locationEncrypted: {
      type: String,
      default: null,
    },
    status: {
      type: String,
      enum: ['sent', 'partial', 'failed', 'cancelled'],
      required: true,
    },
    includeResponder: {
      type: Boolean,
      default: false,
    },
    recipients: {
      type: [alertRecipientSchema],
      default: [],
    },
    responder: {
      type: alertResponderSchema,
      default: undefined,
    },
    cancelledAt: {
      type: Date,
      default: null,
    },
  },
  {
    timestamps: true,
  }
);

alertSchema
  .virtual('location')
  .get(function getLocation() {
    return this.locationEncrypted ? decryptJson(this.locationEncrypted) : null;
  })
  .set(function setLocation(value) {
    if (value === null || value === undefined) {
      this.locationEncrypted = null;
      return;
    }
    this.locationEncrypted = encryptJson({
      lat: Number(value.lat),
      lng: Number(value.lng),
    });
  });

alertSchema.methods.toAlertDTO = function toAlertDTO() {
  const dto = {
    id: this._id.toString(),
    status: this.status,
    createdAt: this.createdAt ? this.createdAt.toISOString() : null,
    recipients: (this.recipients || []).map((recipient) => ({
      contactId: recipient.contactId.toString(),
      state: recipient.state,
      replyState: recipient.replyState || 'unanswered',
      repliedAt: recipient.repliedAt ? recipient.repliedAt.toISOString() : null,
      replySimulated: Boolean(recipient.replySimulated ?? true),
      simulated: Boolean(recipient.simulated ?? true),
    })),
  };

  if (this.responder?.state) {
    dto.responder = {
      state: this.responder.state,
      simulated: Boolean(this.responder.simulated ?? true),
    };
  }

  return dto;
};

export const Alert = mongoose.model('Alert', alertSchema);
