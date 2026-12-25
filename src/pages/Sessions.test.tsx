import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import Sessions from "./Sessions";

const mocks = vi.hoisted(() => ({
  user: { id: "user-1" },
  navigate: vi.fn(),
  toastError: vi.fn(),
  create: vi.fn(),
  template: vi.fn(),
  inactive: vi.fn(),
  insertRows: vi.fn(),
  deleteSession: vi.fn(),
  list: vi.fn(),
  translate: vi.fn(),
}));

vi.mock("react-router-dom", () => ({
  useNavigate: () => mocks.navigate,
  Link: ({ children, to }: { children: React.ReactNode; to: string }) => <a href={to}>{children}</a>,
}));
vi.mock("@/hooks/useAuth", () => ({ useAuth: () => ({ user: mocks.user }) }));
vi.mock("@/hooks/useI18n", () => ({ useI18n: () => ({ t: mocks.translate, lang: "en" }) }));
vi.mock("@/hooks/usePrefs", () => ({ getPrefs: () => ({ compLabelThreshold: 0 }) }));
vi.mock("@/components/app/AppShell", () => ({ AppShell: ({ children }: { children: React.ReactNode }) => <div>{children}</div> }));
vi.mock("lucide-react", () => ({
  Loader2: () => null, Plus: () => null, Trash2: () => null, Copy: () => null,
  Star: () => null, StarOff: () => null,
}));
vi.mock("@/components/ui/button", () => ({
  Button: ({ children, onClick, ...props }: React.ButtonHTMLAttributes<HTMLButtonElement>) => <button onClick={onClick} {...props}>{children}</button>,
}));
vi.mock("@/components/ui/card", () => ({
  Card: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}));
vi.mock("@/components/ui/alert-dialog", () => ({
  AlertDialog: () => null, AlertDialogAction: () => null, AlertDialogCancel: () => null,
  AlertDialogContent: () => null, AlertDialogDescription: () => null,
  AlertDialogFooter: () => null, AlertDialogHeader: () => null,
  AlertDialogTitle: () => null, AlertDialogTrigger: () => null,
}));
vi.mock("sonner", () => ({ toast: { error: mocks.toastError, success: vi.fn() } }));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    from: (table: string) => {
      if (table === "sessions") return {
        select: () => ({ order: () => mocks.list() }),
        insert: (value: unknown) => ({ select: () => ({ single: () => mocks.create(value) }) }),
        delete: () => ({ eq: (_key: string, id: string) => mocks.deleteSession(id) }),
      };
      if (table === "stars") return {
        select: (fields: string) => fields === "id, name"
          ? Promise.resolve({ data: [], error: null })
          : { eq: () => mocks.inactive() },
      };
      if (table === "observations") return {
        select: (fields: string) => ({ eq: async () => {
          const result = await mocks.template();
          if (!result.data) return result;
          const keys = fields.split(",").map((key) => key.trim());
          return { ...result, data: result.data.map((row: Record<string, unknown>) =>
            Object.fromEntries(keys.map((key) => [key, row[key]]))) };
        } }),
        insert: (rows: unknown) => mocks.insertRows(rows),
      };
      throw new Error(`Unexpected table ${table}`);
    },
  },
}));

const observation = (star_id: string) => ({
  star_id, a: 1, pasos_a: 2, pasos_b: 3, b: 4, limit_value: null, ut_time: "21:00", note: "old",
});

async function clickCreate(button = "sessions.newFromLast") {
  render(<Sessions />);
  await screen.findByText("Night", { exact: false });
  fireEvent.click(screen.getByRole("button", { name: button }));
}

beforeEach(() => {
  vi.resetAllMocks();
  mocks.translate.mockImplementation((key: string) => key);
  mocks.list.mockResolvedValue({ data: [
    { id: "template", name: "Night", observed_at_utc: "2026-12-01T00:00:00Z", jd: null, is_favorite: true, observations: [] },
  ], error: null });
  mocks.create.mockResolvedValue({ data: { id: "new" }, error: null });
  mocks.template.mockResolvedValue({ data: [observation("active"), observation("inactive")], error: null });
  mocks.inactive.mockResolvedValue({ data: [{ id: "inactive" }], error: null });
  mocks.insertRows.mockResolvedValue({ error: null });
  mocks.deleteSession.mockResolvedValue({ error: null });
});

describe("creating a session from a template", () => {
  it.each(["template", "inactive"] as const)("does not create a session if the %s read fails", async (query) => {
    mocks[query].mockResolvedValue({ data: null, error: { message: "read failed" } });
    await clickCreate();
    await waitFor(() => expect(mocks.toastError).toHaveBeenCalled());
    expect(mocks.create).not.toHaveBeenCalled();
    expect(mocks.insertRows).not.toHaveBeenCalled();
    expect(mocks.navigate).not.toHaveBeenCalled();
  });

  it.each(["returned", "rejected"] as const)("preserves the new session when a batch is %s", async (failure) => {
    mocks.template.mockResolvedValue({ data: Array.from({ length: 201 }, (_, i) => observation(`star-${i}`)), error: null });
    mocks.insertRows.mockResolvedValueOnce({ error: null });
    if (failure === "returned") mocks.insertRows.mockResolvedValueOnce({ error: { message: "insert failed" } });
    else mocks.insertRows.mockRejectedValueOnce(new Error("offline"));
    await clickCreate();
    await waitFor(() => expect(mocks.toastError).toHaveBeenCalledWith(
      "sessions.copyIncomplete",
      expect.objectContaining({ action: expect.objectContaining({ label: "sessions.openIncomplete", onClick: expect.any(Function) }) }),
    ));
    expect(mocks.translate).toHaveBeenCalledWith("sessions.copyIncomplete", { confirmed: 100, total: 201 });
    expect(mocks.insertRows).toHaveBeenCalledTimes(2);
    expect(mocks.deleteSession).not.toHaveBeenCalled();
    expect(mocks.navigate).not.toHaveBeenCalled();
    await waitFor(() => expect(mocks.list).toHaveBeenCalledTimes(2));
  });

  it("keeps the recovery action available if refreshing the list fails", async () => {
    mocks.insertRows.mockRejectedValue(new Error("offline"));
    mocks.list.mockResolvedValueOnce({ data: [
      { id: "template", name: "Night", observed_at_utc: "2026-12-01T00:00:00Z", jd: null, is_favorite: true, observations: [] },
    ], error: null }).mockRejectedValueOnce(new Error("offline"));
    await clickCreate("sessions.newFromFavorite");
    await waitFor(() => expect(mocks.toastError).toHaveBeenCalledWith(
      "sessions.copyIncomplete",
      expect.objectContaining({ action: expect.objectContaining({ label: "sessions.openIncomplete" }) }),
    ));
    expect(mocks.deleteSession).not.toHaveBeenCalled();
    expect(mocks.navigate).not.toHaveBeenCalled();
    const options = mocks.toastError.mock.calls[0]?.[1] as { action: { onClick: () => void } };
    options.action.onClick();
    expect(mocks.navigate).toHaveBeenCalledWith("/session/new");
  });

  it("handles a rejected template read without creating a session", async () => {
    mocks.template.mockRejectedValue(new Error("offline"));
    await clickCreate();
    await waitFor(() => expect(mocks.toastError).toHaveBeenCalled());
    expect(mocks.create).not.toHaveBeenCalled();
    expect(mocks.navigate).not.toHaveBeenCalled();
  });

  it("copies all batches when creating from a favorite", async () => {
    mocks.template.mockResolvedValue({ data: Array.from({ length: 201 }, (_, i) => observation(`star-${i}`)), error: null });
    await clickCreate("sessions.newFromFavorite");
    await waitFor(() => expect(mocks.navigate).toHaveBeenCalledWith("/session/new"));
    expect(mocks.insertRows.mock.calls.map(([rows]) => (rows as unknown[]).length)).toEqual([100, 100, 1]);
    expect(mocks.deleteSession).not.toHaveBeenCalled();
  });

  it("creates an empty session without reading a template", async () => {
    await clickCreate("sessions.empty");
    await waitFor(() => expect(mocks.navigate).toHaveBeenCalledWith("/session/new"));
    expect(mocks.template).not.toHaveBeenCalled();
    expect(mocks.inactive).not.toHaveBeenCalled();
    expect(mocks.insertRows).not.toHaveBeenCalled();
  });

  it("preserves the indices of repeated observations for the same star", async () => {
    mocks.template.mockResolvedValue({ data: [
      { ...observation("active"), row_index: 0 },
      { ...observation("active"), row_index: 1 },
    ], error: null });
    await clickCreate();
    await waitFor(() => expect(mocks.navigate).toHaveBeenCalledWith("/session/new"));
    expect(mocks.insertRows).toHaveBeenCalledWith([
      expect.objectContaining({ star_id: "active", row_index: 0 }),
      expect.objectContaining({ star_id: "active", row_index: 1 }),
    ]);
  });

  it("copies only active stars with observation-specific fields cleared", async () => {
    await clickCreate();
    await waitFor(() => expect(mocks.navigate).toHaveBeenCalledWith("/session/new"));
    expect(mocks.insertRows).toHaveBeenCalledWith([
      expect.objectContaining({ star_id: "active", session_id: "new", user_id: "user-1", ut_time: null, note: null }),
    ]);
    expect(mocks.deleteSession).not.toHaveBeenCalled();
    expect(mocks.toastError).not.toHaveBeenCalled();
  });
});
