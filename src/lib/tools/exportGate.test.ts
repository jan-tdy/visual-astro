import { describe, expect, it } from "vitest";
import { exportGate } from "./exportGate";

describe("exportGate", () => {
  it("enables export when everything is filled in", () => {
    const g = exportGate({ rowCount: 3, starCodeMissing: false, obsCodeMissing: false });
    expect(g.reasons).toEqual([]);
    expect(g.isDisabled(false)).toBe(false);
  });

  it("reports every missing code and allows override", () => {
    const g = exportGate({ rowCount: 3, starCodeMissing: true, obsCodeMissing: true });
    expect(g.reasons).toEqual(["noStarCode", "noObsCode"]);
    expect(g.canOverride).toBe(true);
    expect(g.isDisabled(false)).toBe(true);
    expect(g.isDisabled(true)).toBe(false);
  });

  it("never allows override when there is nothing to export", () => {
    const g = exportGate({ rowCount: 0, starCodeMissing: true });
    expect(g.reasons).toEqual(["noRows", "noStarCode"]);
    expect(g.canOverride).toBe(false);
    expect(g.isDisabled(true)).toBe(true);
  });
});
