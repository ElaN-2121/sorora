import mongoose from 'mongoose';

const loginAttemptSchema = new mongoose.Schema(
  {
    phoneHash: {
      type: String,
      required: true,
      unique: true,
      index: true,
    },
    failedAttempts: {
      type: Number,
      default: 0,
      min: 0,
    },
    lockoutCount: {
      type: Number,
      default: 0,
      min: 0,
    },
    lockedUntil: {
      type: Date,
      default: null,
    },
  },
  {
    timestamps: true,
  }
);

export const LoginAttempt = mongoose.model('LoginAttempt', loginAttemptSchema);
