import { Schema, model, type Types } from 'mongoose';

export interface IGeocodeCache {
  _id: Types.ObjectId;
  query: string;
  found: boolean;
  lat: number | null;
  lng: number | null;
  displayName: string | null;
  city: string | null;
  provider: 'google' | 'nominatim' | null;
  createdAt: Date;
  updatedAt: Date;
}

const geocodeCacheSchema = new Schema<IGeocodeCache>(
  {
    query: { type: String, required: true, unique: true },
    found: { type: Boolean, required: true },
    lat: { type: Number, default: null },
    lng: { type: Number, default: null },
    displayName: { type: String, default: null },
    city: { type: String, default: null },
    provider: { type: String, default: null },
  },
  { timestamps: true, collection: 'geocode_cache' },
);

export const GeocodeCache = model<IGeocodeCache>('GeocodeCache', geocodeCacheSchema);
