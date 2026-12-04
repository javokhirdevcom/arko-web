import OpenAI from 'openai';
import { z } from 'zod';
import { env } from '../config/env.js';
import { addDays, isValidISODate, todayISO, weekdayNameEn, zonedParts } from '../utils/time.js';
import { cleanText } from '../utils/helpers.js';

export interface ParserWorker {
  id: string;
  name: string;
  aliases: string[];
}

export interface ParsedAssignment {
  address: string;
  city: string;
  workerIds: string[];
}

export interface ParseResult {
  isAssignment: boolean;
  date: string;
  assignments: ParsedAssignment[];
  unmatchedNames: string[];
}

export interface ParseOutcome {
  result: ParseResult;
  raw: unknown;
  defaultDate: string;
  model: string;
  durationMs: number;
  promptTokens: number | null;
  completionTokens: number | null;
}

/** JSON Schema for OpenAI Structured Outputs (strict mode: every property required, no extras). */
const RESPONSE_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['isAssignment', 'date', 'assignments', 'unmatchedNames'],
  properties: {
    isAssignment: {
      type: 'boolean',
      description: 'true only if the message assigns painters to one or more work addresses',
    },
    date: { type: 'string', description: 'Work date in YYYY-MM-DD' },
    assignments: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['address', 'city', 'workerIds'],
        properties: {
          address: { type: 'string', description: 'Street name + house number (+ addition), e.g. "Populierenkade 4"' },
          city: { type: 'string', description: 'City / town, e.g. "Wormerveer". Empty string if not given.' },
          workerIds: {
            type: 'array',
            items: { type: 'string' },
            description: 'IDs from the painter list that work at this address',
          },
        },
      },
    },
    unmatchedNames: {
      type: 'array',
      items: { type: 'string' },
      description: 'Person names mentioned as assigned that do not match any painter in the list',
    },
  },
} as const;

const ResultZ = z.object({
  isAssignment: z.boolean(),
  date: z.string(),
  assignments: z.array(
    z.object({
      address: z.string(),
      city: z.string(),
      workerIds: z.array(z.string()),
    }),
  ),
  unmatchedNames: z.array(z.string()),
});

let client: OpenAI | null = null;
function getClient(): OpenAI {
  if (!env.OPENAI_API_KEY) throw new Error('OPENAI_API_KEY is niet ingesteld');
  if (!client) client = new OpenAI({ apiKey: env.OPENAI_API_KEY, timeout: 45_000, maxRetries: 2 });
  return client;
}

export function isParserConfigured(): boolean {
  return Boolean(env.OPENAI_API_KEY);
}

/** Morning message -> today; afternoon/evening message -> tomorrow. */
export function defaultAssignmentDate(postedAt: Date): string {
  const { date, hour } = zonedParts(postedAt);
  return hour >= env.PARSER_TOMORROW_FROM_HOUR ? addDays(date, 1) : date;
}

function buildSystemPrompt(postedAt: Date, defaultDate: string, workers: ParserWorker[]): string {
  const { date, hour, minute } = zonedParts(postedAt);
  const roster = workers
    .map((w) => `${w.id} | ${w.name}${w.aliases.length ? ` | aliases: ${w.aliases.join(', ')}` : ''}`)
    .join('\n');

  return [
    'You parse WhatsApp messages written by the manager of a Dutch painting company (schildersbedrijf).',
    'Messages are in Turkish, Dutch, or a mix of both, often informal, with typos and no punctuation.',
    'Your job: decide whether the message assigns painters to work addresses, and if so extract them.',
    '',
    `Message posted on ${date} (${weekdayNameEn(date)}) at ${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')} Europe/Amsterdam time.`,
    `DEFAULT work date when the message does not name a day: ${defaultDate} (${weekdayNameEn(defaultDate)}).`,
    'If the message names a day, resolve it relative to the posting date: "bugün"/"vandaag" = posting date;',
    '"yarın"/"morgen" = posting date + 1; weekday names (pazartesi/maandag=Monday, salı/dinsdag=Tuesday,',
    'çarşamba/woensdag=Wednesday, perşembe/donderdag=Thursday, cuma/vrijdag=Friday, cumartesi/zaterdag=Saturday,',
    'pazar/zondag=Sunday) mean the next occurrence on or after the posting date; explicit dates like 12/3 or 12-03 are day/month.',
    '',
    'Typical format — a block of painter names, then a street + house number, then a city, repeated per address:',
    '  Burak Mehmet',
    '  Populierenkade 4',
    '  Wormerveer',
    'Names may also be on one line separated by spaces, commas, "ve", "en", "+" or "&".',
    '',
    'Rules:',
    '- Match each person name to exactly one painter ID from the list below using name, first name, last name or alias.',
    '  Matching is case-insensitive and tolerant to small typos and missing Turkish characters (s/ş, g/ğ, i/ı, o/ö, u/ü, c/ç).',
    '- Only output IDs that appear in the list. Never invent IDs. A painter appears at most once in the whole result.',
    '- Names that clearly refer to an assigned person but match no painter go into unmatchedNames.',
    '- address = street + house number (+ letter/addition). city = the town on the following line or after a comma; "" if none.',
    '- Ignore greetings, reminders, questions, jokes, materials lists, prices and anything that is not a painter-to-address assignment.',
    '  For such messages return isAssignment=false, assignments=[], unmatchedNames=[], date=default date.',
    '- Do not include an address that has no painters assigned.',
    '',
    'Painter list (ID | name | aliases):',
    roster || '(no painters registered)',
  ].join('\n');
}

/** Removes hallucinated IDs, duplicate painters, empty addresses and out-of-range dates. */
export function sanitizeResult(raw: ParseResult, workers: ParserWorker[], postedAt: Date, defaultDate: string): ParseResult {
  const known = new Set(workers.map((w) => w.id));
  const used = new Set<string>();
  const today = todayISO(postedAt);

  const date =
    isValidISODate(raw.date) && raw.date >= addDays(today, -3) && raw.date <= addDays(today, 30) ? raw.date : defaultDate;

  const assignments: ParsedAssignment[] = [];
  for (const a of raw.assignments) {
    const address = cleanText(a.address);
    const city = cleanText(a.city);
    if (!address || !/\d/.test(address)) continue; // a Dutch work address always contains a house number
    const workerIds = a.workerIds.filter((id) => known.has(id) && !used.has(id));
    workerIds.forEach((id) => used.add(id));
    if (workerIds.length === 0) continue;
    assignments.push({ address, city, workerIds });
  }

  const unmatchedNames = [...new Set(raw.unmatchedNames.map(cleanText).filter(Boolean))];
  const isAssignment = raw.isAssignment && assignments.length > 0;
  return {
    isAssignment,
    date,
    assignments: isAssignment ? assignments : [],
    // Keep unmatched names whenever the AI saw an assignment, so the manager learns about unknown painters.
    unmatchedNames: raw.isAssignment ? unmatchedNames : [],
  };
}

export async function parseManagerMessage(params: {
  text: string;
  postedAt: Date;
  workers: ParserWorker[];
}): Promise<ParseOutcome> {
  const { text, postedAt, workers } = params;
  const defaultDate = defaultAssignmentDate(postedAt);
  const started = Date.now();

  const completion = await getClient().chat.completions.create({
    model: env.OPENAI_MODEL,
    temperature: 0,
    messages: [
      { role: 'system', content: buildSystemPrompt(postedAt, defaultDate, workers) },
      { role: 'user', content: text.slice(0, 6000) },
    ],
    response_format: {
      type: 'json_schema',
      json_schema: { name: 'painter_assignments', strict: true, schema: RESPONSE_SCHEMA },
    },
  });

  const message = completion.choices[0]?.message;
  if (!message) throw new Error('OpenAI gaf geen antwoord');
  if (message.refusal) throw new Error(`OpenAI weigerde: ${message.refusal}`);
  if (!message.content) throw new Error('OpenAI antwoord was leeg');

  const raw: unknown = JSON.parse(message.content);
  const validated = ResultZ.parse(raw);
  const result = sanitizeResult(validated, workers, postedAt, defaultDate);

  return {
    result,
    raw,
    defaultDate,
    model: completion.model,
    durationMs: Date.now() - started,
    promptTokens: completion.usage?.prompt_tokens ?? null,
    completionTokens: completion.usage?.completion_tokens ?? null,
  };
}
