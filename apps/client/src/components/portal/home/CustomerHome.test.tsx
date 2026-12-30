import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, cleanup, fireEvent } from "@testing-library/react";

vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
  useLinkStatus: () => ({ pending: false }),
}));
const home = vi.hoisted(() => ({ fn: vi.fn() }));
const caps = vi.hoisted(() => ({ fn: vi.fn() }));
vi.mock("@/lib/portal-home", async (orig) => ({ ...(await orig<typeof import("@/lib/portal-home")>()), getCustomerHome: () => home.fn() }));
vi.mock("@/lib/assistant", async (orig) => ({ ...(await orig<typeof import("@/lib/assistant")>()), getAiCapabilities: () => caps.fn() }));

import CustomerHome from "./CustomerHome";

const NOW = new Date("2026-12-18T03:00:00Z");
const data = {
  first_name: "Budi",
  running: [
    { id: 11, ticket_number: "TCK-11", subject: "Koneksi putus", stage: "dikerjakan", last_actor_name: "Andi Engineer", last_actor_side: "viriya", last_activity_at: "2026-12-18T02:35:00Z" },
    { id: 12, ticket_number: "TCK-12", subject: "Login error", stage: "diterima", last_actor_name: null, last_actor_side: null, last_activity_at: "2026-12-18T02:48:00Z" },
  ],
  running_count: 2,
  done_this_month: 12,
  avg_first_response_minutes: 90,
  articles: [{ id: 1, title: "Reset password user database", slug: "reset" }],
};

beforeEach(() => {
  home.fn.mockReset().mockResolvedValue(data);
  caps.fn.mockReset().mockResolvedValue({ assistant: true, draft: false, summary: false, topics: false });
});
afterEach(() => cleanup());

describe("CustomerHome", () => {
  it("sapaan, tiket berjalan dengan jalur status, dan kolom kanan", async () => {
    render(<CustomerHome now={NOW} />);

    expect(await screen.findByRole("heading", { name: "Halo, Budi." })).toBeTruthy();
    expect(screen.getAllByRole("heading", { level: 1 }).map((h) => h.className.includes("sm:text-[40px]"))).toEqual([true]);
    expect(screen.getByText("Koneksi putus")).toBeTruthy();
    expect(screen.getByText(/Andi Engineer membalas 25 menit lalu/)).toBeTruthy();
    expect(screen.getByText(/Dibuat 12 menit lalu, menunggu engineer/)).toBeTruthy();
    expect(screen.getAllByRole("img", { name: /^Status:/ }).length).toBe(2);
    const detail = screen.getAllByRole("link", { name: "Detail tiket" });
    expect(detail[0].getAttribute("href")).toBe("/portal/tickets/11");
    expect(screen.getByText("1j 30m")).toBeTruthy();
    expect(screen.getByText(/12 tiket selesai bulan ini/)).toBeTruthy();
    expect(screen.getByText("Reset password user database")).toBeTruthy();
    expect(document.body.textContent).not.toMatch(/SLA|Menunggu Anda/);
  });

  it("AI nyala: kotak Tanya Sala membuka panel Sala", async () => {
    const opened = vi.fn();
    window.addEventListener("kosalla:open-sala", opened);
    render(<CustomerHome now={NOW} />);

    expect(await screen.findByText(/Ada kendala apa hari ini\?/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Tanya Sala" }));
    expect(opened).toHaveBeenCalled();
    expect(opened.mock.calls[0][0].detail).toEqual({ question: "" });
    window.removeEventListener("kosalla:open-sala", opened);
  });

  it("AI mati: tanpa kotak Sala, tetap ada Buat tiket", async () => {
    caps.fn.mockResolvedValue({ assistant: false, draft: false, summary: false, topics: false });
    render(<CustomerHome now={NOW} />);

    await screen.findByText("Koneksi putus");
    expect(document.body.textContent).not.toContain("Sala");
    expect(screen.queryByRole("textbox")).toBeNull();
    expect(screen.getByRole("heading", { name: "Ada kendala? Laporkan ke engineer kami" })).toBeTruthy();
    expect(screen.getByRole("link", { name: "Buat tiket" }).getAttribute("href")).toBe("/portal/tickets/new");
  });

  it("organisasi tanpa tiket", async () => {
    home.fn.mockResolvedValue({ ...data, running: [], running_count: 0, done_this_month: 0, avg_first_response_minutes: null, articles: [] });
    render(<CustomerHome now={NOW} />);

    expect(await screen.findByText("Belum ada tiket yang berjalan.")).toBeTruthy();
    expect(screen.getByText("–")).toBeTruthy();
  });

  it("pertanyaan bisa ditulis langsung di beranda dan diteruskan ke Sala", async () => {
    const opened = vi.fn();
    window.addEventListener("kosalla:open-sala", opened);
    render(<CustomerHome now={NOW} />);

    const box = (await screen.findByLabelText("Ada kendala apa hari ini?")) as HTMLInputElement;
    fireEvent.change(box, { target: { value: "  DB lambat " } });
    fireEvent.submit(box.form!);

    expect(opened.mock.calls[0][0].detail).toEqual({ question: "DB lambat" });
    expect(box.value).toBe("");
    window.removeEventListener("kosalla:open-sala", opened);
  });
});
