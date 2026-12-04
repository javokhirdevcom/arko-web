import type { ZodType, ZodTypeDef } from 'zod';

export class HttpError extends Error {
  constructor(
    public readonly status: number,
    message: string,
    public readonly code?: string,
    public readonly details?: unknown,
  ) {
    super(message);
    this.name = 'HttpError';
  }
}

export const badRequest = (msg: string, details?: unknown) => new HttpError(400, msg, 'BAD_REQUEST', details);
export const unauthorized = (msg = 'Niet ingelogd') => new HttpError(401, msg, 'UNAUTHORIZED');
export const forbidden = (msg = 'Geen toegang') => new HttpError(403, msg, 'FORBIDDEN');
export const notFound = (msg = 'Niet gevonden') => new HttpError(404, msg, 'NOT_FOUND');
export const conflict = (msg: string, details?: unknown) => new HttpError(409, msg, 'CONFLICT', details);
export const unprocessable = (msg: string, code?: string, details?: unknown) =>
  new HttpError(422, msg, code ?? 'UNPROCESSABLE', details);

/** Validates unknown input with a Zod schema; ZodErrors are turned into 400 responses by the error handler. */
export function parseInput<Out, In = Out>(schema: ZodType<Out, ZodTypeDef, In>, data: unknown): Out {
  return schema.parse(data);
}
