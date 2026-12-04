import { Schema, model, type HydratedDocument, type Types } from 'mongoose';

export const ROLES = ['ADMIN', 'WORKER'] as const;
export type Role = (typeof ROLES)[number];
export const LANGUAGES = ['nl', 'tr', 'uz'] as const;
export type Language = (typeof LANGUAGES)[number];

export interface IUser {
  _id: Types.ObjectId;
  name: string;
  aliases: string[];
  /** Normalised international digits, e.g. 31612345678 */
  phone: string;
  /** bcrypt hash of the 4-6 digit worker PIN (never returned by default). */
  pinCode?: string;
  /** bcrypt hash of the admin password (never returned by default). */
  passwordHash?: string;
  role: Role;
  dailyRate: number;
  hasCar: boolean;
  carBonusAmount: number;
  isActive: boolean;
  language: Language;
  createdAt: Date;
  updatedAt: Date;
}

const userSchema = new Schema<IUser>(
  {
    name: { type: String, required: true, trim: true, minlength: 1, maxlength: 100 },
    aliases: {
      type: [{ type: String, trim: true, maxlength: 60 }],
      default: [],
      validate: { validator: (v: string[]) => v.length <= 20, message: 'Maximaal 20 aliassen' },
    },
    phone: { type: String, required: true, unique: true, trim: true, match: /^\d{9,15}$/ },
    pinCode: { type: String, select: false },
    passwordHash: { type: String, select: false },
    role: { type: String, enum: ROLES, default: 'WORKER', index: true },
    dailyRate: { type: Number, default: 150, min: 0, max: 5000 },
    hasCar: { type: Boolean, default: false },
    carBonusAmount: { type: Number, default: 50, min: 0, max: 1000 },
    isActive: { type: Boolean, default: true, index: true },
    language: { type: String, enum: LANGUAGES, default: 'nl' },
  },
  { timestamps: true },
);

userSchema.index({ role: 1, isActive: 1, name: 1 });

userSchema.pre('validate', function () {
  if (!this.isNew) return;
  if (this.role === 'WORKER' && !this.pinCode) this.invalidate('pinCode', 'PIN is verplicht voor schilders');
  if (this.role === 'ADMIN' && !this.passwordHash) this.invalidate('passwordHash', 'Wachtwoord is verplicht voor beheerders');
});

userSchema.set('toJSON', {
  versionKey: false,
  transform: (_doc, ret) => {
    const secret = ret as Partial<IUser>;
    delete secret.pinCode;
    delete secret.passwordHash;
    return ret;
  },
});

export type UserDoc = HydratedDocument<IUser>;
export const User = model<IUser>('User', userSchema);
