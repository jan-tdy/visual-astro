import { describe, it, expect } from "vitest";
import { partitionEvents, validateEvent, MAX_OBJECT_NAME_LEN } from "../../supabase/functions/telescope-ingest/validate";

const NOW = Date.parse("2026-12-19T12:00:00Z");
const ev = (o: Record<string, unknown> = {}) => ({
  event_id: "11111111-1111-4111-8111-111111111111",
  object_name: "M31",
  started_at: "2026-12-19T10:00:00Z",
  ended_at: "2026-12-19T10:30:00Z",
  ra: "00h42m", dec: "+41d16m",
  ...o,
});

describe("telescope-ingest validation", () => {
  it("accepts a legit event", () => expect(validateEvent(ev(), NOW)).toBeNull());
  it("rejects long object_name", () =>
    expect(validateEvent(ev({ object_name: "x".repeat(MAX_OBJECT_NAME_LEN + 1) }), NOW)).toMatch(/object_name/));
  it("rejects long ra", () => expect(validateEvent(ev({ ra: "1".repeat(100) }), NOW)).toMatch(/ra/));
  it("rejects future and absurd durations", () => {
    expect(validateEvent(ev({ started_at: "9999-01-01T00:00:00Z", ended_at: "9999-01-01T01:00:00Z" }), NOW)).toMatch(/future/);
    expect(validateEvent(ev({ started_at: "2026-12-10T00:00:00Z" }), NOW)).toMatch(/duration/);
  });
  it("partitions with reasons and drops in-batch duplicates", () => {
    const { valid, rejected } = partitionEvents([ev(), ev({ event_id: "nope" }), ev(), 5], NOW);
    expect(valid).toHaveLength(1);
    expect(rejected.map((r) => r.index)).toEqual([1, 2, 3]);
    expect(rejected[1].reason).toMatch(/duplicate/);
  });
});
