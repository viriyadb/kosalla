import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, cleanup, fireEvent, waitFor } from "@testing-library/react";

// Router stabil seperti Next.js (efek cek peran bergantung pada router).
const router = vi.hoisted(() => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }));
const push = router.push;
vi.mock("next/navigation", () => ({ useRouter: () => router }));
vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
  useLinkStatus: () => ({ pending: false }),
}));

const api = vi.hoisted(() => ({ fn: vi.fn() }));
vi.mock("@/lib/api", () => ({ apiFetch: (path: string) => api.fn(path) }));
const projects = vi.hoisted(() => ({ rows: [] as { id: number; name: string; pm_name: string | null }[] }));
vi.mock("@/lib/projects", () => ({ getPortalProjects: () => Promise.resolve(projects.rows) }));
const caps = vi.hoisted(() => ({ assistant: true }));
vi.mock("@/lib/assistant", () => ({ getAiCapabilities: () => Promise.resolve({ assistant: caps.assistant }) }));
vi.mock("@/components/portal/RichTextEditor", () => ({
  default: ({ value, onChange, compact }: { value: string; onChange: (v: string) => void; compact?: boolean }) => (
    <textarea aria-label="Uraian masalah" data-compact={String(!!compact)} value={value} onChange={(e) => onChange(e.target.value)} />
  ),
}));
vi.mock("@/components/portal/AttachmentPicker", () => ({ default: () => <div>lampiran</div> }));
vi.mock("@/components/portal/KbSuggestions", () => ({ KbSuggestions: () => null }));
vi.mock("@/hooks/useUploadQueue", () => ({
  useUploadQueue: () => ({ ready: true, pending: 0, uploadIds: [], hold: vi.fn(), clear: vi.fn(), markMissing: vi.fn() }),
}));
vi.mock("@/components/assistant/CreateTicketAssistant", () => ({
  default: ({ onUseForm }: { onUseForm: (d: unknown, id: number | null, failed: boolean) => void }) => (
    <button type="button" onClick={() => onUseForm({ subject: "Koneksi putus", description: "Tidak bisa login", inventory_item_id: 5 }, 9, false)}>
      lanjut buat tiket
    </button>
  ),
}));

import CreateTicketPage from "./page";

beforeEach(() => {
  push.mockReset();
  caps.assistant = true;
  projects.rows = [];
  api.fn.mockReset().mockImplementation((path: string) => {
    if (path === "/auth/me") return Promise.resolve({ user: { id: 1, master_role_id: 3, name: "Budi Santoso", email: "budi@uji.test" } });
    if (path === "/portal/inventory-items") return Promise.resolve({ data: [{ id: 5, name: "Oracle DB" }] });
    if (path.startsWith("/portal/product-team-lead")) return Promise.resolve({ data: null });
    return Promise.resolve({});
  });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const step = (name: string) => screen.getByText(name).closest("li") as HTMLElement;

describe("/portal/tickets/new", () => {
  it("langkah Tanya Sala dulu → Isi formulir; lanjut buat tiket mengisi formulir", async () => {
    render(<CreateTicketPage />);

    expect(await screen.findByRole("heading", { name: "Buat tiket" })).toBeTruthy();
    expect(screen.getAllByRole("heading", { level: 1 }).map((h) => h.className.includes("sm:text-[40px]"))).toEqual([true]);
    expect(step("Tanya Sala dulu").getAttribute("aria-current")).toBe("step");
    expect(step("Isi formulir").getAttribute("aria-current")).toBeNull();
    expect(screen.getByText("Engineer menangani")).toBeTruthy();

    fireEvent.click(await screen.findByRole("button", { name: "lanjut buat tiket" }));

    await waitFor(() => expect(step("Isi formulir").getAttribute("aria-current")).toBe("step"));
    expect((screen.getByLabelText(/^Judul/) as HTMLInputElement).value).toBe("Koneksi putus");
    expect((screen.getByLabelText("Uraian masalah") as HTMLTextAreaElement).value).toBe("<p>Tidak bisa login</p>");
  });

  it("AI mati: tanpa langkah Sala, formulir langsung tampil", async () => {
    caps.assistant = false;
    render(<CreateTicketPage />);

    expect(await screen.findByLabelText(/^Judul/)).toBeTruthy();
    await waitFor(() => expect(screen.queryByText("Tanya Sala dulu")).toBeNull());
  });

  it("kotak uraian memakai editor ringkas", async () => {
    caps.assistant = false;
    render(<CreateTicketPage />);
    expect((await screen.findByLabelText("Uraian masalah")).dataset.compact).toBe("true");
  });

  it("prioritas 3 tombol; nilai yang dikirim low|normal|high", async () => {
    caps.assistant = false;
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, json: () => Promise.resolve({}) });
    vi.stubGlobal("fetch", fetchMock);
    render(<CreateTicketPage />);
    await screen.findByLabelText(/^Judul/);

    const group = screen.getByRole("group", { name: "Prioritas" });
    const btn = (name: string) => screen.getByRole("button", { name }) as HTMLButtonElement;
    expect(group).toBeTruthy();
    expect(btn("Rendah").getAttribute("aria-pressed")).toBe("false");
    expect(btn("Normal").getAttribute("aria-pressed")).toBe("true");
    fireEvent.click(btn("Tinggi"));
    expect(btn("Tinggi").getAttribute("aria-pressed")).toBe("true");
    expect(btn("Normal").getAttribute("aria-pressed")).toBe("false");

    fireEvent.change(screen.getByLabelText(/^Judul/), { target: { value: "Koneksi putus" } });
    fireEvent.change(screen.getByLabelText(/^Kategori/), { target: { value: "Bug" } });
    await screen.findByRole("option", { name: "Oracle DB" });
    fireEvent.change(screen.getByLabelText(/^Produk/), { target: { value: "5" } });
    fireEvent.change(screen.getByLabelText("Uraian masalah"), { target: { value: "<p>Tidak bisa login</p>" } });
    fireEvent.click(screen.getByRole("button", { name: /Kirim tiket/ }));

    await waitFor(() => expect(fetchMock).toHaveBeenCalled());
    const fd = fetchMock.mock.calls[0][1].body as FormData;
    expect(fd.get("priority")).toBe("high");
    expect(fd.get("subject")).toBe("Koneksi putus");
    expect(fd.get("inventory_item_id")).toBe("5");
  });

  it("proyek terkunci: ikon gembok berlabel + keterangan", async () => {
    caps.assistant = false;
    projects.rows = [{ id: 3, name: "Gudang Tahap 2", pm_name: null }];
    render(<CreateTicketPage />);

    expect(await screen.findByRole("img", { name: "Proyek terkunci" })).toBeTruthy();
    expect(screen.getByText(/Organisasi Anda punya satu proyek/)).toBeTruthy();
  });

  // API tidak punya status draf: tombol "Simpan draf" dulu diam-diam membuat tiket terbuka.
  it("pilihan kategori tampil bahasa Indonesia, nilainya tetap yang lama", async () => {
    caps.assistant = false;
    render(<CreateTicketPage />);
    const select = (await screen.findByLabelText(/^Kategori/)) as HTMLSelectElement;
    const options = [...select.options].filter((o) => o.value);

    expect(options.map((o) => o.textContent)).toEqual(["Instalasi", "Error umum", "Masalah performa", "Bug", "Lainnya"]);
    expect(options.map((o) => o.value)).toEqual(["Installation", "General Error", "Performance Issue", "Bug", "Others"]);
  });

  it("tanpa tombol Simpan draf; hanya Batal dan Kirim tiket", async () => {
    caps.assistant = false;
    render(<CreateTicketPage />);
    await screen.findByLabelText(/^Judul/);

    expect(screen.queryByRole("button", { name: /draf/i })).toBeNull();
    expect(screen.getByRole("button", { name: "Batal" })).toBeTruthy();
    expect(screen.getByRole("button", { name: /Kirim tiket/ })).toBeTruthy();
  });
});
