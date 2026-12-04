import makeWASocket, {
  Browsers,
  DisconnectReason,
  fetchLatestBaileysVersion,
  isJidGroup,
  makeCacheableSignalKeyStore,
  normalizeMessageContent,
  type WAMessage,
  type WASocket,
} from '@whiskeysockets/baileys';
import QRCode from 'qrcode';
import { env } from '../../config/env.js';
import { logger, waLogger } from '../../utils/logger.js';
import { phoneToJid, sleep } from '../../utils/helpers.js';
import { useMongoAuthState } from './mongoAuthState.js';

export type WaStatus = 'DISABLED' | 'DISCONNECTED' | 'CONNECTING' | 'QR' | 'CONNECTED' | 'LOGGED_OUT';

export interface IncomingGroupMessage {
  id: string;
  groupJid: string;
  sender: string | null;
  text: string;
  timestamp: Date;
  fromMe: boolean;
}

export interface WaGroup {
  jid: string;
  subject: string;
  size: number;
}

type GroupMessageHandler = (msg: IncomingGroupMessage) => Promise<void>;

function errorStatusCode(err: unknown): number | undefined {
  if (typeof err !== 'object' || err === null) return undefined;
  const output = (err as { output?: { statusCode?: unknown } }).output;
  return typeof output?.statusCode === 'number' ? output.statusCode : undefined;
}

function extractText(msg: WAMessage): string {
  const content = normalizeMessageContent(msg.message);
  if (!content) return '';
  return (
    content.conversation ??
    content.extendedTextMessage?.text ??
    content.imageMessage?.caption ??
    content.videoMessage?.caption ??
    content.documentMessage?.caption ??
    ''
  ).trim();
}

function messageDate(msg: WAMessage): Date {
  const ts = msg.messageTimestamp;
  const seconds = typeof ts === 'number' ? ts : ts ? Number(ts.toString()) : NaN;
  return Number.isFinite(seconds) && seconds > 0 ? new Date(seconds * 1000) : new Date();
}

class WhatsAppService {
  private sock: WASocket | null = null;
  private generation = 0;
  private reconnectAttempts = 0;
  private starting = false;
  private stopped = false;
  private handler: GroupMessageHandler | null = null;
  private groupCache: { at: number; groups: WaGroup[] } | null = null;

  status: WaStatus = env.WA_ENABLED ? 'DISCONNECTED' : 'DISABLED';
  qrDataUrl: string | null = null;
  me: { jid: string; name: string | null } | null = null;
  lastError: string | null = null;
  lastConnectedAt: Date | null = null;

  onGroupMessage(handler: GroupMessageHandler): void {
    this.handler = handler;
  }

  isConnected(): boolean {
    return this.status === 'CONNECTED' && this.sock !== null;
  }

  snapshot() {
    return {
      status: this.status,
      qrDataUrl: this.status === 'QR' ? this.qrDataUrl : null,
      me: this.me,
      lastError: this.lastError,
      lastConnectedAt: this.lastConnectedAt,
    };
  }

  async start(): Promise<void> {
    if (!env.WA_ENABLED) {
      this.status = 'DISABLED';
      logger.warn('WhatsApp disabled via WA_ENABLED=false');
      return;
    }
    if (this.starting) return;
    this.starting = true;
    this.stopped = false;
    const gen = ++this.generation;

    try {
      this.status = 'CONNECTING';
      const { state, saveCreds } = await useMongoAuthState(env.WA_SESSION_ID);
      let version: [number, number, number] | undefined;
      try {
        version = (await fetchLatestBaileysVersion()).version;
      } catch (err) {
        logger.warn({ err }, 'Could not fetch latest WA version; using Baileys default');
      }

      const sock = makeWASocket({
        ...(version ? { version } : {}),
        auth: { creds: state.creds, keys: makeCacheableSignalKeyStore(state.keys, waLogger) },
        logger: waLogger,
        browser: Browsers.ubuntu('ARKO-WEB'),
        markOnlineOnConnect: false,
        syncFullHistory: false,
        generateHighQualityLinkPreview: false,
      });
      this.sock = sock;

      sock.ev.on('creds.update', () => {
        saveCreds().catch((err: unknown) => logger.error({ err }, 'Failed to persist WhatsApp creds'));
      });

      sock.ev.on('connection.update', (update) => {
        if (gen !== this.generation) return;
        const { connection, lastDisconnect, qr } = update;

        if (qr) {
          this.status = 'QR';
          QRCode.toDataURL(qr, { margin: 1, width: 320 })
            .then((url) => {
              if (gen === this.generation) this.qrDataUrl = url;
            })
            .catch((err: unknown) => logger.error({ err }, 'QR render failed'));
          logger.info('WhatsApp QR code ready — scan it from the Settings page');
        }

        if (connection === 'open') {
          this.status = 'CONNECTED';
          this.qrDataUrl = null;
          this.lastError = null;
          this.reconnectAttempts = 0;
          this.lastConnectedAt = new Date();
          this.groupCache = null;
          this.me = sock.user ? { jid: sock.user.id, name: sock.user.name ?? null } : null;
          logger.info({ me: this.me?.jid }, 'WhatsApp connected');
        }

        if (connection === 'close') {
          const code = errorStatusCode(lastDisconnect?.error);
          this.lastError = lastDisconnect?.error?.message ?? null;
          this.sock = null;
          this.me = null;
          if (this.stopped) {
            this.status = 'DISCONNECTED';
            return;
          }
          if (code === DisconnectReason.loggedOut) {
            logger.warn('WhatsApp logged out from phone — clearing session and generating a new QR');
            this.status = 'LOGGED_OUT';
            void this.resetSession();
            return;
          }
          this.status = 'DISCONNECTED';
          void this.scheduleReconnect(code);
        }
      });

      sock.ev.on('messages.upsert', ({ messages, type }) => {
        if (gen !== this.generation || type !== 'notify') return;
        for (const msg of messages) void this.dispatch(msg);
      });
    } catch (err) {
      this.status = 'DISCONNECTED';
      this.lastError = err instanceof Error ? err.message : String(err);
      logger.error({ err }, 'WhatsApp start failed');
      void this.scheduleReconnect(undefined);
    } finally {
      this.starting = false;
    }
  }

  private async scheduleReconnect(code: number | undefined): Promise<void> {
    this.reconnectAttempts += 1;
    // restartRequired is expected right after pairing: reconnect immediately.
    const delay =
      code === DisconnectReason.restartRequired ? 500 : Math.min(60_000, 2_000 * 2 ** Math.min(this.reconnectAttempts - 1, 5));
    logger.warn({ code, attempt: this.reconnectAttempts, delay }, 'WhatsApp connection closed — reconnecting');
    await sleep(delay);
    if (!this.stopped && this.status !== 'CONNECTED') await this.start();
  }

  private async dispatch(msg: WAMessage): Promise<void> {
    try {
      const jid = msg.key.remoteJid;
      if (!jid || !isJidGroup(jid) || !msg.key.id || !this.handler) return;
      const text = extractText(msg);
      if (!text) return;
      await this.handler({
        id: msg.key.id,
        groupJid: jid,
        sender: msg.key.participant ?? null,
        text,
        timestamp: messageDate(msg),
        fromMe: Boolean(msg.key.fromMe),
      });
    } catch (err) {
      logger.error({ err }, 'Group message handler failed');
    }
  }

  private requireSocket(): WASocket {
    if (!this.sock || this.status !== 'CONNECTED') throw new Error('WhatsApp is niet verbonden');
    return this.sock;
  }

  async listGroups(force = false): Promise<WaGroup[]> {
    if (!force && this.groupCache && Date.now() - this.groupCache.at < 60_000) return this.groupCache.groups;
    const all = await this.requireSocket().groupFetchAllParticipating();
    const groups = Object.values(all)
      .map((g) => ({ jid: g.id, subject: g.subject || g.id, size: g.participants?.length ?? 0 }))
      .sort((a, b) => a.subject.localeCompare(b.subject));
    this.groupCache = { at: Date.now(), groups };
    return groups;
  }

  async sendText(phoneOrJid: string, text: string): Promise<void> {
    const jid = phoneOrJid.includes('@') ? phoneOrJid : phoneToJid(phoneOrJid);
    await this.requireSocket().sendMessage(jid, { text });
  }

  async sendDocument(phoneOrJid: string, buffer: Buffer, fileName: string, caption?: string): Promise<void> {
    const jid = phoneOrJid.includes('@') ? phoneOrJid : phoneToJid(phoneOrJid);
    await this.requireSocket().sendMessage(jid, {
      document: buffer,
      mimetype: 'application/pdf',
      fileName,
      ...(caption ? { caption } : {}),
    });
  }

  /** Logs the linked device out, wipes the stored session and starts a fresh QR pairing. */
  async resetSession(): Promise<void> {
    const sock = this.sock;
    this.generation += 1; // ignore events from the old socket
    this.sock = null;
    this.me = null;
    if (sock) {
      try {
        await sock.logout();
      } catch {
        // already logged out / connection gone
      }
    }
    const { clear } = await useMongoAuthState(env.WA_SESSION_ID);
    await clear();
    this.status = 'DISCONNECTED';
    this.qrDataUrl = null;
    this.reconnectAttempts = 0;
    await this.start();
  }

  async restart(): Promise<void> {
    this.generation += 1;
    const sock = this.sock;
    this.sock = null;
    sock?.end(undefined);
    this.status = 'DISCONNECTED';
    this.reconnectAttempts = 0;
    await this.start();
  }

  async stop(): Promise<void> {
    this.stopped = true;
    this.generation += 1;
    const sock = this.sock;
    this.sock = null;
    sock?.end(undefined);
    this.status = 'DISCONNECTED';
  }
}

export const whatsapp = new WhatsAppService();
