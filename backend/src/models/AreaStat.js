import mongoose from 'mongoose';

const centerSchema = new mongoose.Schema(
  {
    lat: { type: Number, required: true },
    lng: { type: Number, required: true },
  },
  { _id: false }
);

const areaStatSchema = new mongoose.Schema(
  {
    zoneId: {
      type: String,
      required: true,
      unique: true,
      index: true,
    },
    name: {
      type: String,
      required: true,
      trim: true,
    },
    center: {
      type: centerSchema,
      required: true,
    },
    reportCount: {
      type: Number,
      default: 0,
      min: 0,
    },
    level: {
      type: String,
      enum: ['insufficient', 'low', 'medium', 'high'],
      default: 'insufficient',
    },
    lastUpdated: {
      type: Date,
      required: true,
      default: () => new Date(),
    },
    sample: {
      type: Boolean,
      default: true,
    },
  },
  {
    timestamps: true,
  }
);

areaStatSchema.methods.toAreaDTO = function toAreaDTO() {
  return {
    zoneId: this.zoneId,
    name: this.name,
    center: {
      lat: this.center.lat,
      lng: this.center.lng,
    },
    reportCount: this.reportCount,
    level: this.level,
    lastUpdated: this.lastUpdated.toISOString(),
    sample: Boolean(this.sample),
  };
};

export const AreaStat = mongoose.model('AreaStat', areaStatSchema);
