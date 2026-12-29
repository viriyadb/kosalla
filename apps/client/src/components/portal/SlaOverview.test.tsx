import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";

vi.mock("@/lib/sla", async (orig) => ({
  ...(await orig<typeof import("@/lib/sla")>()),
  getSlaSettings: vi.fn(),
  getSlaOverdue: vi.fn(),
  getSlaAssessment: vi.fn(),
}));
vi.mock("@/components/portal/SlaSettingsForm", () => ({ default: () => <p>formulir target</p> }));

import { getSlaAssessment, getSlaOverdue, getSlaSettings, type SlaSettings } from "@/lib/sla";
import SlaOverview from "./SlaOverview";

const loaders = [vi.mocked(getSlaSettings), vi.mocked(getSlaOverdue), vi.mocked(getSlaAssessment)];
const rejectAll = (status: number, message: string) =>
  loaders.forEach((f) => f.mockRejectedValue(Object.assign(new Error(message), { status })));

beforeEach(() => {
  vi.mocked(getSlaSettings).mockReset().mockResolvedValue({} as SlaSettings);
  vi.mocked(getSlaOverdue).mockReset().mockResolvedValue([]);
  vi.mocked(getSlaAssessment).mockReset().mockResolvedValue([]);
});
afterEach(cleanup);

describe("SlaOverview", () => {
  it("satu judul h1 40 px, dengan saringan", async () => {
    render(<SlaOverview />);

    await screen.findByText("formulir target");
    const h1 = screen.getAllByRole("heading", { level: 1 });
    expect(h1.map((h) => h.textContent)).toEqual(["Penilaian SLA"]);
    expect(h1[0].className).toContain("text-[40px]");
    expect(screen.getByLabelText("Organisasi")).toBeTruthy();
  });

  it("ditolak server (403): hanya pesan, tanpa saringan, kartu, atau indikator memuat", async () => {
    rejectAll(403, "Anda tidak punya akses untuk tindakan ini.");
    const { container } = render(<SlaOverview />);

    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toBe("Anda tidak punya akses ke halaman ini.");
    expect(container.textContent).toBe("Anda tidak punya akses ke halaman ini.");
    expect(container.querySelector(".animate-spin")).toBeNull();
    expect(screen.queryByLabelText("Organisasi")).toBeNull();
    expect(screen.queryByRole("button")).toBeNull();
    expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
  });

  it("gangguan lain bukan soal akses: pesan server tampil, saringan tetap ada", async () => {
    rejectAll(500, "Server sibuk");
    render(<SlaOverview />);

    expect(await screen.findByText("Server sibuk")).toBeTruthy();
    expect(screen.queryByText("Anda tidak punya akses ke halaman ini.")).toBeNull();
    expect(screen.getByLabelText("Organisasi")).toBeTruthy();
  });

  it("pengaturan ada di tab sendiri, terpisah dari penilaian", async () => {
    render(<SlaOverview />);
    const form = await screen.findByText("formulir target");
    const panel = (name: string) => document.getElementById(screen.getByRole("tab", { name }).getAttribute("aria-controls")!)!;

    expect(panel("Penilaian").hidden).toBe(false);
    expect(panel("Pengaturan").hidden).toBe(true);
    expect(panel("Pengaturan").contains(form)).toBe(true);

    fireEvent.click(screen.getByRole("tab", { name: "Pengaturan" }));
    expect(panel("Penilaian").hidden).toBe(true);
    expect(panel("Pengaturan").hidden).toBe(false);
  });

  it("rentang Semua meminta penilaian tanpa batas waktu", async () => {
    render(<SlaOverview />);
    await screen.findByText("formulir target");
    expect(getSlaAssessment).toHaveBeenLastCalledWith(30);

    fireEvent.click(screen.getByRole("button", { name: "Semua" }));

    await waitFor(() => expect(getSlaAssessment).toHaveBeenLastCalledWith("all"));
    expect(await screen.findByText(/^Semua waktu · satu giliran/)).toBeTruthy();
  });
});
