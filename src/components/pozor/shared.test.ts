import { describe, expect, it } from "vitest";
import { computeReorder, type CcdTarget } from "./shared";

const target = (
  id: string,
  name: string,
  constellation: string,
  sort_order: number,
  filters: string | null = null,
): CcdTarget => ({
  id,
  catalog_id: "cat1",
  name,
  constellation,
  ra_hours: 1,
  dec_deg: 1,
  epoch_jd: null,
  period_days: null,
  filters,
  notes: null,
  sort_order,
});

describe("computeReorder", () => {
  it("moves a target down past a sibling", () => {
    const full = [
      target("t1", "Alpha", "ANDROMEDA", 10),
      target("t2", "Beta", "BOOTES", 20),
      target("t3", "Gamma", "CYGNUS", 30),
    ];
    const updates = computeReorder(full, full, "t1", "t2");

    const byId = Object.fromEntries(updates.map((u) => [u.id, u.sort_order]));
    expect(byId.t1).toBeGreaterThan(byId.t2);
  });

  it("still reorders when every target shares the same sort_order", () => {
    // Rows that predate per-row ordering (or any two rows that happen to collide) all
    // carry the same sort_order. A plain swap of two equal values is a no-op — the fix
    // must renumber the whole catalog instead, so the drop is never silently lost.
    const full = [
      target("t1", "Alpha", "ANDROMEDA", 0),
      target("t2", "Beta", "BOOTES", 0),
      target("t3", "Gamma", "CYGNUS", 0),
    ];
    const updates = computeReorder(full, full, "t3", "t1"); // drop Gamma ahead of Alpha

    expect(updates.length).toBeGreaterThan(0);
    const byId = Object.fromEntries(updates.map((u) => [u.id, u.sort_order]));
    expect(byId.t3).toBeLessThan(byId.t1);
    // every touched row must end up with a distinct value
    expect(new Set(Object.values(byId)).size).toBe(Object.values(byId).length);
  });

  it("under an active search filter, ignores a hidden neighbor", () => {
    // t2 doesn't match the filter, so it's hidden from `filtered`. Reordering must not
    // touch it, and must reorder relative to the *visible* neighbor only.
    const full = [
      target("t1", "Alpha", "ANDROMEDA", 10, "keep"),
      target("t2", "Beta", "BOOTES", 20, "skip"),
      target("t3", "Gamma", "CYGNUS", 30, "keep"),
    ];
    const filtered = full.filter((t) => t.filters === "keep");
    const updates = computeReorder(full, filtered, "t1", "t3"); // drop Alpha past Gamma

    const touchedIds = updates.map((u) => u.id).sort();
    expect(touchedIds).toEqual(["t1", "t3"]); // t2 (hidden) must be untouched

    const byId = Object.fromEntries(updates.map((u) => [u.id, u.sort_order]));
    expect(byId.t1).toBeGreaterThan(byId.t3);
  });

  it("does nothing when dropped on itself", () => {
    const full = [target("t1", "Alpha", "ANDROMEDA", 10), target("t2", "Beta", "BOOTES", 20)];
    expect(computeReorder(full, full, "t1", "t1")).toEqual([]);
  });

  it("does nothing for an id that isn't in the filtered list", () => {
    const full = [target("t1", "Alpha", "ANDROMEDA", 10), target("t2", "Beta", "BOOTES", 20)];
    expect(computeReorder(full, full, "t1", "missing")).toEqual([]);
    expect(computeReorder(full, full, "missing", "t1")).toEqual([]);
  });
});
