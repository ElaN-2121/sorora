import mongoose from 'mongoose';

const consentSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    purpose: {
      type: String,
      required: true,
      trim: true,
    },
    recipient: {
      type: String,
      required: true,
      trim: true,
    },
    referenceId: {
      type: String,
      default: null,
    },
    grantedAt: {
      type: Date,
      required: true,
      default: () => new Date(),
    },
    revokedAt: {
      type: Date,
      default: null,
    },
  },
  {
    timestamps: true,
  }
);

consentSchema.methods.toConsentDTO = function toConsentDTO() {
  return {
    id: this._id.toString(),
    purpose: this.purpose,
    recipient: this.recipient,
    grantedAt: this.grantedAt.toISOString(),
    revokedAt: this.revokedAt ? this.revokedAt.toISOString() : null,
  };
};

export const Consent = mongoose.model('Consent', consentSchema);
