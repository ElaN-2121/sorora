import mongoose from 'mongoose';

export const SUPPORTED_LANGUAGES = ['am', 'en', 'om', 'ti'];

const disguiseSchema = new mongoose.Schema(
  {
    name: { type: String, default: 'Notes', trim: true, maxlength: 40 },
    icon: { type: String, default: 'notes', trim: true, maxlength: 40 },
  },
  { _id: false }
);

const userSchema = new mongoose.Schema(
  {
    phoneHash: {
      type: String,
      required: true,
      unique: true,
      index: true,
    },
    phoneEncrypted: {
      type: String,
      required: true,
      select: false,
    },
    pinHash: {
      type: String,
      required: true,
      select: false,
    },
    language: {
      type: String,
      enum: SUPPORTED_LANGUAGES,
      default: 'en',
    },
    anonymousCode: {
      type: String,
      required: true,
      unique: true,
      index: true,
    },
    disguise: {
      type: disguiseSchema,
      default: () => ({ name: 'Notes', icon: 'notes' }),
    },
    onboarded: {
      type: Boolean,
      default: false,
    },
    offlineSmsFallback: {
      type: Boolean,
      default: false,
    },
    offlineSave: {
      type: Boolean,
      default: false,
    },
    reminderEnabled: {
      type: Boolean,
      default: false,
    },
    reminderTime: {
      type: String,
      default: null,
      validate: {
        validator(value) {
          return value === null || /^([01]\d|2[0-3]):[0-5]\d$/.test(value);
        },
        message: 'reminderTime must be HH:MM or null',
      },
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

userSchema.methods.toUserDTO = function toUserDTO() {
  return {
    id: this._id.toString(),
    language: this.language,
    anonymousCode: this.anonymousCode,
    disguise: {
      name: this.disguise?.name ?? 'Notes',
      icon: this.disguise?.icon ?? 'notes',
    },
    onboarded: Boolean(this.onboarded),
    offlineSmsFallback: Boolean(this.offlineSmsFallback),
    offlineSave: Boolean(this.offlineSave),
    reminderEnabled: Boolean(this.reminderEnabled),
    reminderTime: this.reminderTime ?? null,
  };
};

export const User = mongoose.model('User', userSchema);
