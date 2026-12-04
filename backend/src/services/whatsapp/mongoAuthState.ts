import {
  BufferJSON,
  initAuthCreds,
  proto,
  type AuthenticationCreds,
  type AuthenticationState,
  type SignalDataTypeMap,
} from '@whiskeysockets/baileys';
import { WhatsAppSession } from '../../models/WhatsAppSession.js';

const CREDS_KEY = 'creds';

/**
 * MongoDB-backed replacement for Baileys' useMultiFileAuthState.
 * Every creds/signal key lives in its own document, so writes stay small and
 * the session survives container restarts and redeploys on Railway.
 */
export async function useMongoAuthState(sessionId: string): Promise<{
  state: AuthenticationState;
  saveCreds: () => Promise<void>;
  clear: () => Promise<void>;
}> {
  const readData = async (key: string): Promise<unknown> => {
    const doc = await WhatsAppSession.findOne({ sessionId, key }).lean();
    return doc ? JSON.parse(doc.value, BufferJSON.reviver) : null;
  };

  const writeData = async (key: string, data: unknown): Promise<void> => {
    await WhatsAppSession.updateOne(
      { sessionId, key },
      { $set: { value: JSON.stringify(data, BufferJSON.replacer) } },
      { upsert: true },
    );
  };

  const creds = ((await readData(CREDS_KEY)) as AuthenticationCreds | null) ?? initAuthCreds();

  const state: AuthenticationState = {
    creds,
    keys: {
      get: async <T extends keyof SignalDataTypeMap>(type: T, ids: string[]) => {
        const result: { [id: string]: SignalDataTypeMap[T] } = {};
        if (ids.length === 0) return result;
        const keys = ids.map((id) => `${type}-${id}`);
        const docs = await WhatsAppSession.find({ sessionId, key: { $in: keys } }).lean();
        const byKey = new Map(docs.map((d) => [d.key, d.value]));
        for (const id of ids) {
          const stored = byKey.get(`${type}-${id}`);
          if (stored === undefined) continue;
          let value: unknown = JSON.parse(stored, BufferJSON.reviver);
          if (type === 'app-state-sync-key' && value) {
            value = proto.Message.AppStateSyncKeyData.fromObject(value as Record<string, unknown>);
          }
          result[id] = value as SignalDataTypeMap[T];
        }
        return result;
      },
      set: async (data) => {
        const upserts: Parameters<typeof WhatsAppSession.bulkWrite>[0] = [];
        const deletes: string[] = [];
        for (const category of Object.keys(data) as Array<keyof SignalDataTypeMap>) {
          const entries = data[category];
          if (!entries) continue;
          for (const id of Object.keys(entries)) {
            const value = entries[id];
            const key = `${category}-${id}`;
            if (value) {
              upserts.push({
                updateOne: {
                  filter: { sessionId, key },
                  update: { $set: { value: JSON.stringify(value, BufferJSON.replacer) } },
                  upsert: true,
                },
              });
            } else {
              deletes.push(key);
            }
          }
        }
        if (upserts.length) await WhatsAppSession.bulkWrite(upserts, { ordered: false });
        if (deletes.length) await WhatsAppSession.deleteMany({ sessionId, key: { $in: deletes } });
      },
    },
  };

  return {
    state,
    saveCreds: () => writeData(CREDS_KEY, creds),
    clear: async () => {
      await WhatsAppSession.deleteMany({ sessionId });
    },
  };
}

export async function hasStoredSession(sessionId: string): Promise<boolean> {
  return Boolean(await WhatsAppSession.exists({ sessionId, key: CREDS_KEY }));
}
