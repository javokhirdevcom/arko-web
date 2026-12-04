import { Schema, model, type Types } from 'mongoose';

/**
 * Baileys auth state stored as key/value documents (one per creds/signal key) so a
 * Railway redeploy or restart never logs the WhatsApp account out.
 */
export interface IWhatsAppSession {
  _id: Types.ObjectId;
  sessionId: string;
  key: string;
  /** JSON produced with Baileys' BufferJSON.replacer */
  value: string;
  updatedAt: Date;
  createdAt: Date;
}

const whatsAppSessionSchema = new Schema<IWhatsAppSession>(
  {
    sessionId: { type: String, required: true },
    key: { type: String, required: true },
    value: { type: String, required: true },
  },
  { timestamps: true, collection: 'whatsapp_sessions' },
);

whatsAppSessionSchema.index({ sessionId: 1, key: 1 }, { unique: true });

export const WhatsAppSession = model<IWhatsAppSession>('WhatsAppSession', whatsAppSessionSchema);
