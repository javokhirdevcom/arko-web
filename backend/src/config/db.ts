import mongoose from 'mongoose';
import { env } from './env.js';
import { logger } from '../utils/logger.js';

mongoose.set('strictQuery', true);

export async function connectDatabase(): Promise<void> {
  mongoose.connection.on('disconnected', () => logger.warn('MongoDB disconnected'));
  mongoose.connection.on('reconnected', () => logger.info('MongoDB reconnected'));
  mongoose.connection.on('error', (err: unknown) => logger.error({ err }, 'MongoDB error'));

  await mongoose.connect(env.MONGO_URL, {
    dbName: env.MONGO_DB_NAME,
    serverSelectionTimeoutMS: 15_000,
    autoIndex: true,
  });
  logger.info({ db: env.MONGO_DB_NAME }, 'MongoDB connected');
}

export async function disconnectDatabase(): Promise<void> {
  await mongoose.disconnect();
}
