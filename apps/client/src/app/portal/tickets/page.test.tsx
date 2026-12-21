import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";

const session = vi.hoisted(() => ({ value: { loading: false, user: { master_role_id: 3 } as { master_role_id: number } | null } }));
vi.mock("@/hooks/useClientSession", () => ({ useClientSession: () => session.value }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock("@/components/portal/tickets/CustomerTicketList", () => ({ default: () => <p>daftar customer</p> }));
vi.mock("@/components/portal/ReportPdfDialog", () => ({ ReportPdfDialog: () => null }));
vi.mock("@/lib/api", () => ({ apiFetch: vi.fn().mockResolvedValue({ data: [], last_page: 1, user: { master_role_id: 2 } }) }));

import TicketHistoryPage from "./page";

beforeEach(() => {
  session.value = { loading: false, user: { master_role_id: 3 } };
});
afterEach(() => cleanup());

describe("/portal/tickets", () => {
  it("customer melihat Tiket saya gaya baru", () => {
    render(<TicketHistoryPage />);
    expect(screen.getByText("daftar customer")).toBeTruthy();
  });

  it("staf tetap melihat daftar tiket lama", async () => {
    session.value = { loading: false, user: { master_role_id: 2 } };
    render(<TicketHistoryPage />);
    expect(screen.queryByText("daftar customer")).toBeNull();
    expect(await screen.findByPlaceholderText("Search by Ticket #, Subject...")).toBeTruthy();
  });
});
