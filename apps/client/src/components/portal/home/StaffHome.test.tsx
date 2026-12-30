import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";

vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
  useLinkStatus: () => ({ pending: false }),
}));
vi.mock("@/components/ai-topics/TopTopicsCard", () => ({ default: () => <div>Kartu topik</div> }));
const home = vi.hoisted(() => ({ fn: vi.fn() }));
vi.mock("@/lib/portal-home", async (orig) => ({ ...(await orig<typeof import("@/lib/portal-home")>()), getStaffHome: () => home.fn() }));

import StaffHome from "./StaffHome";

const data = {
  first_name: "Andi",
  urgent: [
    { id: 21, ticket_number: "TCK-21", subject: "Error login oracle", organization: "PT Uji Gelombang", stage: "diterima", last_actor_name: null, last_actor_side: null, last_activity_at: "2026-12-18T02:00:00Z", sla: { side: "viriya", minutes_left: -35, late: true } },
    { id: 22, ticket_number: "TCK-22", subject: "Gudang lambat", organization: "PT Kontrak Segera", stage: "dikerjakan", last_actor_name: "Budi", last_actor_side: "customer", last_activity_at: "2026-12-18T02:48:00Z", sla: { side: "viriya", minutes_left: 12, late: false } },
  ],
  waiting_count: 6,
  late_count: 1,
  open_count: 14,
  closed_this_week: 8,
  avg_first_response_minutes: 91,
  target_minutes: 240,
};

beforeEach(() => home.fn.mockReset().mockResolvedValue(data));
afterEach(() => cleanup());

describe("StaffHome", () => {
  it("sapaan sesuai jam WIB, paling mendesak, dan angka", async () => {
    render(<StaffHome now={new Date("2026-12-18T06:00:00Z")} />);

    expect(await screen.findByRole("heading", { name: "Selamat siang, Andi." })).toBeTruthy();
    expect(screen.getAllByRole("heading", { level: 1 }).map((h) => h.className.includes("sm:text-[40px]"))).toEqual([true]);
    expect(screen.getByText(/6 tiket menunggu balasan tim\. 1 sudah lewat SLA/)).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Paling mendesak" })).toBeTruthy();
    expect(screen.getByText("Lewat 35 mnt")).toBeTruthy();
    expect(screen.getByText("12 mnt lagi")).toBeTruthy();
    expect(screen.getByText(/PT Uji Gelombang · TCK-21/)).toBeTruthy();
    const tracks = screen.getAllByRole("img", { name: /^Status:/ });
    expect(tracks[0].getAttribute("data-tone")).toBe("late");
    expect(tracks[1].getAttribute("data-tone")).toBe("petrol");
    expect(screen.getByText("14")).toBeTruthy();
    expect(screen.getByText("1j 31m")).toBeTruthy();
    expect(screen.getByText(/target 4 jam/)).toBeTruthy();
    expect(screen.getByText("Kartu topik")).toBeTruthy();
  });

  it("rata-rata panjang dalam hari; target jam kerja tidak diubah menjadi hari kalender", async () => {
    // 1.530 menit = 3 hari kerja @ 8 jam 30 menit, bukan "1 hari 1 jam".
    home.fn.mockResolvedValue({ ...data, avg_first_response_minutes: 17219, target_minutes: 1530 });
    render(<StaffHome now={new Date("2026-12-18T06:00:00Z")} />);

    expect(await screen.findByText("11 hari 22 jam")).toBeTruthy();
    expect(screen.getByText(/target 25 jam 30 menit/)).toBeTruthy();
  });

  it("sapaan pagi dan malam", async () => {
    render(<StaffHome now={new Date("2026-12-18T01:00:00Z")} />);
    expect(await screen.findByRole("heading", { name: "Selamat pagi, Andi." })).toBeTruthy();
    cleanup();
    render(<StaffHome now={new Date("2026-12-18T13:00:00Z")} />);
    expect(await screen.findByRole("heading", { name: "Selamat malam, Andi." })).toBeTruthy();
  });

  it("tanpa tiket mendesak", async () => {
    home.fn.mockResolvedValue({ ...data, urgent: [], waiting_count: 0, late_count: 0 });
    render(<StaffHome now={new Date("2026-12-18T06:00:00Z")} />);
    expect(await screen.findByText("Tidak ada tiket yang menunggu tim Anda.")).toBeTruthy();
  });
});
