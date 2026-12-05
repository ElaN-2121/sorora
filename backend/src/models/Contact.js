import mongoose from 'mongoose';
import { decrypt, encrypt, hmacDigest } from '../utils/encryption.js';

const contactSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    nameEncrypted: {
      type: String,
      required: true,
    },
    phoneEncrypted: {
      type: String,
      required: true,
    },
    phoneHash: {
      type: String,
      default: null,
      index: true,
    },
    status: {
      type: String,
      enum: ['invited', 'accepted'],
      default: 'invited',
    },
    muted: {
      type: Boolean,
      default: false,
    },
  },
  {
    timestamps: true,
  }
);

contactSchema
  .virtual('name')
  .get(function getName() {
    return this.nameEncrypted ? decrypt(this.nameEncrypted) : '';
  })
  .set(function setName(value) {
    if (value !== undefined && value !== null) {
      this.nameEncrypted = encrypt(String(value).trim());
    }
  });

contactSchema
  .virtual('phone')
  .get(function getPhone() {
    return this.phoneEncrypted ? decrypt(this.phoneEncrypted) : '';
  })
  .set(function setPhone(value) {
    if (value !== undefined && value !== null) {
      const normalized = String(value).trim();
      this.phoneEncrypted = encrypt(normalized);
      this.phoneHash = hmacDigest(normalized);
    }
  });

contactSchema.methods.toContactDTO = function toContactDTO() {
  return {
    id: this._id.toString(),
    name: this.name,
    phone: this.phone,
    status: this.status,
    muted: Boolean(this.muted),
  };
};

export const Contact = mongoose.model('Contact', contactSchema);
