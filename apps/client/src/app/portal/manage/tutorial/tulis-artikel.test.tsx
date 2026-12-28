import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";

const nav = vi.hoisted(() => ({ router: { push: vi.fn(), refresh: vi.fn() }, sp: new URLSearchParams() }));
vi.mock("next/navigation", () => ({ useRouter: () => nav.router, useParams: () => ({ id: "11" }), useSearchParams: () => nav.sp }));
const perms = vi.hoisted(() => ({ canCreate: true, canReview: true, canPublish: true }));
vi.mock("@/hooks/useClientSession", () => ({ useClientSession: () => ({ loading: false, perms, user: { id: 7, master_role_id: 2 } }) }));
vi.mock("@/components/portal/RichTextEditor", () => ({
  default: ({ value, onChange }: { value: string; onChange: (v: string) => void }) => (
    <textarea aria-label="editor" value={value} onChange={(e) => onChange(e.target.value)} />
  ),
}));
const { apiFetch } = vi.hoisted(() => ({ apiFetch: vi.fn() }));
vi.mock("@/lib/api", () => ({ apiFetch }));

import CreateArticlePage from "./new/page";
import TutorialWizardPage from "./wizard/page";
import ArticleDetailPage from "./[id]/page";

// "Draft(?!e)": teks "drafTerbitkan" (dua tombol bersebelahan) bukan bahasa Inggris.
const INGGRIS =
  /Create|Article\b|Draft(?!e)|Review|Publish|Back\b|Product\b|Title|Content|HTML|Select|Save|Saving|Submit|Cancel|Delete|Edit\b|Approve|Reject|Organization|Loading|Not found|Step\b|Work on|What this|Finish|Locked|LOCKED|DONE|TODO|PROGRESS|Full Access|reviewed_at|Please|\bkamu\b/i;
const layar = () => document.body.textContent ?? "";
const h1 = () => screen.getAllByRole("heading", { level: 1 }).map((h) => h.textContent);
const kirim = () =>
  apiFetch.mock.calls.filter((c) => c[1]?.method).map((c) => [c[1].method, c[0], c[1].body ? JSON.parse(c[1].body as string) : null]);

const DRAF = {
  id: 11, organization_id: 1, organization_name: "Viriya", product_id: 60, product_name: "Tibero", title: "Cara backup",
  body_html: "<h1>Langkah</h1><p>isi</p>", status: "draft", created_by: 7,
};
let artikel: Record<string, unknown>;

beforeEach(() => {
  vi.resetAllMocks();
  Object.assign(perms, { canCreate: true, canReview: true, canPublish: true });
  artikel = DRAF;
  apiFetch.mockImplementation(async (path: string, init?: RequestInit) => {
    if (init?.method) return { id: 11 };
    if (path === "/portal/master-products") return { data: [{ id: 60, name: "Tibero" }] };
    return artikel;
  });
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("Tulis artikel", () => {
  async function isi() {
    render(<CreateArticlePage />);
    await screen.findByRole("option", { name: "Tibero" });
    fireEvent.change(screen.getByLabelText("Produk"), { target: { value: "60" } });
    fireEvent.change(screen.getByLabelText("Judul"), { target: { value: " Cara backup " } });
    fireEvent.change(screen.getByLabelText("editor"), { target: { value: "<p>isi</p>" } });
  }
  const PAYLOAD = { product_id: 60, title: "Cara backup", body_html: "<p>isi</p>" };

  it("satu h1 dan teks Indonesia", async () => {
    render(<CreateArticlePage />);
    await screen.findByRole("option", { name: "Tibero" });
    expect(h1()).toEqual(["Tulis artikel"]);
    expect(screen.getByText("Draf → Tinjau → Terbit")).toBeTruthy();
    expect(layar()).not.toMatch(INGGRIS);
    fireEvent.click(screen.getByRole("button", { name: "Kembali" }));
    expect(nav.router.push).toHaveBeenCalledWith("/portal/manage/tutorial");
  });

  it("isian kosong: pesan Indonesia, tidak ada yang dikirim", async () => {
    render(<CreateArticlePage />);
    await screen.findByRole("option", { name: "Tibero" });
    const simpan = () => fireEvent.click(screen.getByRole("button", { name: "Simpan draf" }));
    simpan();
    expect(screen.getByText("Produk wajib dipilih.")).toBeTruthy();
    fireEvent.change(screen.getByLabelText("Produk"), { target: { value: "60" } });
    simpan();
    expect(screen.getByText("Judul wajib diisi.")).toBeTruthy();
    fireEvent.change(screen.getByLabelText("Judul"), { target: { value: "A" } });
    simpan();
    expect(screen.getByText("Isi artikel masih kosong.")).toBeTruthy();
    expect(kirim()).toEqual([]);
  });

  it("Simpan draf dan Terbitkan mengirim permintaan yang sama seperti sebelumnya", async () => {
    await isi();
    fireEvent.click(screen.getByRole("button", { name: "Simpan draf" }));
    expect(layar()).not.toMatch(INGGRIS); // lapisan "sedang menyimpan"
    await waitFor(() => expect(nav.router.push).toHaveBeenCalled());
    expect(kirim()).toEqual([["POST", "/portal/user-articles", PAYLOAD]]);
    cleanup();
    apiFetch.mockClear();

    await isi();
    fireEvent.click(screen.getByRole("button", { name: "Terbitkan" }));
    await waitFor(() => expect(kirim()).toHaveLength(2));
    expect(kirim()).toEqual([["POST", "/portal/user-articles", PAYLOAD], ["POST", "/portal/user-articles/11/publish", null]]);
  });

  it("penulis biasa: Ajukan tinjauan, tanpa Terbitkan", async () => {
    Object.assign(perms, { canReview: false, canPublish: false });
    await isi();
    expect(screen.queryByRole("button", { name: "Terbitkan" })).toBeNull();
    expect(layar()).not.toMatch(INGGRIS);
    fireEvent.click(screen.getByRole("button", { name: "Ajukan tinjauan" }));
    await waitFor(() => expect(kirim()).toHaveLength(2));
    expect(kirim()[1]).toEqual(["POST", "/portal/user-articles/11/submit-review", null]);
  });
});

describe("tanpa izin menulis: tetap satu h1", () => {
  it.each([
    ["Tulis artikel", CreateArticlePage],
    ["Wizard Pengetahuan", TutorialWizardPage],
  ])("%s", async (judul, Page) => {
    perms.canCreate = false;
    render(<Page />);
    expect(await screen.findByRole("heading", { level: 2, name: "Anda tidak punya akses ke halaman ini" })).toBeTruthy();
    expect(h1()).toEqual([judul]);
  });
});

describe("Wizard Pengetahuan", () => {
  it("tiga langkah berbahasa Indonesia; pratinjau tidak menambah h1; permintaan tetap sama", async () => {
    render(<TutorialWizardPage />);
    await screen.findByRole("option", { name: "Tibero" });
    expect(h1()).toEqual(["Wizard Pengetahuan"]);
    expect(layar()).not.toMatch(INGGRIS);
    fireEvent.change(screen.getByLabelText("Produk"), { target: { value: "60" } });
    fireEvent.change(screen.getByLabelText("Judul"), { target: { value: "Cara backup" } });
    fireEvent.click(screen.getByRole("button", { name: "Lanjut ke Konten" }));

    fireEvent.change(screen.getByLabelText("editor"), { target: { value: "<h1>Langkah</h1><p>isi</p>" } });
    expect(layar().replace(/<[^>]+>/g, "")).not.toMatch(INGGRIS);
    fireEvent.click(screen.getByRole("button", { name: "Lanjut ke Tinjau" }));

    expect(await screen.findByRole("heading", { level: 2, name: "Cara backup" })).toBeTruthy();
    expect(h1()).toEqual(["Wizard Pengetahuan"]);
    expect(screen.getByText("Draf #11")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Simpan sebagai draf" })).toBeTruthy();
    expect(layar()).not.toMatch(INGGRIS);
    fireEvent.click(screen.getByRole("button", { name: "Terbitkan" }));
    await waitFor(() => expect(kirim()).toHaveLength(2));
    expect(kirim()).toEqual([
      ["POST", "/portal/user-articles", { product_id: 60, title: "Cara backup", body_html: "<h1>Langkah</h1><p>isi</p>" }],
      ["POST", "/portal/user-articles/11/publish", null],
    ]);
  });
});

describe("Detail artikel", () => {
  const buka = async () => {
    render(<ArticleDetailPage />);
    await screen.findByLabelText("Judul");
  };

  it.each([
    ["draf", {}, "Draf", ["Ubah", "Hapus draf", "Ajukan tinjauan"]],
    ["dikembalikan", { status: "rejected", rejected_reason: "langkah 3" }, "Perlu perbaikan", ["Ubah", "Hapus draf", "Ajukan ulang"]],
    ["menunggu tinjauan", { status: "review", created_by: 8 }, "Menunggu tinjauan", ["Ubah", "Setujui", "Tolak"]],
    ["disetujui", { status: "review", created_by: 8, reviewed_at: "2026-12-20T05:00:00Z" }, "Disetujui", ["Terbitkan"]],
    ["terbit", { status: "published", published_at: "2026-12-20T05:00:00Z" }, "Terbit", ["Ubah artikel terbit", "Hapus artikel"]],
  ])("%s: satu h1, label status, dan semua tombolnya", async (_n, ubah, status, tombol) => {
    artikel = { ...DRAF, ...ubah };
    await buka();
    expect(h1()).toEqual(["Detail artikel"]);
    expect(document.querySelector("[data-status]")?.textContent).toBe(status);
    expect(screen.getAllByRole("button").map((b) => b.textContent?.trim())).toEqual(["Kembali", ...tombol]);
    expect(layar()).not.toMatch(INGGRIS);
  });

  it("Ubah lalu Simpan mengirim PUT yang sama", async () => {
    await buka();
    fireEvent.click(screen.getByRole("button", { name: "Ubah" }));
    expect(screen.getByRole("button", { name: "Batal" })).toBeTruthy();
    fireEvent.change(screen.getByLabelText("Judul"), { target: { value: "Judul baru" } });
    fireEvent.click(screen.getByRole("button", { name: "Simpan" }));
    await waitFor(() => expect(kirim()).toEqual([["PUT", "/portal/user-articles/11", { title: "Judul baru", body_html: DRAF.body_html }]]));
  });

  it("Tolak meminta alasan dan mengirimnya", async () => {
    artikel = { ...DRAF, status: "review", created_by: 8 };
    await buka();
    fireEvent.click(screen.getByRole("button", { name: "Tolak" }));
    expect(layar()).not.toMatch(INGGRIS);
    fireEvent.click(screen.getByRole("button", { name: "Tolak artikel" }));
    expect(screen.getByText("Alasan penolakan wajib diisi.")).toBeTruthy();
    fireEvent.change(screen.getByLabelText("Alasan penolakan"), { target: { value: "langkah 3" } });
    fireEvent.click(screen.getByRole("button", { name: "Tolak artikel" }));
    await waitFor(() => expect(kirim()).toEqual([["POST", "/portal/user-articles/review/11/reject", { reason: "langkah 3" }]]));
  });

  it("konfirmasi hapus berbahasa Indonesia", async () => {
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(false);
    await buka();
    fireEvent.click(screen.getByRole("button", { name: "Hapus draf" }));
    expect(confirm.mock.calls[0][0]).toBe("Hapus draf ini? Tindakan ini tidak bisa dibatalkan.");
    expect(kirim()).toEqual([]);
  });

  it("gagal dimuat: tetap satu h1", async () => {
    apiFetch.mockRejectedValue({});
    render(<ArticleDetailPage />);
    expect(await screen.findByText("Gagal memuat artikel.")).toBeTruthy();
    expect(h1()).toEqual(["Detail artikel"]);
    expect(layar()).not.toMatch(INGGRIS);
  });
});
