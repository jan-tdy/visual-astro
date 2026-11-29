import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { CcdCatalog } from "./CcdCatalog";
import type { CcdTarget } from "./shared";

// The reordering math (sort_order renumbering, hidden-neighbor handling, self-drop,
// duplicate sort_order self-healing) is unit-tested directly in shared.test.ts via
// computeReorder — it's a pure function, so that's more reliable than driving dnd-kit's
// pointer/keyboard sensors through jsdom. These tests just cover what the component
// renders: the drag handle, and that it's disabled on a shared (not-owned) catalog.

vi.mock("@/hooks/useI18n", () => ({
  useI18n: () => ({ t: (k: string) => k, lang: "sk-SK", setLang: () => {} }),
}));

vi.mock("@/hooks/useSubscription", () => ({
  useSubscription: () => ({ isPlusActive: true }),
}));

vi.mock("sonner", () => ({
  toast: { success: vi.fn(), error: vi.fn() },
}));

vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    from: () => ({
      update: () => ({ eq: async () => ({ error: null }) }),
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

describe("CcdCatalog drag handle", () => {
  it("renders a drag handle per row instead of up/down buttons", () => {
    const targets: CcdTarget[] = [
      target("t1", "Alpha", "ANDROMEDA", 10),
      target("t2", "Beta", "BOOTES", 20),
    ];
    render(<CcdCatalog {...baseProps} targets={targets} reload={vi.fn()} />);

    expect(screen.getAllByTitle("pozor.cat.drag")).toHaveLength(2);
    expect(screen.queryByTitle("pozor.cat.up")).toBeNull();
    expect(screen.queryByTitle("pozor.cat.down")).toBeNull();
  });

  it("respects an active search filter", () => {
    const targets: CcdTarget[] = [
      target("t1", "Alpha", "ANDROMEDA", 10, "keep"),
      target("t2", "Beta", "BOOTES", 20, "skip"),
    ];
    render(<CcdCatalog {...baseProps} targets={targets} reload={vi.fn()} />);

    fireEvent.change(screen.getByPlaceholderText("pozor.search"), { target: { value: "keep" } });
    expect(screen.getAllByTitle("pozor.cat.drag")).toHaveLength(1);
  });

  it("marks the drag handle disabled on a shared (not-owned) catalog", () => {
    const targets: CcdTarget[] = [target("t1", "Alpha", "ANDROMEDA", 10)];
    const { container } = render(
      <CcdCatalog {...baseProps} targets={targets} reload={vi.fn()} isOwnCatalog={false} />,
    );

    // The Edit/Delete buttons share the same title, so narrow to the drag handle itself.
    const dragHandle = Array.from(container.querySelectorAll("[aria-disabled]")).find(
      (el) => el.getAttribute("title") === "pozor.catalog.sharedHint",
    );
    expect(dragHandle?.getAttribute("aria-disabled")).toBe("true");
  });
});
