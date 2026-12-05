import mongoose from 'mongoose';

const escalationPrefSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      unique: true,
      index: true,
    },
    configured: {
      type: Boolean,
      default: false,
    },
    firstContact: {
      type: String,
      enum: ['contacts', 'none'],
      default: undefined,
    },
    policeOptIn: {
      type: Boolean,
      default: false,
    },
    graceMinutes: {
      type: Number,
      min: 1,
      default: undefined,
    },
    duressCodeHash: {
      type: String,
      default: null,
      select: false,
    },
  },
  {
    timestamps: true,
  }
);

escalationPrefSchema.methods.toEscalationDTO = function toEscalationDTO() {
  if (!this.configured) {
    return { configured: false };
  }
  return {
    configured: true,
    firstContact: this.firstContact,
    policeOptIn: Boolean(this.policeOptIn),
    graceMinutes: this.graceMinutes,
  };
};

export const EscalationPref = mongoose.model('EscalationPref', escalationPrefSchema);
