import mongoose from 'mongoose';

const serviceSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: true,
      trim: true,
    },
    nameAm: {
      type: String,
      default: '',
      trim: true,
    },
    type: {
      type: String,
      required: true,
      trim: true,
      index: true,
    },
    address: {
      type: String,
      default: '',
      trim: true,
    },
    hours: {
      type: String,
      default: '',
      trim: true,
    },
    phone: {
      type: String,
      default: '',
      trim: true,
    },
    lat: {
      type: Number,
      required: true,
    },
    lng: {
      type: Number,
      required: true,
    },
    verified: {
      type: Boolean,
      default: false,
      index: true,
    },
    sample: {
      type: Boolean,
      default: true,
    },
    isEmergency: {
      type: Boolean,
      default: false,
    },
  },
  {
    timestamps: true,
  }
);

serviceSchema.methods.toServiceDTO = function toServiceDTO() {
  return {
    id: this._id.toString(),
    name: this.name,
    nameAm: this.nameAm,
    type: this.type,
    address: this.address,
    hours: this.hours,
    phone: this.phone,
    lat: this.lat,
    lng: this.lng,
    verified: Boolean(this.verified),
    sample: Boolean(this.sample),
  };
};

export const Service = mongoose.model('Service', serviceSchema);
