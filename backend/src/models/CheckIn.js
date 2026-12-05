import mongoose from 'mongoose';

const checkInSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    type: {
      type: String,
      enum: ['daily', 'home-safe'],
      required: true,
    },
    dueAt: {
      type: Date,
      required: true,
      index: true,
    },
    status: {
      type: String,
      enum: ['pending', 'responded', 'snoozed', 'missed', 'escalated'],
      default: 'pending',
      index: true,
    },
    response: {
      type: String,
      enum: ['ok', 'hard', 'help', 'safe', 'snooze', null],
      default: null,
    },
    respondedAt: {
      type: Date,
      default: null,
    },
  },
  {
    timestamps: true,
  }
);

checkInSchema.methods.toCheckInDTO = function toCheckInDTO() {
  return {
    id: this._id.toString(),
    type: this.type,
    dueAt: this.dueAt.toISOString(),
    status: this.status,
  };
};

export const CheckIn = mongoose.model('CheckIn', checkInSchema);
