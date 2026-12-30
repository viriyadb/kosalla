import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, cleanup, fireEvent } from "@testing-library/react";
import type { MyTicket, MyTicketLists } from "@/lib/my-tickets";

vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
  useLinkStatus: () => ({ pending: false }),
}));
const lists = vi.hoisted(() => ({ value: null as MyTicketLists | null }));
vi.mock("@/lib/my-tickets", async (orig) => ({
  ...(await orig<typeof import("@/lib/my-tickets")>()),
  getMyTickets: () => Promise.resolve(lists.value),
}));

import MyTicketsPage from "./page";

const t = (id: number, extra: Partial<MyTicket> = {}): MyTicket => ({
  id,
  ticket_number: `TCK-${id}`,
  subject: `Tiket ${id}`,
  priority: "normal",
  status: "open",
  organization: "PT Uji",
  waiting_since: null,
  last_public_from: null,
  sla: null,
  ...extra,
});

beforeEach(() => {
  lists.value = {
    held: [
      t(1, { priority: "high", sla: { side: "viriya", minutes_left: -15, late: true } }),
      t(2, { sla: { side: "viriya", minutes_left: 40, late: false }, waiting_since: "2020-01-01T00:00:00Z", last_public_from: "customer" }),
      t(3, { is_internal: true }),
    ],
    mentioned: [t(4)],
    awaitingDistribution: null,
  };
});
afterEach(() => cleanup());

const stat = (label: string) => screen.getByText(label).closest("div") as HTMLElement;

describe("/portal/my-tickets", () => {
  it("judul, tab dengan jumlah, dan angka ringkas", async () => {
    render(<MyTicketsPage />);

    expect(await screen.findByText("Tiket 1")).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Tiket Saya" })).toBeTruthy();
    expect(screen.getAllByRole("heading", { level: 1 }).map((h) => h.className.includes("sm:text-[40px]"))).toEqual([true]);
    expect(screen.getByRole("tab", { name: "Dipegang 3" }).getAttribute("aria-selected")).toBe("true");
    expect(screen.getByRole("tab", { name: "Disebut di tiket 1" })).toBeTruthy();
    expect(stat("dipegang").textContent).toContain("3");
    expect(stat("lewat SLA").textContent).toContain("1");
    expect(stat("prioritas tinggi").textContent).toContain("1");
    // Revisi pasca-E2E B14: hanya giliran Viriya yang menunggu lebih dari sehari.
    expect(stat("menunggu balasan Anda > 1 hari").textContent).toContain("1");
    expect(stat("disebut di tiket").textContent).toContain("1");
    expect(screen.getByText("Lewat 15 mnt")).toBeTruthy();
    expect(screen.queryByText(/menunggu distribusi/i)).toBeNull();
  });

  it("tab Disebut menampilkan daftar tiket yang menyebut", async () => {
    render(<MyTicketsPage />);
    await screen.findByText("Tiket 1");

    fireEvent.click(screen.getByRole("tab", { name: "Disebut di tiket 1" }));

    expect(screen.getByText("Tiket 4")).toBeTruthy();
    expect(screen.queryByText("Tiket 1")).toBeNull();
  });

  it("PM: kartu Distribusi berisi jumlah dan tautan", async () => {
    lists.value = { ...lists.value!, awaitingDistribution: { count: 2, oldest: null } };
    render(<MyTicketsPage />);
    await screen.findByText("Tiket 1");

    expect(stat("menunggu distribusi").textContent).toContain("2");
    expect(screen.getAllByRole("link", { name: /Distribusi Tiket/ })[0].getAttribute("href")).toBe("/portal/distribution");
  });
});
