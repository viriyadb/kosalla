"use client";

import { useEffect, useRef, useState } from "react";
import { apiFetch } from "@/lib/api";
import { ReportPdfDialog } from "@/components/portal/ReportPdfDialog";
import CustomerTicketList from "@/components/portal/tickets/CustomerTicketList";
import StaffTicketList, { type StaffTicketRow as Ticket } from "@/components/portal/tickets/StaffTicketList";
import type { ListStage } from "@/lib/portal-tickets";
import { useClientSession } from "@/hooks/useClientSession";

type Paginated<T> = {
  data: T[];
  current_page: number;
  last_page: number;
  per_page: number;
  total: number;
  organization?: { id: number; name: string };
  organizations?: Array<{ id: number; name: string }>;
  /** tahun yang punya tiket di cakupan organisasi terpilih, menurun */
  years?: number[];
  /** hitungan seluruh tiket yang cocok (organisasi + tahun), tidak terpotong per_page */
  stage_counts?: { berjalan: number; selesai: number; semua: number };
};

/** Jeda setelah ketikan terakhir di kotak cari sebelum daftar dimuat ulang. */
const SEARCH_DELAY_MS = 300;

type MeUser = { master_role_id?: number | null; master_role?: string | null };

/** Export PDF (fitur 6) hanya untuk superadmin & staf Viriya. */
function canExportPdf(me: MeUser | null): boolean {
  const id = Number(me?.master_role_id ?? 0);
  const name = String(me?.master_role ?? "").toLowerCase();
  return id === 1 || id === 2 || name === "superadmin" || name === "viriyastaff";
}

/** Customer: "Tiket saya" gaya Lacak tiket (redesign §6.4); staf: daftar tiket gaya baru (SPEC 2026-12-28). */
export default function TicketHistoryPage() {
  const { loading, user } = useClientSession();
  if (loading) return <p className="text-sm text-[var(--k-muted)]">Memuat…</p>;
  const role = Number(user?.master_role_id);
  if (role === 3) return <CustomerTicketList />;
  if (role === 1 || role === 2) return <StaffTickets />;
  // Sesi gagal dimuat atau peran tak dikenal: jangan jatuh ke tampilan staf (SLA/PIC bukan untuk customer).
  return (
    <div role="alert" className="flex flex-wrap items-center gap-4 py-6">
      <p className="text-sm text-[var(--k-signal)]">Sesi tidak bisa dimuat. Muat ulang halaman ini.</p>
      <button
        type="button"
        onClick={() => window.location.reload()}
        className="inline-flex min-h-11 items-center rounded-[10px] border border-[var(--k-petrol)] bg-white px-4 text-sm font-semibold text-[var(--k-petrol)] hover:bg-[var(--k-petrol-2)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--k-petrol)]"
      >
        Muat ulang
      </button>
    </div>
  );
}

/** Data dan saringan daftar tiket staf; tampilannya di StaffTicketList. */
function StaffTickets() {
  const [loading, setLoading] = useState(true);
  const [statsLoading, setStatsLoading] = useState(true);
  const [error, setError] = useState("");

  // Paginated table data
  const [tickets, setTickets] = useState<Ticket[]>([]);
  const [currentPage, setCurrentPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [totalRows, setTotalRows] = useState(0);
  const [perPage, setPerPage] = useState(25);

  // Filters
  const [q, setQ] = useState("");
  const [activeTab, setActiveTab] = useState<ListStage>("semua");
  const [orgId, setOrgId] = useState<number | "">("");
  const [orgName, setOrgName] = useState("-");
  const [orgOptions, setOrgOptions] = useState<Array<{ id: number; name: string }>>([]);
  const [year, setYear] = useState<number | "">(""); // "" = semua tahun
  const [yearOptions, setYearOptions] = useState<number[]>([]);

  // Stats (from full ticket list)
  const [statsData, setStatsData] = useState<{
    open: number;
    closed: number;
    avgResponseMs: number | null;
  }>({ open: 0, closed: 0, avgResponseMs: null });
  // Angka gagal dimuat: tampilkan strip, jangan angka dari pilihan sebelumnya.
  const [statsFailed, setStatsFailed] = useState(false);

  // Export PDF report (fitur 6)
  const [canExport, setCanExport] = useState(false);
  const [pdfOpen, setPdfOpen] = useState(false);

  // Kata cari terbaru (dibaca saat permintaan dikirim) dan jeda ketikan yang masih berjalan.
  const searchRef = useRef("");
  const searchTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  // Nomor permintaan terakhir: jawaban lama yang datang terlambat diabaikan.
  const statsSeqRef = useRef(0);
  const listSeqRef = useRef(0);

  // Load stats from full ticket list untuk org yang sedang dipilih.
  // PENTING: kirim org_id supaya kartu & tab counts sinkron dengan tabel,
  // bukan nyangkut di organisasi pribadi user (relevan untuk viriyastaff).
  async function loadStats(org?: number | "", yr?: number | "") {
    const _orgId = org !== undefined ? org : orgId;
    const _year = yr !== undefined ? yr : year;
    const seq = ++statsSeqRef.current;
    setStatsLoading(true);
    try {
      const qs = new URLSearchParams();
      qs.set("per_page", "500");
      if (_orgId !== "") qs.set("org_id", String(_orgId));
      if (_year !== "") qs.set("year", String(_year));

      const json = await apiFetch<Paginated<Ticket>>(`/portal/tickets?${qs.toString()}`);
      if (seq !== statsSeqRef.current) return;
      const all: Ticket[] = json?.data ?? [];

      // API memotong per_page ke 100, jadi Open/Closed diambil dari hitungan API;
      // menghitung baris hanya cadangan bila hitungan itu tidak dikirim.
      const counts = json?.stage_counts;
      const open = counts ? counts.berjalan : all.filter((t) => t.status?.toLowerCase() !== "closed").length;
      const closed = counts ? counts.selesai : all.filter((t) => t.status?.toLowerCase() === "closed").length;

      let totalMs = 0;
      let count = 0;
      for (const t of all) {
        if (t.first_response_at && t.created_at) {
          const ms =
            new Date(t.first_response_at).getTime() - new Date(t.created_at).getTime();
          if (ms > 0) {
            totalMs += ms;
            count++;
          }
        }
      }

      setStatsData({
        open,
        closed,
        avgResponseMs: count > 0 ? totalMs / count : null,
      });
      setStatsFailed(false);
    } catch {
      if (seq === statsSeqRef.current) setStatsFailed(true);
    }
    if (seq === statsSeqRef.current) setStatsLoading(false);
  }

  // Load paginated ticket table — accepts explicit params to avoid stale closure issues
  async function loadTickets(opts: {
    tab?: ListStage;
    page?: number;
    rows?: number;
    org?: number | "";
    year?: number | "";
  } = {}) {
    const _tab = opts.tab ?? activeTab;
    let _page = opts.page ?? currentPage;
    const _perPage = opts.rows ?? perPage;
    const _q = searchRef.current;
    const _orgId = opts.org !== undefined ? opts.org : orgId;
    const _year = opts.year !== undefined ? opts.year : year;
    const seq = ++listSeqRef.current;

    if (searchTimerRef.current) {
      // Kata cari baru belum sempat dimuat: ikut permintaan ini, mulai dari halaman 1.
      clearTimeout(searchTimerRef.current);
      searchTimerRef.current = null;
      _page = 1;
      setCurrentPage(1);
    }

    setLoading(true);
    setError("");
    try {
      const qs = new URLSearchParams();
      qs.set("per_page", String(_perPage));
      qs.set("page", String(_page));
      if (_tab !== "semua") qs.set("stage", _tab);
      if (_q.trim()) qs.set("q", _q.trim());
      if (_orgId !== "") qs.set("org_id", String(_orgId));
      if (_year !== "") qs.set("year", String(_year));

      const json = await apiFetch<Paginated<Ticket>>(`/portal/tickets?${qs.toString()}`);
      if (seq !== listSeqRef.current) return;

      const years = json?.years ?? [];
      setYearOptions(years);
      if (_year !== "" && !years.includes(_year)) {
        // Tahun terpilih tidak ada di organisasi ini: kembali ke "Semua tahun" dan muat ulang.
        setYear("");
        setCurrentPage(1);
        loadTickets({ ...opts, year: "", page: 1 });
        loadStats(_orgId, "");
        return;
      }

      setTickets(json?.data ?? []);
      setTotalPages(json?.last_page ?? 1);
      setTotalRows(json?.total ?? json?.data?.length ?? 0);

      const activeOrg = json?.organization ?? null;
      const orgs = json?.organizations ?? [];
      setOrgOptions(orgs);

      if (activeOrg?.id) {
        setOrgId(activeOrg.id);
        setOrgName(activeOrg.name ?? "-");
      } else {
        // Tidak ada org aktif tunggal = mode "All Organizations".
        // Jangan paksa pilih org pertama — biarkan "" agar tetap lintas-org.
        setOrgName("-");
      }
    } catch (e: any) {
      if (seq === listSeqRef.current) setError(e?.message ?? "Gagal memuat tiket");
    } finally {
      if (seq === listSeqRef.current) setLoading(false);
    }
  }

  // Ganti tahun: daftar kembali ke halaman 1, angka dan hitungan tab ikut tahun yang sama.
  function handleYearChange(next: number | "") {
    setYear(next);
    setCurrentPage(1);
    loadTickets({ year: next, page: 1 });
    loadStats(orgId, next);
  }

  // Ganti organisasi: "" = semua organisasi (lintas-org untuk viriyastaff).
  function handleOrganizationChange(next: number | "") {
    setOrgId(next);
    setCurrentPage(1);
    loadTickets({ org: next, page: 1 });
    loadStats(next);
  }

  function handlePageChange(next: number) {
    setCurrentPage(next);
    loadTickets({ page: next });
  }

  // Jumlah baris berubah: mulai lagi dari halaman 1 supaya tidak jatuh di halaman kosong.
  function handlePerPageChange(rows: number) {
    setPerPage(rows);
    setCurrentPage(1);
    loadTickets({ rows, page: 1 });
  }

  // Cari di server, dari halaman 1 (lihat loadTickets), setelah ketikan berhenti sejenak.
  function handleSearchChange(next: string) {
    setQ(next);
    searchRef.current = next;
    if (searchTimerRef.current) clearTimeout(searchTimerRef.current);
    searchTimerRef.current = setTimeout(() => loadTickets(), SEARCH_DELAY_MS);
  }

  // Tab change: reset page to 1 and reload immediately with new tab
  function handleTabChange(tab: ListStage) {
    setActiveTab(tab);
    setCurrentPage(1);
    loadTickets({ tab, page: 1 });
  }

  // Peran user: tombol Unduh PDF hanya untuk superadmin & staf Viriya.
  useEffect(() => {
    let alive = true;
    apiFetch<{ user: MeUser }>("/auth/me")
      .then((res) => alive && setCanExport(canExportPdf(res?.user ?? null)))
      .catch(() => alive && setCanExport(false));
    return () => {
      alive = false;
    };
  }, []);

  // Init: load stats + tickets in parallel
  useEffect(() => {
    loadStats();
    loadTickets();
    return () => {
      if (searchTimerRef.current) clearTimeout(searchTimerRef.current);
      searchTimerRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <>
      <StaffTicketList
        rows={tickets}
        loading={loading}
        error={error}
        onRetry={() => {
          loadTickets();
          if (statsFailed) loadStats();
        }}
        stats={statsData}
        statsLoading={statsLoading}
        statsFailed={statsFailed}
        stage={activeTab}
        onStageChange={handleTabChange}
        organizations={orgOptions}
        organizationId={orgId}
        organizationName={orgName}
        onOrganizationChange={handleOrganizationChange}
        years={yearOptions}
        year={year}
        onYearChange={handleYearChange}
        search={q}
        onSearchChange={handleSearchChange}
        page={currentPage}
        lastPage={totalPages}
        total={totalRows}
        perPage={perPage}
        pageRows={tickets.length}
        onPageChange={handlePageChange}
        onPerPageChange={handlePerPageChange}
        canExport={canExport}
        onExport={() => setPdfOpen(true)}
        onReload={() => loadTickets()}
      />

      {canExport && (
        <ReportPdfDialog
          open={pdfOpen}
          onOpenChange={setPdfOpen}
          organizations={
            orgOptions.length > 0
              ? orgOptions
              : orgId !== "" && orgName !== "-"
              ? [{ id: orgId, name: orgName }]
              : []
          }
          defaultOrganizationId={orgId}
        />
      )}
    </>
  );
}
