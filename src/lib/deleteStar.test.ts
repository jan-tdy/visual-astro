import { describe, expect, it, vi } from "vitest";
import { deleteStarIfUnobserved } from "./deleteStar";

const client = (result: { data: unknown; error: { message: string } | null }) => {
  const rpc = vi.fn().mockResolvedValue(result);
  return { rpc, c: { rpc } as never };
};

describe("deleteStarIfUnobserved", () => {
  it("reports deleted when the RPC returns the id", async () => {
    const { rpc, c } = client({ data: ["s1"], error: null });
    expect(await deleteStarIfUnobserved(c, "s1")).toBe("deleted");
    expect(rpc).toHaveBeenCalledWith("delete_unobserved_stars", { p_star_ids: ["s1"] });
  });

  it("reports has_observations when the RPC keeps the star (empty list, no error)", async () => {
    const { c } = client({ data: [], error: null });
    expect(await deleteStarIfUnobserved(c, "s1")).toBe("has_observations");
  });

  it("surfaces RPC errors", async () => {
    const { c } = client({ data: null, error: { message: "boom" } });
    expect(await deleteStarIfUnobserved(c, "s1")).toEqual({ error: "boom" });
  });
});
