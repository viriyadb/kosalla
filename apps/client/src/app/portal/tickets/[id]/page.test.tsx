import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, cleanup, within, fireEvent, waitFor } from "@testing-library/react";

const router = vi.hoisted(() => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => router, useParams: () => ({ id: "5" }) }));
vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
  useLinkStatus: () => ({ pending: false }),
}));

const api = vi.hoisted(() => ({
  me: { id: 2, master_role_id: 2, name: "Andi Engineer" } as Record<string, unknown>,
  status: "open",
  aiDraft: false,
  /** Kunci tambahan di jawaban detail tiket (jam pengerjaan). */
  extra: {} as Record<string, unknown>,
  calls: [] as string[],
  slaFails: false,
  meFails: false,
  /** Bila diisi, GET /auth/me menunggu janji ini. */
  meGate: null as Promise<void> | null,
  comments: [] as Record<string, unknown>[],
  missing: false,
  /** Bila diisi, GET komentar menunggu janji ini (muat ulang yang lambat). */
  commentsGate: null as Promise<void> | null,
  upload: vi.fn(),
  /** Id lampiran terunggah per antrean, dan antrean yang dibuat halaman. */
  uploadIds: [] as number[][],
  queues: [] as { uploadIds: number[]; clear: ReturnType<typeof vi.fn> }[],
}));
const ticket = {
  id: 5,
  organization_id: 1,
  ticket_number: "TCK-5",
  subject: "Koneksi putus",
  status: "open",
  created_at: "2026-12-18T01:00:00Z",
  closed_at: null,
  description_html: "<p>Tidak bisa login</p>",
  priority: "high",
  inventory_item: { id: 3, name: "Oracle DB" },
  assignee: { id: 2, name: "Andi Engineer" },
  creator: { id: 9, name: "Budi" },
  attachments: [],
  assignment: { team: { id: 1, name: "Tim DB" } },
  can_close: true,
  project_info: { id: 4, name: "Gudang Tahap 2" },
};
vi.mock("@/lib/api", () => ({
  apiFetch: (path: string, options?: { method?: string }) => {
    api.calls.push(`${options?.method ?? "GET"} ${path}`);
    if (path === "/auth/me" && api.meFails) return Promise.reject(new Error("gagal"));
    if (path === "/auth/me") return Promise.resolve(api.meGate).then(() => ({ user: api.me }));
    if (path === "/portal/tickets/5" && api.missing) return Promise.resolve({ data: null });
    if (path === "/portal/tickets/5") return Promise.resolve({ data: { ...ticket, status: api.status, ...api.extra } });
    if (path === "/tickets/5/comments") return Promise.resolve(api.commentsGate).then(() => ({ comments: api.comments }));
    if (path === "/tickets/5/work-hours") return Promise.resolve({ ok: true, data: { work: api.extra.work } });
    if (path === "/portal/tickets/5/sla") {
      return api.slaFails
        ? Promise.reject(new Error("gagal"))
        : Promise.resolve({ data: { turns: [], targets: { viriya: "4 jam kerja", customer: "3 hari kerja" }, target_minutes: { viriya: 240, customer: 1620 } } });
    }
    return Promise.resolve({});
  },
  apiUpload: (path: string, body: FormData) => api.upload(path, body),
  downloadWithAuth: vi.fn(),
}));
vi.mock("@/lib/inbox", () => ({ markTicketRead: () => Promise.resolve(0) }));
vi.mock("@/lib/ticket-ai", () => ({
  getTicketAi: () => Promise.resolve({ summary: true, draft: api.aiDraft, latest_summary: null }),
}));
// Tiap pemanggilan hook punya antrean sendiri, seperti aslinya: [0] balasan, [1] catatan internal.
vi.mock("@/hooks/useUploadQueue", async () => {
  const { useState } = await import("react");
  return {
    useUploadQueue: () => {
      const [queue] = useState(() => {
        const q = { ready: true, pending: 0, uploadIds: api.uploadIds[api.queues.length] ?? [], hold: vi.fn(), clear: vi.fn(), markMissing: vi.fn() };
        api.queues.push(q);
        return q;
      });
      return queue;
    },
  };
});
vi.mock("@/components/portal/RichTextEditor", () => ({
  default: ({ compact, value, onChange }: { compact?: boolean; value: string; onChange: (v: string) => void }) => (
    <textarea aria-label="Balasan" data-compact={String(!!compact)} value={value} onChange={(e) => onChange(e.target.value)} />
  ),
}));
vi.mock("@/components/portal/AttachmentPicker", () => ({
  default: ({ queue }: { queue: { uploadIds: number[] } }) => <div data-testid="pilih-lampiran" data-ids={queue.uploadIds.join()} />,
}));
vi.mock("@/components/portal/TicketPdfButton", () => ({ TicketPdfButton: () => <button type="button">Unduh PDF</button> }));
vi.mock("@/components/portal/TicketAssignmentCard", () => ({
  default: ({ canChangePic }: { canChangePic: boolean }) => <h2 data-ganti-pic={String(canChangePic)}>Penugasan</h2>,
}));
vi.mock("@/components/portal/TicketSlaCard", () => ({
  default: ({ refreshKey, work }: { refreshKey: number; work?: { minutes: number } | null }) => (
    <p data-testid="sla" data-key={refreshKey} data-work={work?.minutes ?? ""}>
      giliran
    </p>
  ),
}));
vi.mock("@/components/portal/TicketHistory", () => ({
  default: ({ refreshKey }: { refreshKey: number }) => (
    <h2 data-testid="riwayat" data-key={refreshKey}>
      Riwayat
    </h2>
  ),
}));
vi.mock("@/components/ticket-ai/TicketAiSummaryCard", () => ({ default: () => <h2>Ringkasan AI</h2> }));
vi.mock("@/components/ticket-ai/TicketAiDraft", () => ({
  default: ({ onUse }: { onUse: (html: string) => void }) => (
    <button type="button" data-testid="draf-ai" onClick={() => onUse("<p>isi draf</p>")}>
      Pakai draf
    </button>
  ),
}));
vi.mock("@/components/assistant/PreTicketConversation", () => ({ default: () => <div data-testid="pra-tiket" /> }));
vi.mock("@/components/portal/KbInsertPicker", () => ({ default: () => <div data-testid="sisip-artikel" /> }));
vi.mock("@/components/portal/MentionPicker", () => ({ default: () => <div data-testid="sebut-rekan" /> }));
vi.mock("@/components/portal/ReplySendButtons", () => ({
  default: ({ disabled, onSend }: { disabled?: boolean; onSend: (hold: boolean) => void }) => (
    <button type="button" disabled={disabled} onClick={() => onSend(false)}>
      Kirim
    </button>
  ),
}));

import TicketDetailPage from "./page";
import { PortalStaffContext } from "@/components/portal/portal-staff";

describe("data tiket diambil bersamaan", () => {
  const extras = () => api.calls.filter((c) => /\/(history|sla|ai|assistant-conversation)$/.test(c)).sort();

  it("staf: tidak menunggu tiket dan peran selesai dimuat", () => {
    render(
      <PortalStaffContext.Provider value={true}>
        <TicketDetailPage />
      </PortalStaffContext.Provider>,
    );
    // Belum ada satu pun jawaban yang diproses.
    expect(extras()).toEqual([
      "GET /portal/tickets/5/history",
      "GET /portal/tickets/5/sla",
      "GET /tickets/5/ai",
      "GET /tickets/5/assistant-conversation",
    ]);
  });

  it("customer: tidak pernah meminta data khusus staf", async () => {
    api.me = { id: 9, master_role_id: 3, name: "Budi" };
    render(
      <PortalStaffContext.Provider value={false}>
        <TicketDetailPage />
      </PortalStaffContext.Provider>,
    );
    await screen.findAllByText("Koneksi putus");
    expect(extras()).toEqual(["GET /portal/tickets/5/history"]);
  });
});

beforeEach(() => {
  api.me = { id: 2, master_role_id: 2, name: "Andi Engineer" };
  api.status = "open";
  api.aiDraft = false;
  api.extra = {};
  api.calls = [];
  api.slaFails = false;
  api.meFails = false;
  api.meGate = null;
  api.comments = [];
  api.missing = false;
  api.commentsGate = null;
  api.uploadIds = [];
  api.queues = [];
  api.upload.mockReset().mockResolvedValue({});
});
afterEach(() => cleanup());

const before = (a: HTMLElement, b: HTMLElement) => {
  // Simpul yang sudah dilepas React memberi urutan acak: pastikan keduanya masih di halaman.
  expect([a.isConnected, b.isConnected]).toEqual([true, true]);
  return Boolean(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);
};

describe("/portal/tickets/[id] staf", () => {
  it("kolom kanan Penugasan → SLA → Tentang tiket ini → Riwayat; ringkasan AI di atas percakapan; aksi di samping judul", async () => {
    render(<TicketDetailPage />);

    const aside = await screen.findByTestId("staff-aside");
    const headings = within(aside)
      .getAllByRole("heading")
      .map((h) => h.textContent);
    expect(headings).toEqual(["Penugasan", "SLA tiket ini", "Tentang tiket ini", "Riwayat"]);

    const summary = await screen.findByRole("heading", { name: "Ringkasan AI" });
    expect(before(summary, screen.getByRole("heading", { name: "Percakapan" }))).toBe(true);

    const header = screen.getByTestId("ticket-header");
    expect(within(header).getByRole("heading", { name: "Koneksi putus" })).toBeTruthy();
    expect(within(header).getByRole("button", { name: "Unduh PDF" })).toBeTruthy();
    expect(within(header).getByRole("button", { name: "Tutup tiket" })).toBeTruthy();
  });

  it("Tentang tiket ini: satu daftar keterangan di kolom kanan, tanpa kotak di dalam kartu", async () => {
    api.extra = { organization: { id: 1, name: "PT Lintas Data" }, version: "19c", customer: "Rudi Hartono" };
    render(<TicketDetailPage />);

    const aside = await screen.findByTestId("staff-aside");
    const value = (label: string) => {
      const dt = within(aside).getByText(label);
      expect(dt.tagName).toBe("DT");
      return dt.nextElementSibling as HTMLElement;
    };
    expect(value("Organisasi").textContent).toBe("PT Lintas Data");
    expect(value("Produk").textContent).toBe("Oracle DB");
    expect(value("Prioritas").textContent).toBe("Tinggi");
    expect(value("PIC").textContent).toBe("Andi Engineer");
    expect(value("Customer").textContent).toBe("Rudi Hartono");
    expect(value("Versi").textContent).toBe("19c");
    // Hanya yang terisi menjadi baris; sisanya tinggal namanya di dalam lipatan.
    expect(Array.from(aside.querySelectorAll("dt")).map((dt) => dt.textContent)).toEqual([
      "Organisasi", "Produk", "PIC", "Prioritas", "Pelapor", "Nomor tiket", "Status", "Dibuat", "Versi", "Customer",
    ]);
    const folded = aside.querySelector("details") as HTMLDetailsElement;
    expect(folded.open).toBe(false);
    const summary = folded.querySelector("summary") as HTMLElement;
    expect(summary.textContent).toBe("12 isian belum diisi");
    expect(summary.className).toContain("min-h-11");
    expect(folded.querySelector("p")?.textContent).toBe(
      "Kategori, Kata kunci, Tanggal diminta, Tanggal perkiraan (PS), No. build, No. patch, Modul, Kode error, Tingkat keparahan, Proyek, Selesai (PS), Catatan jadwal (PS)",
    );
    expect(within(aside).queryByText("Belum diisi")).toBeNull();
    expect(aside.querySelector("dl .rounded-xl")).toBeNull();
    for (const name of ["Informasi dasar", "Informasi tambahan"]) expect(screen.queryByRole("heading", { name })).toBeNull();
  });

  it("N/A dan spasi dianggap kosong; Organisasi, Nomor tiket, Status, Prioritas selalu tampil", async () => {
    api.extra = { organization: null, priority: null, version: "N/A", module: "  ", complete_ps: false };
    render(<TicketDetailPage />);

    const aside = await screen.findByTestId("staff-aside");
    const labels = Array.from(aside.querySelectorAll("dt")).map((dt) => dt.textContent);
    expect(labels).toEqual(expect.arrayContaining(["Organisasi", "Nomor tiket", "Status", "Prioritas", "Selesai (PS)"]));
    expect(labels).not.toContain("Versi");
    expect(labels).not.toContain("Modul");
    expect(within(aside).getAllByText("Belum diisi")).toHaveLength(2);
    const names = aside.querySelector("details p")?.textContent ?? "";
    expect(names).toMatch(/Versi/);
    expect(names).toMatch(/Modul/);
    expect(names).not.toMatch(/Organisasi|Prioritas/);
  });

  it("semua isian terisi: tanpa lipatan", async () => {
    api.extra = {
      organization: { id: 1, name: "PT Lintas Data" }, category: "Bug", tagging_word: "listener", requested_resolution_date: "2026-12-20",
      expected_date: "2026-12-21", version: "19c", build_no: "1", patch_no: "2", module: "Net", error_code: "ORA-12541", severity: "2",
      project: "Gudang", customer: "Rudi", complete_ps: true, schedule_comment: "Sabtu",
    };
    render(<TicketDetailPage />);

    const aside = await screen.findByTestId("staff-aside");
    expect(aside.querySelectorAll("dt")).toHaveLength(22);
    expect(aside.querySelector("details")).toBeNull();
  });

  it("judul kartu h2, langsung di bawah judul halaman h1", async () => {
    render(<TicketDetailPage />);
    await screen.findByTestId("staff-aside");
    for (const name of ["Uraian masalah", "Lampiran", "Percakapan", "SLA tiket ini", "Tentang tiket ini"]) {
      expect(screen.getByRole("heading", { level: 2, name })).toBeTruthy();
    }
  });

  it("label berbahasa Indonesia: tombol, judul kartu, status, dan nama isian", async () => {
    render(<TicketDetailPage />);
    const header = await screen.findByTestId("ticket-header");
    await within(header).findByRole("button", { name: "Tutup tiket" });

    for (const name of ["Muat ulang", "Kembali"]) expect(within(header).getByRole("button", { name })).toBeTruthy();
    expect(within(header).getByText("Terbuka")).toBeTruthy();
    for (const name of ["Uraian masalah", "Lampiran", "Tentang tiket ini"]) {
      expect(screen.getByRole("heading", { name })).toBeTruthy();
    }
    for (const label of ["Nomor tiket", "Prioritas", "Pelapor", "Organisasi", "Dibuat"]) {
      expect(screen.getAllByText(label).length).toBeGreaterThan(0);
    }
    expect(screen.getByText(/^Kategori, .*Versi, .*Kode error/)).toBeTruthy();
    expect(document.body.textContent).not.toMatch(/Close Ticket|Refresh|Back|Issue Details|Attachments|Basic Information|Additional Information|Not specified|Ticket Number/);
  });

  it("baris tombol di kepala boleh menyusut dan turun baris, supaya tidak melebar di layar HP", async () => {
    render(<TicketDetailPage />);
    const actions = await screen.findByTestId("ticket-actions");

    expect(actions.className).toMatch(/\bflex-wrap\b/);
    expect(actions.className).toMatch(/\bmin-w-0\b/);
    expect(actions.className).not.toMatch(/\bshrink-0\b/);
  });
});

describe("/portal/tickets/[id] kotak balasan", () => {
  it("memakai editor ringkas", async () => {
    render(<TicketDetailPage />);
    expect((await screen.findByLabelText("Balasan")).dataset.compact).toBe("true");
  });
});

describe("/portal/tickets/[id] status tertutup dan keterbacaan", () => {
  it("tiket tertutup: satu lencana Ditutup berwarna netral, bukan tombol", async () => {
    api.status = "closed";
    render(<TicketDetailPage />);

    const header = await screen.findByTestId("ticket-header");
    const badges = await within(header).findAllByText("Ditutup");
    expect(badges).toHaveLength(1);
    expect(badges[0].tagName).toBe("SPAN");
    expect(badges[0].className).toContain("bg-slate-100");
    expect(badges[0].className).not.toMatch(/red/);
    expect(screen.queryByRole("button", { name: /Ditutup|Tutup tiket/ })).toBeNull();
  });

  it("tiket terbuka: tombol Tutup tiket, tanpa lencana", async () => {
    render(<TicketDetailPage />);

    const actions = await screen.findByTestId("ticket-actions");
    expect(await within(actions).findByRole("button", { name: "Tutup tiket" })).toBeTruthy();
    expect(within(actions).queryByText("Ditutup")).toBeNull();
  });

  it("isian kosong dan label kartu terbaca jelas", async () => {
    render(<TicketDetailPage />);

    const empty = (await screen.findAllByText("Belum diisi"))[0];
    expect(empty.className).toContain("text-[var(--k-muted)]");
    const label = screen.getByText("Nomor tiket");
    expect(label.className).toContain("text-[13px]");
    expect(label.className).toContain("text-[var(--k-muted)]");
    expect(label.className).not.toMatch(/uppercase|tracking-widest/);
  });
});

describe("/portal/tickets/[id] Draf AI", () => {
  it("tiket terbuka: staf dengan fitur draf melihat Draf AI", async () => {
    api.aiDraft = true;
    render(<TicketDetailPage />);

    expect(await screen.findByTestId("draf-ai")).toBeTruthy();
  });

  it("tiket ditutup: Draf AI disembunyikan (API juga menolaknya), balasan manual staf tetap ada", async () => {
    api.aiDraft = true;
    api.status = "closed";
    render(<TicketDetailPage />);

    const header = await screen.findByTestId("ticket-header");
    await within(header).findAllByText("Ditutup");
    await screen.findByRole("heading", { name: "Ringkasan AI" });
    expect(screen.queryByTestId("draf-ai")).toBeNull();
    expect(screen.getByRole("button", { name: "Kirim" })).toBeTruthy();
  });
});

describe("/portal/tickets/[id] customer", () => {
  it("jalur status besar + Tentang tiket ini, tanpa kolom staf", async () => {
    api.me = { id: 9, master_role_id: 3, name: "Budi" };
    render(<TicketDetailPage />);

    expect(await screen.findByRole("heading", { name: "Tentang tiket ini" })).toBeTruthy();
    expect(screen.getByRole("img", { name: "Status: Dikerjakan" })).toBeTruthy();
    expect(screen.getByText("Gudang Tahap 2")).toBeTruthy();
    // Riwayat di kolom kanan, tepat di bawah "Tentang tiket ini".
    const aside = screen.getByRole("complementary");
    expect(within(aside).getAllByRole("heading").map((h) => h.textContent)).toEqual(["Tentang tiket ini", "Riwayat"]);
    expect(screen.getAllByTestId("riwayat")).toHaveLength(1);
    expect(screen.queryByTestId("staff-aside")).toBeNull();
    expect(screen.queryByRole("heading", { name: "Penugasan" })).toBeNull();
    expect(document.body.textContent).not.toMatch(/SLA/);
  });
});

describe("/portal/tickets/[id] jam pengerjaan", () => {
  const work = { minutes: 210, date: "2026-12-26", note: null, by_name: "Andi Engineer", at: "2026-12-28T03:00:00Z" };
  const key = (id: string) => Number(screen.getByTestId(id).dataset.key);

  it("tiket terbuka: isi lewat dialog, lalu tiket, kartu SLA, dan riwayat dimuat ulang", async () => {
    api.extra = { work: null, can_set_work_hours: true };
    render(<TicketDetailPage />);

    // Satu tombol, di baris tombol atas tepat sebelum "Tutup tiket".
    const button = await screen.findByRole("button", { name: "Isi jam pengerjaan" });
    const names = within(screen.getByTestId("ticket-actions")).getAllByRole("button").map((b) => b.textContent);
    expect(names.slice(-2)).toEqual(["Isi jam pengerjaan", "Tutup tiket"]);
    expect(button.className).toContain("min-h-11");
    fireEvent.click(button);
    const dialog = await screen.findByRole("dialog", { name: "Jam pengerjaan" });
    fireEvent.click(within(dialog).getByRole("button", { name: "3 jam" }));
    expect(await within(dialog).findByText("3 jam dari target 4 jam")).toBeTruthy();

    const sla = key("sla");
    const history = key("riwayat");
    api.calls = [];
    api.extra = { work, can_set_work_hours: true };
    fireEvent.click(within(dialog).getByRole("button", { name: "Simpan jam pengerjaan" }));

    expect(await screen.findByText(/Jam pengerjaan: 3 jam 30 menit, dipakai setelah tiket ditutup\./)).toBeTruthy();
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(within(screen.getByTestId("ticket-actions")).getByRole("button", { name: "Ubah jam pengerjaan" })).toBeTruthy();
    expect(api.calls).toContain("PUT /tickets/5/work-hours");
    expect(api.calls).toContain("GET /portal/tickets/5");
    expect(key("sla")).toBeGreaterThan(sla);
    expect(key("riwayat")).toBeGreaterThan(history);
    expect(screen.getByTestId("sla").dataset.work).toBe("210");
  });

  it("target gagal dimuat: dialog tetap bisa dipakai tanpa pembanding", async () => {
    api.extra = { work: null, can_set_work_hours: true };
    api.slaFails = true;
    render(<TicketDetailPage />);

    fireEvent.click(await screen.findByRole("button", { name: "Isi jam pengerjaan" }));
    const dialog = await screen.findByRole("dialog", { name: "Jam pengerjaan" });
    fireEvent.click(within(dialog).getByRole("button", { name: "3 jam" }));
    await waitFor(() => expect(api.calls).toContain("GET /portal/tickets/5/sla"));
    expect(within(dialog).queryByText(/dari target/)).toBeNull();
    expect((within(dialog).getByRole("button", { name: "Simpan jam pengerjaan" }) as HTMLButtonElement).disabled).toBe(false);
  });

  it("tiket tertutup: hanya menampilkan, tanpa tombol", async () => {
    api.status = "closed";
    api.extra = { closed_at: "2026-12-18T01:07:00Z", work, can_set_work_hours: false };
    render(<TicketDetailPage />);

    expect(await screen.findByText("· diisi manual")).toBeTruthy();
    expect(screen.getByText("Tercatat di tiket: 7 menit.")).toBeTruthy();
    expect(screen.queryByRole("button", { name: /jam pengerjaan/i })).toBeNull();
  });

  it("customer tidak melihat apa pun", async () => {
    api.me = { id: 9, master_role_id: 3, name: "Budi" };
    api.extra = { work, can_set_work_hours: true };
    render(<TicketDetailPage />);

    await screen.findByRole("heading", { name: "Tentang tiket ini" });
    expect(screen.queryByRole("button", { name: /jam pengerjaan/i })).toBeNull();
    expect(document.body.textContent).not.toMatch(/jam pengerjaan|3 jam 30 menit/i);
  });
});

const comment = (id: number, body: string, extra: Record<string, unknown> = {}) => ({
  id,
  ticket_id: 5,
  user_id: 2,
  is_internal: false,
  body: `<p>${body}</p>`,
  created_at: "2026-12-18T02:00:00Z",
  user: { id: 2, name: "Andi Engineer", email: "a@x.id", master_role_id: 2 },
  attachments: [],
  ...extra,
});
const asCustomer = () => {
  api.me = { id: 9, master_role_id: 3, name: "Budi" };
};

describe("/portal/tickets/[id] susunan percakapan", () => {
  it.each(["staf", "customer"])("%s: kotak tulis, lampiran, dan Kirim lebih dulu, lalu daftar pesan", async (who) => {
    if (who === "customer") asCustomer();
    api.comments = [comment(1, "Kami cek listener dulu")];
    render(<TicketDetailPage />);

    // Tunggu peran pengguna dikenali dulu; isi pesan digambar ulang saat itu.
    if (who === "staf") await screen.findByRole("tablist");
    else await screen.findByRole("heading", { name: "Tentang tiket ini" });
    await screen.findByText("Kami cek listener dulu");
    const message = screen.getByText("Kami cek listener dulu");
    const editor = screen.getByLabelText("Balasan");
    const send = screen.getByRole("button", { name: "Kirim" });
    expect(before(screen.getByRole("heading", { name: "Percakapan" }), editor)).toBe(true);
    expect(before(editor, screen.getByTestId("pilih-lampiran"))).toBe(true);
    expect(before(editor, send)).toBe(true);
    expect(before(send, message)).toBe(true);
    if (who === "staf") expect(before(screen.getByRole("tablist"), editor)).toBe(true);
    else expect(screen.queryByRole("tablist")).toBeNull();
  });

  it("urutan kolom utama: Ringkasan AI, pra-tiket, Uraian masalah, Lampiran, Percakapan", async () => {
    render(<TicketDetailPage />);
    const order = [
      await screen.findByRole("heading", { name: "Ringkasan AI" }),
      screen.getByTestId("pra-tiket"),
      ...["Uraian masalah", "Lampiran", "Percakapan"].map((name) => screen.getByRole("heading", { name })),
    ];
    order.slice(1).forEach((el, i) => expect(before(order[i], el)).toBe(true));
  });

  it("catatan internal: tab, sebut rekan di dekat kotak tulis, terkirim sebagai catatan", async () => {
    api.aiDraft = true;
    api.comments = [comment(1, "Balasan publik"), comment(2, "Catatan rahasia", { is_internal: true })];
    render(<TicketDetailPage />);

    await screen.findByTestId("draf-ai");
    expect(screen.queryByText("Catatan rahasia")).toBeNull();
    expect(screen.getByTestId("sisip-artikel")).toBeTruthy();
    fireEvent.click(screen.getByRole("tab", { name: /Catatan internal/ }));

    const note = screen.getByText("Catatan rahasia");
    const mention = screen.getByTestId("sebut-rekan");
    expect(screen.queryByText("Balasan publik")).toBeNull();
    expect(before(screen.getByLabelText("Balasan"), note)).toBe(true);
    expect(before(mention, screen.getByLabelText("Balasan"))).toBe(true);
    expect(screen.queryByTestId("draf-ai")).toBeNull();
    expect(screen.queryByTestId("sisip-artikel")).toBeNull();

    fireEvent.change(screen.getByLabelText("Balasan"), { target: { value: "<p>cek besok</p>" } });
    fireEvent.click(screen.getByRole("button", { name: "Kirim" }));
    await waitFor(() => expect(api.upload).toHaveBeenCalledTimes(1));
    const [path, body] = api.upload.mock.calls[0] as [string, FormData];
    expect(path).toBe("/tickets/5/comments");
    expect(body.get("body")).toBe("<p>cek besok</p>");
    expect(body.get("is_internal")).toBe("1");
  });

  it("balasan publik staf: terkirim tanpa is_internal dan tanpa sla_hold", async () => {
    render(<TicketDetailPage />);
    await screen.findByRole("tablist");

    fireEvent.change(screen.getByLabelText("Balasan"), { target: { value: "<p>sudah kami perbaiki</p>" } });
    fireEvent.click(screen.getByRole("button", { name: "Kirim" }));
    await waitFor(() => expect(api.upload).toHaveBeenCalledTimes(1));
    const [path, body] = api.upload.mock.calls[0] as [string, FormData];
    expect(path).toBe("/tickets/5/comments");
    expect(body.get("body")).toBe("<p>sudah kami perbaiki</p>");
    expect(body.has("is_internal")).toBe(false);
    expect(body.has("sla_hold")).toBe(false);
  });

  it("customer: balasan terkirim tanpa tanda internal; catatan internal, SLA, dan Draf AI tidak tampil", async () => {
    asCustomer();
    api.aiDraft = true;
    api.comments = [comment(1, "Balasan publik"), comment(2, "Catatan rahasia", { is_internal: true })];
    render(<TicketDetailPage />);

    await screen.findByText("Balasan publik");
    fireEvent.change(await screen.findByLabelText("Balasan"), { target: { value: "<p>terima kasih</p>" } });
    fireEvent.click(screen.getByRole("button", { name: "Kirim" }));
    await waitFor(() => expect(api.upload).toHaveBeenCalledTimes(1));
    expect((api.upload.mock.calls[0][1] as FormData).has("is_internal")).toBe(false);

    expect(document.body.textContent).not.toMatch(/SLA|jam pengerjaan|catatan/i);
    for (const id of ["draf-ai", "sebut-rekan", "sisip-artikel", "pra-tiket", "sla"]) expect(screen.queryByTestId(id)).toBeNull();
    expect(screen.queryByRole("heading", { name: "Ringkasan AI" })).toBeNull();
    expect(screen.queryByRole("button", { name: /Unduh PDF|Tutup tiket|Lempar|Kembali/ })).toBeNull();
    expect(screen.getByTestId("riwayat")).toBeTruthy();
  });

  it("customer, tiket tertutup: pemberitahuan menggantikan kotak tulis, di atas pesan", async () => {
    asCustomer();
    api.status = "closed";
    api.comments = [comment(1, "Sudah normal")];
    render(<TicketDetailPage />);

    await screen.findByRole("heading", { name: "Tentang tiket ini" });
    const notice = await screen.findByText("Tiket ini sudah ditutup. Percakapan masih bisa dibaca, tetapi pesan baru tidak bisa dikirim.");
    expect(before(notice, await screen.findByText("Sudah normal"))).toBe(true);
    expect(screen.queryByLabelText("Balasan")).toBeNull();
    expect(screen.queryByRole("button", { name: "Kirim" })).toBeNull();
  });
});

describe("/portal/tickets/[id] urutan pesan dan setelah kirim", () => {
  const staff = { id: 2, name: "Andi Engineer", email: "a@x.id", master_role_id: 2 };
  const budi = { id: 9, name: "Budi", email: "b@x.id", master_role_id: 3 };
  // Urutan API: terbaru dulu.
  const newestFirst = () => [
    comment(3, "Pesan ketiga", { created_at: "2026-12-18T05:00:00Z", user: staff }),
    comment(2, "Pesan kedua", { created_at: "2026-12-18T03:00:00Z", user_id: 9, user: budi }),
    comment(1, "Pesan pertama", { created_at: "2026-12-18T02:00:00Z", user: staff }),
  ];
  const shown = () => screen.getAllByText(/^(Pesan|Catatan) (pertama|kedua|ketiga|baru)$/).map((el) => el.textContent);
  const ready = (who: string) =>
    who === "staf" ? screen.findByRole("tablist") : screen.findByRole("heading", { name: "Tentang tiket ini" });

  it.each(["staf", "customer"])("%s: pesan urut dari yang paling lama, terbaru di bawah", async (who) => {
    if (who === "customer") asCustomer();
    api.comments = newestFirst();
    render(<TicketDetailPage />);

    await ready(who);
    await screen.findByText("Pesan pertama");
    expect(shown()).toEqual(["Pesan pertama", "Pesan kedua", "Pesan ketiga"]);
    expect(screen.queryByText("Pesan terbaru di atas")).toBeNull();
  });

  it("catatan internal juga urut dari yang paling lama", async () => {
    api.comments = [
      comment(2, "Catatan kedua", { is_internal: true, created_at: "2026-12-18T03:00:00Z" }),
      comment(1, "Catatan pertama", { is_internal: true, created_at: "2026-12-18T02:00:00Z" }),
    ];
    render(<TicketDetailPage />);

    fireEvent.click(await screen.findByRole("tab", { name: "Catatan internal (2)" }));
    expect(shown()).toEqual(["Catatan pertama", "Catatan kedua"]);
  });

  it("customer: Balasan pertama dihitung dari balasan staf yang paling awal", async () => {
    asCustomer();
    api.comments = newestFirst();
    render(<TicketDetailPage />);

    // Dibuat 01.00, balasan staf 02.00 dan 05.00.
    expect(await screen.findByText("1j 00m setelah tiket dibuat")).toBeTruthy();
  });

  it("gerak dikurangi: bergulir tanpa animasi", async () => {
    const scroll = vi.fn();
    const proto = Element.prototype as unknown as { scrollIntoView?: unknown };
    const original = proto.scrollIntoView;
    proto.scrollIntoView = scroll;
    vi.stubGlobal("matchMedia", (query: string) => ({ matches: query === "(prefers-reduced-motion: reduce)" }));
    try {
      asCustomer();
      api.comments = newestFirst();
      render(<TicketDetailPage />);
      await ready("customer");
      await screen.findByText("Pesan pertama");
      fireEvent.change(screen.getByLabelText("Balasan"), { target: { value: "<p>baru</p>" } });
      fireEvent.click(screen.getByRole("button", { name: "Kirim" }));
      await waitFor(() => expect(scroll).toHaveBeenCalledWith({ block: "nearest", behavior: "auto" }), { timeout: 3000 });
    } finally {
      proto.scrollIntoView = original;
      vi.unstubAllGlobals();
    }
  });

  it("setelah kirim: pesan lama tetap di layar selama dimuat ulang, lalu bergulir ke pesan terbaru", async () => {
    const scroll = vi.fn();
    const proto = Element.prototype as unknown as { scrollIntoView?: unknown };
    const original = proto.scrollIntoView;
    proto.scrollIntoView = function (this: Element, options: unknown) {
      scroll(this.textContent, options);
    };
    try {
      asCustomer();
      api.comments = newestFirst();
      render(<TicketDetailPage />);
      await ready("customer");
      await screen.findByText("Pesan pertama");
      expect(scroll).not.toHaveBeenCalled();

      let open = () => {};
      api.commentsGate = new Promise<void>((resolve) => (open = resolve));
      api.calls = [];
      fireEvent.change(screen.getByLabelText("Balasan"), { target: { value: "<p>baru</p>" } });
      fireEvent.click(screen.getByRole("button", { name: "Kirim" }));
      await waitFor(() => expect(api.calls).toContain("GET /tickets/5/comments"));
      expect(shown()).toEqual(["Pesan pertama", "Pesan kedua", "Pesan ketiga"]);
      expect(screen.queryByText("Memuat percakapan…")).toBeNull();

      api.comments = [comment(4, "Pesan baru", { created_at: "2026-12-18T06:00:00Z", user_id: 9, user: budi }), ...api.comments];
      open();
      await waitFor(() => expect(scroll).toHaveBeenCalledTimes(1), { timeout: 3000 });
      expect(scroll.mock.calls[0][0]).toContain("Pesan baru");
      expect(scroll.mock.calls[0][0]).not.toContain("Pesan ketiga");
      expect(scroll.mock.calls[0][1]).toEqual({ block: "nearest", behavior: "smooth" });
    } finally {
      proto.scrollIntoView = original;
    }
  });

  it("pemuatan pertama tetap menulis Memuat percakapan…", async () => {
    api.commentsGate = new Promise<void>(() => {});
    render(<TicketDetailPage />);
    expect(await screen.findByText("Memuat percakapan…")).toBeTruthy();
  });
});

describe("/portal/tickets/[id] draf per tab dan keterangan mode", () => {
  const editor = () => screen.getByLabelText("Balasan") as HTMLTextAreaElement;
  const type = (html: string) => fireEvent.change(editor(), { target: { value: html } });
  const sendButton = () => screen.getByRole("button", { name: "Kirim" }) as HTMLButtonElement;
  const openTab = (name: RegExp) => fireEvent.click(screen.getByRole("tab", { name }));
  const NOTE = /Catatan internal/;
  const PUBLIC = /Percakapan dengan customer/;
  const sent = (n = 0) => api.upload.mock.calls[n][1] as FormData;

  it("catatan internal yang belum dikirim tidak ikut ke tab customer", async () => {
    render(<TicketDetailPage />);
    await screen.findByRole("tablist");

    openTab(NOTE);
    type("<p>customer ini rewel</p>");
    const noteEditor = editor();
    openTab(PUBLIC);

    expect(editor().value).toBe("<p></p>");
    expect(sendButton().disabled).toBe(true);
    // Editor baru per tab: riwayat Urungkan (Ctrl+Z) tidak membawa isi tab lain.
    expect(editor()).not.toBe(noteEditor);

    type("<p>Kami cek dulu</p>");
    fireEvent.click(sendButton());
    await waitFor(() => expect(api.upload).toHaveBeenCalledTimes(1));
    expect(sent().get("body")).toBe("<p>Kami cek dulu</p>");
    expect(sent().has("is_internal")).toBe(false);

    // Hanya draf tab aktif yang dikosongkan.
    await waitFor(() => expect(editor().value).toBe("<p></p>"));
    openTab(NOTE);
    expect(editor().value).toBe("<p>customer ini rewel</p>");
  });

  it("mengirim catatan tidak menghapus draf balasan customer", async () => {
    render(<TicketDetailPage />);
    await screen.findByRole("tablist");

    type("<p>balasan setengah jadi</p>");
    openTab(NOTE);
    expect(editor().value).toBe("<p></p>");
    type("<p>cek besok</p>");
    fireEvent.click(sendButton());
    await waitFor(() => expect(api.upload).toHaveBeenCalledTimes(1));
    expect(sent().get("body")).toBe("<p>cek besok</p>");
    expect(sent().get("is_internal")).toBe("1");

    await waitFor(() => expect(editor().value).toBe("<p></p>"));
    openTab(PUBLIC);
    expect(editor().value).toBe("<p>balasan setengah jadi</p>");
  });

  it("lampiran ikut terpisah: tiap tab mengirim dan mengosongkan antreannya sendiri", async () => {
    api.uploadIds = [[11], [22]];
    render(<TicketDetailPage />);
    await screen.findByRole("tablist");
    const ids = () => screen.getByTestId("pilih-lampiran").dataset.ids;

    expect(ids()).toBe("11");
    openTab(NOTE);
    expect(ids()).toBe("22");
    fireEvent.click(sendButton());
    await waitFor(() => expect(api.upload).toHaveBeenCalledTimes(1));
    expect(sent().getAll("upload_ids[]")).toEqual(["22"]);
    await waitFor(() => expect(api.queues[1].clear).toHaveBeenCalledTimes(1));
    expect(api.queues[0].clear).not.toHaveBeenCalled();
  });

  it("Draf AI mengisi balasan customer saja", async () => {
    api.aiDraft = true;
    render(<TicketDetailPage />);

    fireEvent.click(await screen.findByTestId("draf-ai"));
    expect(editor().value).toBe("<p>isi draf</p>");
    openTab(NOTE);
    expect(editor().value).toBe("<p></p>");
  });

  it("pesan gagal kirim tidak terbawa ke tab lain, drafnya tetap ada", async () => {
    api.upload.mockRejectedValue(new Error("Server sibuk"));
    render(<TicketDetailPage />);
    await screen.findByRole("tablist");

    type("<p>halo</p>");
    fireEvent.click(sendButton());
    expect(await screen.findByText("Server sibuk")).toBeTruthy();
    expect(editor().value).toBe("<p>halo</p>");
    openTab(NOTE);
    expect(screen.queryByText("Server sibuk")).toBeNull();
  });

  it("keterangan mode tepat di atas kotak tulis berganti sesuai tab", async () => {
    render(<TicketDetailPage />);
    await screen.findByRole("tablist");

    const reply = screen.getByText("Balasan untuk customer");
    expect(reply.className).toContain("text-[var(--k-ink)]");
    expect(before(reply, editor())).toBe(true);

    openTab(NOTE);
    const note = screen.getByText("Catatan internal, tidak terlihat customer");
    expect(note.className).toContain("bg-[var(--k-marigold-2)]");
    expect(note.className).toContain("text-[#7a4a06]");
    expect(before(note, editor())).toBe(true);
    expect(before(screen.getByTestId("sebut-rekan"), note)).toBe(true);
    expect(screen.queryByText("Balasan untuk customer")).toBeNull();
  });

  it("customer hanya melihat Balasan Anda", async () => {
    asCustomer();
    render(<TicketDetailPage />);

    expect(before(await screen.findByText("Balasan Anda"), editor())).toBe(true);
    expect(document.body.textContent).not.toMatch(/Catatan internal|Balasan untuk customer/);
  });
});

describe("/portal/tickets/[id] tiket internal dan akun belum dikenali", () => {
  const sendButton = () => screen.queryByRole("button", { name: "Kirim" });

  it("tiket internal: tab Percakapan tim dan Balasan untuk tim, tanpa sebutan customer", async () => {
    api.extra = { is_internal: true, team_group: { id: 7, name: "RND" } };
    render(<TicketDetailPage />);

    expect(await screen.findByRole("tab", { name: "Percakapan tim" })).toBeTruthy();
    expect(screen.getByText("Balasan untuk tim")).toBeTruthy();
    expect(screen.queryByText(/Percakapan dengan customer|Balasan untuk customer/)).toBeNull();
  });

  it("tiket biasa: teks tetap", async () => {
    render(<TicketDetailPage />);

    expect(await screen.findByRole("tab", { name: "Percakapan dengan customer" })).toBeTruthy();
    expect(screen.getByText("Balasan untuk customer")).toBeTruthy();
    expect(screen.queryByText(/Percakapan tim|Balasan untuk tim/)).toBeNull();
  });

  it("akun gagal dimuat: tanpa kotak tulis dan tombol kirim, muncul lagi setelah dikenali", async () => {
    api.meFails = true;
    render(<TicketDetailPage />);

    await screen.findByText("Akun tidak bisa dimuat. Muat ulang halaman ini.");
    await screen.findByText("Belum ada percakapan.");
    expect(screen.queryByLabelText("Balasan")).toBeNull();
    expect(screen.queryByTestId("pilih-lampiran")).toBeNull();
    expect(sendButton()).toBeNull();

    api.meFails = false;
    fireEvent.click(screen.getByRole("button", { name: "Muat ulang" }));
    expect(await screen.findByLabelText("Balasan")).toBeTruthy();
    expect(sendButton()).toBeTruthy();
  });

  it("akun masih dimuat: kotak tulis menunggu; customer yang memuat ulang tidak kehilangan kotak tulisnya", async () => {
    asCustomer();
    let open = () => {};
    api.meGate = new Promise<void>((r) => (open = r));
    render(<TicketDetailPage />);

    await screen.findByText("Belum ada percakapan.");
    expect(screen.queryByLabelText("Balasan")).toBeNull();
    expect(sendButton()).toBeNull();

    open();
    expect(await screen.findByLabelText("Balasan")).toBeTruthy();

    api.meGate = new Promise<void>((r) => (open = r));
    fireEvent.click(screen.getByRole("button", { name: "Muat ulang" }));
    await screen.findByText("Belum ada percakapan.");
    expect(screen.getByLabelText("Balasan")).toBeTruthy();
    expect(screen.getByText("Balasan Anda")).toBeTruthy();
    open();
    await waitFor(() => expect(screen.getByRole("navigation", { name: "Remah roti" })).toBeTruthy());
  });
});

describe("/portal/tickets/[id] kepala halaman staf", () => {
  it("judul h1 40 px, nomor tiket, lencana status, dan pelacak besar", async () => {
    api.extra = { closed_at: null };
    render(<TicketDetailPage />);

    const title = await screen.findByRole("heading", { level: 1, name: "Koneksi putus" });
    expect(title.className).toContain("text-[40px]");
    expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
    const header = screen.getByTestId("ticket-header");
    expect(within(header).getByText("TCK-5")).toBeTruthy();
    expect(within(header).getByText("Terbuka")).toBeTruthy();
    const track = await screen.findByRole("img", { name: "Status: Dikerjakan" });
    expect(track.dataset.size).toBe("lg");
    expect(track.dataset.tone).toBe("petrol");
    expect(within(track).getByText("oleh Andi Engineer")).toBeTruthy();
  });

  it("tiket internal: pelacak ungu; pesan pelapor sendiri belum dihitung dikerjakan", async () => {
    api.extra = { is_internal: true, assignee: null, creator: { id: 2, name: "Andi Engineer" }, team_group: { id: 7, name: "RND" } };
    api.comments = [comment(1, "Tambahan dari pelapor")];
    render(<TicketDetailPage />);

    await screen.findByText("Tambahan dari pelapor");
    const track = await screen.findByRole("img", { name: "Status: Diterima" });
    expect(track.dataset.tone).toBe("violet");
    expect(screen.queryByRole("heading", { name: "SLA tiket ini" })).toBeNull();
  });

  it("hanya Tutup tiket yang berwarna penuh; Kembali, Muat ulang, Tutup tiket, dan Lempar bekerja; Unduh PDF dan Ganti PIC tampil", async () => {
    api.extra = { can_transfer: true, can_change_pic: true };
    render(<TicketDetailPage />);
    const actions = await screen.findByTestId("ticket-actions");

    const close = await within(actions).findByRole("button", { name: "Tutup tiket" });
    expect(close.className).toContain("bg-red-600");
    for (const name of ["Muat ulang", "Lempar ke Divisi Lain", "Kembali"]) {
      const cls = within(actions).getByRole("button", { name }).className;
      expect(cls).toContain("bg-white");
      expect(cls).toContain("rounded-[10px]");
    }
    expect(within(actions).getByRole("button", { name: "Unduh PDF" })).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Penugasan" }).dataset.gantiPic).toBe("true");

    fireEvent.click(within(actions).getByRole("button", { name: "Kembali" }));
    expect(router.push).toHaveBeenCalledWith("/portal/tickets");

    api.calls = [];
    fireEvent.click(within(actions).getByRole("button", { name: "Muat ulang" }));
    await waitFor(() => expect(api.calls).toContain("GET /tickets/5/comments"));
    await waitFor(() => expect((within(actions).getByRole("button", { name: "Tutup tiket" }) as HTMLButtonElement).disabled).toBe(false));

    fireEvent.click(within(actions).getByRole("button", { name: "Tutup tiket" }));
    await waitFor(() => expect(api.calls).toContain("PATCH /tickets/5/close"));
    await waitFor(() => expect(screen.queryByText("Menutup tiket…")).toBeNull());

    fireEvent.click(await within(actions).findByRole("button", { name: "Lempar ke Divisi Lain" }));
    expect(await screen.findByRole("dialog", { name: "Lempar Tiket ke Divisi Lain" })).toBeTruthy();
    expect(api.calls).toContain("GET /portal/transfer-targets/5");
  });

  it("akun gagal dimuat: pesan dan tombol Muat ulang; tanpa baris fakta dan kolom staf", async () => {
    api.meFails = true;
    api.extra = { work: null, can_set_work_hours: true };
    api.comments = [comment(1, "Balasan publik"), comment(2, "Catatan rahasia", { is_internal: true })];
    render(<TicketDetailPage />);

    const header = screen.getByTestId("ticket-header");
    const alert = await within(header).findByRole("alert");
    expect(alert.textContent).toContain("Akun tidak bisa dimuat. Muat ulang halaman ini.");
    await screen.findByText("Balasan publik");
    expect(screen.queryByLabelText("Ringkasan tiket")).toBeNull();
    expect(screen.queryByTestId("staff-aside")).toBeNull();
    expect(document.body.textContent).not.toMatch(/SLA|jam pengerjaan|catatan/i);

    api.meFails = false;
    fireEvent.click(screen.getByRole("button", { name: "Muat ulang" }));
    expect(await screen.findByTestId("staff-aside")).toBeTruthy();
    expect(screen.queryByRole("alert")).toBeNull();
    expect(screen.getByLabelText("Ringkasan tiket")).toBeTruthy();
  });

  it("tanpa izin: Tutup tiket dan Lempar tidak tampil, Ganti PIC tidak diizinkan", async () => {
    api.extra = { can_close: false, can_transfer: false, can_change_pic: false };
    render(<TicketDetailPage />);

    expect((await screen.findByRole("heading", { name: "Penugasan" })).dataset.gantiPic).toBe("false");
    expect(screen.queryByRole("button", { name: /Tutup tiket|Lempar/ })).toBeNull();
  });
});

describe("/portal/tickets/[id] teks Indonesia", () => {
  const english = /conversation|ticket |\bclosed\b|attachment/i;

  it("memuat, lalu percakapan kosong", async () => {
    render(<TicketDetailPage />);
    expect(screen.getByText("Memuat tiket…")).toBeTruthy();
    expect(document.body.textContent).not.toMatch(english);

    expect(await screen.findByText("Belum ada percakapan.")).toBeTruthy();
    expect(document.body.textContent).not.toMatch(english);
  });

  it("tidak ditemukan", async () => {
    api.missing = true;
    render(<TicketDetailPage />);
    expect((await screen.findAllByText("Tiket tidak ditemukan.")).length).toBeGreaterThan(0);
    expect(document.body.textContent).not.toMatch(english);
  });

  it("tertutup", async () => {
    asCustomer();
    api.status = "closed";
    render(<TicketDetailPage />);
    await screen.findByText(/Tiket ini sudah ditutup\./);
    expect(document.body.textContent).not.toMatch(english);
  });

  it("judul kartu bukan huruf kapital semua", async () => {
    render(<TicketDetailPage />);
    const title = await screen.findByRole("heading", { name: "Percakapan" });
    expect(title.className).toContain("text-base");
    expect(title.className).toContain("font-bold");
    expect(title.className).not.toMatch(/uppercase|tracking-widest/);
  });
});
