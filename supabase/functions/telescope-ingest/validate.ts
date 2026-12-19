// Pure validation for telescope-ingest (no Deno/npm imports so it can be unit
// tested by Vitest from src/lib/telescopeIngestValidate.test.ts).

export const MAX_BODY_BYTES = 512 * 1024;
export const MAX_BATCH_EVENTS = 500;
export const MAX_OBJECT_NAME_LEN = 120;
export const MAX_COORD_LEN = 64;
// Longest plausible single GoTo+tracking run, and how far ahead of "now" a
// timestamp may be (device clock skew allowance).
export const MAX_DURATION_MS = 24 * 60 * 60 * 1000;
export const MAX_FUTURE_SKEW_MS = 5 * 60 * 1000;
export const MAX_REJECTED_REPORTED = 50;

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type IncomingEvent = {
  event_id: string;
  object_name: string;
  started_at: string;
  ended_at: string;
  ra?: string | null;
  dec?: string | null;
};

export type Rejection = { event_id: string | null; index: number; reason: string };

/** Returns a rejection reason, or null when the event is valid. */
export function validateEvent(e: unknown, now = Date.now()): string | null {
  if (!e || typeof e !== 'object' || Array.isArray(e)) return 'not an object';
  const o = e as Record<string, unknown>;
  if (typeof o.event_id !== 'string' || !UUID_RE.test(o.event_id)) return 'invalid event_id';
  if (typeof o.object_name !== 'string' || !o.object_name.trim()) return 'missing object_name';
  if (o.object_name.trim().length > MAX_OBJECT_NAME_LEN) return `object_name longer than ${MAX_OBJECT_NAME_LEN} chars`;
  if (typeof o.started_at !== 'string') return 'invalid started_at';
  if (typeof o.ended_at !== 'string') return 'invalid ended_at';
  const s = new Date(o.started_at).getTime();
  const en = new Date(o.ended_at).getTime();
  if (isNaN(s)) return 'invalid started_at';
  if (isNaN(en)) return 'invalid ended_at';
  if (en < s) return 'ended_at before started_at';
  if (en - s > MAX_DURATION_MS) return 'duration exceeds 24 h';
  if (en > now + MAX_FUTURE_SKEW_MS || s > now + MAX_FUTURE_SKEW_MS) return 'timestamp in the future';
  if (s < Date.UTC(2000, 0, 1)) return 'timestamp before 2000';
  for (const k of ['ra', 'dec'] as const) {
    const v = o[k];
    if (v === undefined || v === null) continue;
    if (typeof v !== 'string') return `invalid ${k}`;
    if (v.length > MAX_COORD_LEN) return `${k} longer than ${MAX_COORD_LEN} chars`;
  }
  return null;
}

export function partitionEvents(raw: unknown[], now = Date.now()) {
  const valid: IncomingEvent[] = [];
  const rejected: Rejection[] = [];
  const seen = new Set<string>();
  raw.forEach((e, index) => {
    const reason = validateEvent(e, now);
    const id = e && typeof e === 'object' && typeof (e as Record<string, unknown>).event_id === 'string'
      ? ((e as Record<string, unknown>).event_id as string).slice(0, 64) : null;
    if (reason) { rejected.push({ event_id: id, index, reason }); return; }
    const ev = e as IncomingEvent;
    // Same event_id twice in one batch would make the upsert fail
    // ("cannot affect row a second time"); keep the first.
    if (seen.has(ev.event_id.toLowerCase())) { rejected.push({ event_id: id, index, reason: 'duplicate event_id in batch' }); return; }
    seen.add(ev.event_id.toLowerCase());
    valid.push(ev);
  });
  return { valid, rejected };
}
