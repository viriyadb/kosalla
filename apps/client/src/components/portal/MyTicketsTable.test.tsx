import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, cleanup, within } from "@testing-library/react";
import MyTicketsTable from "./MyTicketsTable";
import type { MyTicket } from "@/lib/my-tickets";

vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

afterEach(() => cleanup());

const rows: MyTicket[] = [
  { id: 7, ticket_number: "TCK-1", subject: "Query lambat", priority: "high", status: "open", organization: "PT Sinar Logistik", waiting_since: "2026-11-30T03:00:00Z", last_public_from: "customer" },
  { id: 3, ticket_number: "TCK-2", subject: "Backup gagal", priority: "normal", status: "open", organization: "CV Mitra Agro", waiting_since: "2026-11-28T03:00:00Z", last_public_from: null },
];

describe("MyTicketsTable", () => {
  it("keeps the server order and links each ticket to its detail", () => {
    render(<MyTicketsTable rows={rows} now={new Date("2026-12-01T03:00:00Z")} />);

    const body = screen.getAllByRole("row").slice(1);
    expect(within(body[0]).getByText("Query lambat").closest("a")?.getAttribute("href")).toBe("/portal/tickets/7");
    expect(within(body[0]).getByText("1 hari")).toBeTruthy();
    expect(within(body[0]).getByText("Customer")).toBeTruthy();
    expect(within(body[1]).getByText("Backup gagal")).toBeTruthy();
    expect(within(body[1]).getByText("3 hari")).toBeTruthy();
    expect(within(body[1]).getByText("Belum ada balasan")).toBeTruthy();
  });

  it("shows an empty state", () => {
    render(<MyTicketsTable rows={[]} />);
    expect(screen.getByText("Tidak ada tiket aktif yang Anda pegang.")).toBeTruthy();
  });
});
