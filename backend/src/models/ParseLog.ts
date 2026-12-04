import { Schema, model, type HydratedDocument, type Types } from 'mongoose';

export const PARSE_STATUSES = ['PROCESSING', 'IGNORED', 'APPLIED', 'PARTIAL', 'ERROR', 'DRY_RUN'] as const;
export type ParseStatus = (typeof PARSE_STATUSES)[number];
export const PARSE_SOURCES = ['WHATSAPP', 'MANUAL'] as const;

/** OpenAI parsing log for debugging what the AI did with each WhatsApp message. */
export interface IParseLog {
  _id: Types.ObjectId;
  messageId: string;
  source: (typeof PARSE_SOURCES)[number];
  groupJid: string | null;
  sender: string | null;
  text: string;
  postedAt: Date;
  defaultDate: string;
  aiModel: string | null;
  status: ParseStatus;
  result: unknown;
  applied: unknown;
  unmatchedNames: string[];
  appliedCount: number;
  error: string | null;
  durationMs: number | null;
  promptTokens: number | null;
  completionTokens: number | null;
  createdAt: Date;
  updatedAt: Date;
}

const parseLogSchema = new Schema<IParseLog>(
  {
    messageId: { type: String, required: true, unique: true },
    source: { type: String, enum: PARSE_SOURCES, default: 'WHATSAPP' },
    groupJid: { type: String, default: null },
    sender: { type: String, default: null },
    text: { type: String, required: true, maxlength: 8000 },
    postedAt: { type: Date, required: true },
    defaultDate: { type: String, required: true },
    aiModel: { type: String, default: null },
    status: { type: String, enum: PARSE_STATUSES, default: 'PROCESSING', index: true },
    result: { type: Schema.Types.Mixed, default: null },
    applied: { type: Schema.Types.Mixed, default: null },
    unmatchedNames: { type: [String], default: [] },
    appliedCount: { type: Number, default: 0 },
    error: { type: String, default: null },
    durationMs: { type: Number, default: null },
    promptTokens: { type: Number, default: null },
    completionTokens: { type: Number, default: null },
  },
  { timestamps: true, collection: 'parse_logs' },
);

// Keep 120 days of parser history.
parseLogSchema.index({ createdAt: 1 }, { expireAfterSeconds: 60 * 60 * 24 * 120 });

parseLogSchema.set('toJSON', { versionKey: false });

export type ParseLogDoc = HydratedDocument<IParseLog>;
export const ParseLog = model<IParseLog>('ParseLog', parseLogSchema);
