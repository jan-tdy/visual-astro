import { describe, expect, it, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { CcdCatalog } from "./CcdCatalog";
import type { CcdTarget } from "./shared";

vi.mock("@/hooks/useI18n", () => ({
  useI18n: () => ({ t: (k: string) => k, lang: "sk-SK", setLang: () => {} }),
}));

vi.mock("@/hooks/useSubscription", () => ({
  useSubscription: () => ({ isPlusActive: true }),
}));

vi.mock("sonner", () => ({
  toast: { success: vi.fn(), error: vi.fn() },
}));

const updateCalls: { id: string; sort_order: number }[] = [];

vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    from: (table: string) => ({
      update: (payload: { sort_order: number }) => ({
        eq: async (_col: string, id: string) => {
          if (table === "ccd_targets") updateCalls.push({ id, sort_order: payload.sort_order });
          return { error: null };
        },
      }),
      insert: () => ({ select: () => ({ single: async () => ({ data: null, error: null }) }) }),
      delete: () => ({ eq: async () => ({ error: null }) }),
    }),
  },
}));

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

const baseProps = {
  loading: false,
  catalogId: "cat1",
  catalogName: "Test",
  isOwnCatalog: true,
  ownCatalogsCount: 1,
  setCatalogId: () => {},
  reloadCatalogs: () => {},
};

/** Drags the row for `fromName` onto the row for `toName` via the drag handle. */
function dragRow(fromName: string, toName: string) {
  const fromRow = screen.getByText(fromName).closest("tr")!;
  const toRow = screen.getByText(toName).closest("tr")!;
  const handle = fromRow.querySelector("[draggable='true']")!;
  const dataTransfer = {
    effectAllowed: "",
    data: {} as Record<string, string>,
    setData(k: string, v: string) {
      this.data[k] = v;
    },
    getData(k: string) {
      return this.data[k] ?? "";
    },
  };
  fireEvent.dragStart(handle, { dataTransfer });
  fireEvent.dragEnter(toRow, { dataTransfer });
  fireEvent.dragOver(toRow, { dataTransfer });
  fireEvent.drop(toRow, { dataTransfer });
}

describe("CcdCatalog drag-handle reorder", () => {
  beforeEach(() => {
    updateCalls.length = 0;
  });

  it("renders a drag handle instead of up/down buttons", () => {
    const targets: CcdTarget[] = [target("t1", "Alpha", "ANDROMEDA", 10)];
    render(<CcdCatalog {...baseProps} targets={targets} reload={vi.fn()} />);

    expect(screen.getAllByTitle("pozor.cat.drag")).toHaveLength(1);
    expect(screen.queryByTitle("pozor.cat.up")).toBeNull();
    expect(screen.queryByTitle("pozor.cat.down")).toBeNull();
  });

  it("moves a target down past a sibling via drag-and-drop", async () => {
    const targets: CcdTarget[] = [
      target("t1", "Alpha", "ANDROMEDA", 10),
      target("t2", "Beta", "BOOTES", 20),
      target("t3", "Gamma", "CYGNUS", 30),
    ];
    const reload = vi.fn();
    render(<CcdCatalog {...baseProps} targets={targets} reload={reload} />);

    dragRow("Alpha", "Beta"); // drop Alpha onto Beta's row
    await waitFor(() => expect(reload).toHaveBeenCalled());

    const byId = Object.fromEntries(updateCalls.map((u) => [u.id, u.sort_order]));
    expect(byId.t1).toBeGreaterThan(byId.t2);
  });

  it("still reorders when every target shares the same sort_order", async () => {
    // Rows that predate per-row ordering (or any two rows that happen to collide) all
    // carry the same sort_order. A plain swap of two equal values is a no-op — the
    // fix must renumber the whole catalog instead, so the drop is never silently lost.
    const targets: CcdTarget[] = [
      target("t1", "Alpha", "ANDROMEDA", 0),
      target("t2", "Beta", "BOOTES", 0),
      target("t3", "Gamma", "CYGNUS", 0),
    ];
    const reload = vi.fn();
    render(<CcdCatalog {...baseProps} targets={targets} reload={reload} />);

    dragRow("Gamma", "Alpha"); // drop Gamma to the front, ahead of Alpha
    await waitFor(() => expect(reload).toHaveBeenCalled());

    expect(updateCalls.length).toBeGreaterThan(0);
    const byId = Object.fromEntries(updateCalls.map((u) => [u.id, u.sort_order]));
    expect(byId.t3).toBeLessThan(byId.t1);
    // every touched row must end up with a distinct value
    expect(new Set(Object.values(byId)).size).toBe(Object.values(byId).length);
  });

  it("under an active search filter, drops next to the visible neighbor rather than a hidden one", async () => {
    // t2 doesn't match the filter below, so it's hidden. Reordering must not touch it.
    const targets: CcdTarget[] = [
      target("t1", "Alpha", "ANDROMEDA", 10, "keep"),
      target("t2", "Beta", "BOOTES", 20, "skip"),
      target("t3", "Gamma", "CYGNUS", 30, "keep"),
    ];
    const reload = vi.fn();
    render(<CcdCatalog {...baseProps} targets={targets} reload={reload} />);

    fireEvent.change(screen.getByPlaceholderText("pozor.search"), { target: { value: "keep" } });
    expect(screen.getAllByTitle("pozor.cat.drag")).toHaveLength(2);

    dragRow("Alpha", "Gamma"); // drop Alpha past Gamma
    await waitFor(() => expect(reload).toHaveBeenCalled());

    const touchedIds = updateCalls.map((u) => u.id).sort();
    expect(touchedIds).toEqual(["t1", "t3"]); // t2 (hidden) must be untouched

    const byId = Object.fromEntries(updateCalls.map((u) => [u.id, u.sort_order]));
    expect(byId.t1).toBeGreaterThan(byId.t3);
  });

  it("does nothing when dropped on itself", async () => {
    const targets: CcdTarget[] = [
      target("t1", "Alpha", "ANDROMEDA", 10),
      target("t2", "Beta", "BOOTES", 20),
    ];
    const reload = vi.fn();
    render(<CcdCatalog {...baseProps} targets={targets} reload={reload} />);

    dragRow("Alpha", "Alpha");
    await new Promise((r) => setTimeout(r, 0));

    expect(updateCalls).toHaveLength(0);
    expect(reload).not.toHaveBeenCalled();
  });

  it("disables the drag handle on a shared (not-owned) catalog", () => {
    const targets: CcdTarget[] = [target("t1", "Alpha", "ANDROMEDA", 10)];
    const { container } = render(
      <CcdCatalog {...baseProps} targets={targets} reload={vi.fn()} isOwnCatalog={false} />,
    );

    const handle = container.querySelector("[draggable]");
    expect(handle?.getAttribute("draggable")).toBe("false");
  });
});
