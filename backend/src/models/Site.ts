import { Schema, model, type HydratedDocument, type Types } from 'mongoose';

export const SITE_STATUSES = ['ACTIVE', 'COMPLETED'] as const;
export type SiteStatus = (typeof SITE_STATUSES)[number];
export const GEOCODE_STATUSES = ['OK', 'FAILED', 'MANUAL'] as const;
export type GeocodeStatus = (typeof GEOCODE_STATUSES)[number];

export interface ISite {
  _id: Types.ObjectId;
  /** Display address, e.g. "Populierenkade 4" */
  address: string;
  city: string;
  /** Normalised unique key built from address + city. */
  addressKey: string;
  lat: number | null;
  lng: number | null;
  geocodeStatus: GeocodeStatus;
  geocodeDisplayName?: string;
  status: SiteStatus;
  createdAt: Date;
  updatedAt: Date;
}

const siteSchema = new Schema<ISite>(
  {
    address: { type: String, required: true, trim: true, maxlength: 200 },
    city: { type: String, default: '', trim: true, maxlength: 100 },
    addressKey: { type: String, required: true, unique: true },
    lat: { type: Number, default: null, min: -90, max: 90 },
    lng: { type: Number, default: null, min: -180, max: 180 },
    geocodeStatus: { type: String, enum: GEOCODE_STATUSES, default: 'FAILED' },
    geocodeDisplayName: { type: String },
    status: { type: String, enum: SITE_STATUSES, default: 'ACTIVE', index: true },
  },
  { timestamps: true },
);

siteSchema.set('toJSON', { versionKey: false });

export type SiteDoc = HydratedDocument<ISite>;
export const Site = model<ISite>('Site', siteSchema);
