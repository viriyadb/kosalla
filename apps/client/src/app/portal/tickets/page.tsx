"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Ticket as TicketIcon, CheckCircle2, Timer, FileDown, ChevronLeft, ChevronRight } from "lucide-react";
import { apiFetch } from "@/lib/api";
import { cn } from "@/lib/utils";
import { formatDurationShort } from "@/lib/dashboard";
import { ReportPdfDialog } from "@/components/portal/ReportPdfDialog";
import { priorityLabel } from "@/lib/priority";
import CustomerTicketList from "@/components/portal/tickets/CustomerTicketList";
import { useClientSession } from "@/hooks/useClientSession";

type Ticket = {
  id: number;
  ticket_number: string;
  subject: string;
  status: string;
  created_at: string;
  first_response_at?: string | null;
  priority?: string | null;
  inventory_item?: { id: number; name: string } | null;
  inventory_item_name?: string | null;
  category?: string | null;
};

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

type MeUser = { master_role_id?: number | null; master_role?: string | null };

/** Export PDF (fitur 6) hanya untuk superadmin & staf Viriya. */
function canExportPdf(me: MeUser | null): boolean {
  const id = Number(me?.master_role_id ?? 0);
  const name = String(me?.master_role ?? "").toLowerCase();
  return id === 1 || id === 2 || name === "superadmin" || name === "viriyastaff";
}

function fmtDate(iso: string) {
  try {
    return new Date(iso).toLocaleDateString("id-ID", {
      day: "numeric",
      month: "short",
      year: "numeric",
    });
  } catch {
    return iso;
  }
}

/** Label status yang tampil; nilai yang dikirim ke API tetap aslinya. */
const STATUS_LABEL: Record<string, string> = {
  open: "Terbuka",
  in_progress: "Sedang dikerjakan",
  pending: "Menunggu",
  resolved: "Selesai",
  closed: "Ditutup",
  close: "Ditutup",
};

function StatusBadge({ status }: { status: string }) {
  const s = status?.toLowerCase();
  const cls =
    s === "closed"
      ? "bg-red-100 text-red-700"
      : s === "open"
      ? "bg-green-100 text-green-700"
      : s === "pending"
      ? "bg-yellow-100 text-yellow-700"
      : "bg-blue-100 text-blue-700";
  return (
    <span className={cn("inline-flex rounded-full px-2.5 py-1 text-xs font-semibold", cls)}>
      • {STATUS_LABEL[s] ?? status}
    </span>
  );
}

function StatCard({
  icon,
  iconBg,
  iconColor,
  value,
  label,
}: {
  icon: React.ReactNode;
  iconBg: string;
  iconColor: string;
  value: string;
  label: string;
}) {
  return (
    <div className="flex items-center gap-4 rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
      <div className={cn("flex size-11 shrink-0 items-center justify-center rounded-xl", iconBg, iconColor)}>
        {icon}
      </div>
      <div>
        <p className="text-3xl font-extrabold leading-tight text-slate-900">{value}</p>
        <p className="text-sm text-slate-500">{label}</p>
      </div>
    </div>
  );
}

/** Customer: "Tiket saya" gaya Lacak tiket (redesign §6.4); staf: daftar tiket lama. */
export default function TicketHistoryPage() {
  const { loading, user } = useClientSession();
  if (loading) return <p className="text-sm text-[var(--k-muted)]">Memuat…</p>;
  return Number(user?.master_role_id) === 3 ? <CustomerTicketList /> : <StaffTicketList />;
}

function StaffTicketList() {
  const router = useRouter();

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
  const [activeTab, setActiveTab] = useState<"all" | "open" | "closed">("all");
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

  const didInitRef = useRef(false);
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
    tab?: "all" | "open" | "closed";
    page?: number;
    rows?: number;
    search?: string;
    org?: number | "";
    year?: number | "";
  } = {}) {
    const _tab = opts.tab ?? activeTab;
    const _page = opts.page ?? currentPage;
    const _perPage = opts.rows ?? perPage;
    const _q = opts.search ?? q;
    const _orgId = opts.org !== undefined ? opts.org : orgId;
    const _year = opts.year !== undefined ? opts.year : year;
    const seq = ++listSeqRef.current;

    setLoading(true);
    setError("");
    try {
      const qs = new URLSearchParams();
      qs.set("per_page", String(_perPage));
      qs.set("page", String(_page));
      if (_tab !== "all") qs.set("status", _tab);
      if (_q.trim()) qs.set("q", _q.trim());
      if (_orgId !== "") qs.set("org_id", String(_orgId));
      if (_year !== "") qs.set("year", String(_year));

      const json = await apiFetch<Paginated<Ticket>>(`/portal/tickets?${qs.toString()}`);
      if (seq !== listSeqRef.current) return;

      const years = json?.years ?? [];
      setYearOptions(years);
      if (_year !== "" && !years.includes(_year)) {
        // Tahun terpilih tidak ada di organisasi ini: kembali ke "Semua tahun" dan muat ulang.
        handleYearChange("", _orgId);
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
  function handleYearChange(next: number | "", org: number | "" = orgId) {
    setYear(next);
    setCurrentPage(1);
    loadTickets({ year: next, page: 1, org });
    loadStats(org, next);
  }

  // Tab change: reset page to 1 and reload immediately with new tab
  function handleTabChange(tab: "all" | "open" | "closed") {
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
    Promise.all([loadStats(), loadTickets()]).finally(() => {
      didInitRef.current = true;
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!didInitRef.current) return;
    // orgId === "" = "All Organizations" → tetap fetch (lintas-org untuk viriyastaff)
    loadTickets({ org: orgId });
    loadStats(orgId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [orgId]);

  useEffect(() => {
    if (!didInitRef.current) return;
    loadTickets({ page: currentPage, rows: perPage });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentPage, perPage]);

  // Client-side search filter
  const filtered = useMemo(() => {
    const qq = q.trim().toLowerCase();
    return tickets.filter((t) => {
      if (!qq) return true;
      return (
        t.subject?.toLowerCase().includes(qq) ||
        String(t.id).includes(qq) ||
        t.ticket_number?.toLowerCase().includes(qq)
      );
    });
  }, [tickets, q]);

  // Rentang tiket di halaman ini, mis. "26–50 dari 250 tiket".
  const rangeStart = (currentPage - 1) * perPage + 1;
  const rangeEnd = rangeStart + tickets.length - 1;
  const pageBtnCls =
    "inline-flex size-8 items-center justify-center rounded-lg border border-slate-300 bg-white text-slate-600 transition-colors hover:bg-slate-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-teal-500 disabled:opacity-40 disabled:hover:bg-white";

  // Tab counts (from stats data)
  const tabCounts = {
    all: statsData.open + statsData.closed,
    open: statsData.open,
    closed: statsData.closed,
  };

  return (
    <div className="space-y-5">
      {/* 3 Stat Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <StatCard
          icon={<TicketIcon className="size-5" />}
          iconBg="bg-teal-50"
          iconColor="text-teal-600"
          value={statsLoading ? "…" : statsFailed ? "–" : String(statsData.open)}
          label="Tiket terbuka"
        />
        <StatCard
          icon={<CheckCircle2 className="size-5" />}
          iconBg="bg-rose-50"
          iconColor="text-rose-500"
          value={statsLoading ? "…" : statsFailed ? "–" : String(statsData.closed)}
          label="Tiket ditutup"
        />
        <StatCard
          icon={<Timer className="size-5" />}
          iconBg="bg-sky-50"
          iconColor="text-sky-600"
          value={statsLoading ? "…" : statsFailed ? "–" : formatDurationShort(statsData.avgResponseMs)}
          label="Rata-rata balasan pertama"
        />
      </div>

      {/* Search + Org filter + Refresh */}
      <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
        <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
          <div className="flex flex-col gap-2 md:flex-row md:items-center md:flex-wrap">
            <input
              className="w-full md:w-[280px] lg:w-[360px] rounded-lg border border-slate-300 px-4 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-teal-500 focus:border-transparent transition-all placeholder-slate-400"
              placeholder="Cari nomor atau judul tiket"
              value={q}
              onChange={(e) => setQ(e.target.value)}
            />

            {orgOptions.length > 0 ? (
              <select
                className="w-full md:w-[200px] rounded-lg border border-slate-300 px-4 py-2 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-teal-500 transition-all"
                value={orgId === "" ? "" : String(orgId)}
                onChange={(e) => {
                  const val = e.target.value;
                  setOrgId(val ? Number(val) : "");
                }}
              >
                <option value="">Semua organisasi</option>
                {orgOptions.map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.name}
                  </option>
                ))}
              </select>
            ) : (
              orgName !== "-" && (
                <div className="flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-700 font-medium">
                  🏢 {orgName}
                </div>
              )
            )}

            <select
              aria-label="Tahun"
              className="w-full md:w-[200px] rounded-lg border border-slate-300 px-4 py-2 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-teal-500 transition-all"
              value={year === "" ? "" : String(year)}
              onChange={(e) => handleYearChange(e.target.value ? Number(e.target.value) : "")}
            >
              <option value="">Semua tahun</option>
              {yearOptions.map((y) => (
                <option key={y} value={y}>
                  {y}
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-center gap-2">
            {canExport && (
              <button
                type="button"
                className="inline-flex items-center gap-1.5 rounded-lg border border-teal-300 bg-teal-50 px-4 py-2 text-sm font-medium text-teal-700 hover:bg-teal-100 transition-colors shadow-sm"
                onClick={() => setPdfOpen(true)}
              >
                <FileDown className="size-4" />
                Unduh PDF
              </button>
            )}
            <button
              type="button"
              className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 transition-colors shadow-sm disabled:opacity-60"
              onClick={() => loadTickets()}
              disabled={loading}
            >
              Muat ulang
            </button>
          </div>
        </div>
      </div>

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

      {/* Ticket table card */}
      <div className="rounded-xl border border-slate-200 bg-white shadow-sm overflow-hidden">
        {/* Tabs + per-page */}
        <div className="border-b border-slate-200 px-5 pt-4 pb-0 flex items-end justify-between gap-4">
          <div className="flex gap-1">
            {(["all", "open", "closed"] as const).map((tab) => (
              <button
                key={tab}
                onClick={() => handleTabChange(tab)}
                className={cn(
                  "flex items-center gap-1.5 px-4 py-2.5 text-sm font-medium border-b-2 transition-colors -mb-px",
                  activeTab === tab
                    ? "border-teal-600 text-teal-700"
                    : "border-transparent text-slate-500 hover:text-slate-700"
                )}
              >
                <span className="capitalize">{tab === "all" ? "Semua" : tab === "open" ? "Terbuka" : "Ditutup"}</span>
                {!statsLoading && !statsFailed && (
                  <span
                    className={cn(
                      "rounded-full px-1.5 py-0.5 text-xs font-semibold",
                      activeTab === tab
                        ? "bg-teal-100 text-teal-700"
                        : "bg-slate-100 text-slate-500"
                    )}
                  >
                    {tabCounts[tab]}
                  </span>
                )}
              </button>
            ))}
          </div>

          {tickets.length > 0 && (
            <div className="flex items-center gap-2 pb-2">
              <label htmlFor="tickets-per-page" className="text-xs text-slate-500">Tampilkan</label>
              <select
                id="tickets-per-page"
                className="rounded border border-slate-300 px-2 py-1 text-xs bg-white focus:outline-none focus:ring-1 focus:ring-teal-500"
                value={perPage}
                onChange={(e) => {
                  // Jumlah baris berubah: mulai lagi dari halaman 1 supaya tidak jatuh di halaman kosong.
                  setPerPage(Number(e.target.value));
                  setCurrentPage(1);
                }}
              >
                {[10, 25, 50, 100].map((n) => (
                  <option key={n} value={n}>{n}</option>
                ))}
              </select>
            </div>
          )}
        </div>

        {error && (
          <div className="p-4 text-sm text-red-700 bg-red-50 border-b border-red-200">
            ⚠️ {error}
          </div>
        )}

        {loading ? (
          <div className="p-10 text-center text-sm text-slate-400">Memuat tiket...</div>
        ) : filtered.length === 0 ? (
          <div className="p-10 text-center text-sm text-slate-400">
            <div className="mb-2 text-3xl">📭</div>
            Belum ada tiket.
          </div>
        ) : (
          <div className="overflow-auto">
            <table className="min-w-full text-sm">
              <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
                <tr>
                  <th className="text-left px-5 py-3 text-xs font-semibold uppercase tracking-wide">Nomor tiket</th>
                  <th className="text-left px-5 py-3 text-xs font-semibold uppercase tracking-wide">Judul</th>
                  <th className="text-left px-5 py-3 text-xs font-semibold uppercase tracking-wide">Status</th>
                  <th className="text-left px-5 py-3 text-xs font-semibold uppercase tracking-wide">Prioritas</th>
                  <th className="text-left px-5 py-3 text-xs font-semibold uppercase tracking-wide">Produk</th>
                  <th className="text-left px-5 py-3 text-xs font-semibold uppercase tracking-wide">Dibuat</th>
                  <th className="px-5 py-3" />
                </tr>
              </thead>
              <tbody>
                {filtered.map((t) => (
                  <tr
                    key={t.id}
                    className="border-t border-slate-100 hover:bg-slate-50 cursor-pointer transition-colors"
                    onClick={() => router.push(`/portal/tickets/${t.id}`)}
                  >
                    <td className="px-5 py-3.5 font-mono text-xs font-semibold text-slate-600">
                      {t.ticket_number}
                    </td>
                    <td className="px-5 py-3.5 font-medium text-slate-900 max-w-[200px] truncate">
                      {t.subject}
                    </td>
                    <td className="px-5 py-3.5">
                      <StatusBadge status={t.status} />
                    </td>
                    <td className="px-5 py-3.5 text-slate-600">
                      {t.priority ? (
                        <span
                          className={cn(
                            "inline-flex rounded-full px-2.5 py-0.5 text-xs font-semibold",
                            t.priority?.toLowerCase() === "high"
                              ? "bg-red-100 text-red-700"
                              : t.priority?.toLowerCase() === "medium"
                              ? "bg-yellow-100 text-yellow-700"
                              : "bg-slate-100 text-slate-600"
                          )}
                        >
                          {priorityLabel(t.priority)}
                        </span>
                      ) : (
                        <span className="text-slate-400 italic text-xs">—</span>
                      )}
                    </td>
                    <td className="px-5 py-3.5 text-slate-600 text-xs">
                      {t.inventory_item?.name ??
                        t.inventory_item_name ??
                        t.category ?? (
                          <span className="text-slate-400 italic">—</span>
                        )}
                    </td>
                    <td className="px-5 py-3.5 text-slate-500 text-xs whitespace-nowrap">
                      {fmtDate(t.created_at)}
                    </td>
                    <td className="px-5 py-3.5">
                      <span className="text-slate-400 text-base">›</span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {/* Halaman: rentang tiket yang tampil + sebelumnya / berikutnya */}
        {!loading && tickets.length > 0 && (
          <div className="flex items-center justify-between border-t border-slate-200 bg-slate-50 px-5 py-3 text-sm text-slate-600">
            <span className="tabular-nums">{`${rangeStart}–${rangeEnd} dari ${Math.max(totalRows, rangeEnd)} tiket`}</span>
            {totalPages > 1 && (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  aria-label="Halaman sebelumnya"
                  disabled={currentPage <= 1}
                  onClick={() => setCurrentPage(currentPage - 1)}
                  className={pageBtnCls}
                >
                  <ChevronLeft className="size-4" />
                </button>
                <span className="tabular-nums">{`${currentPage} / ${totalPages}`}</span>
                <button
                  type="button"
                  aria-label="Halaman berikutnya"
                  disabled={currentPage >= totalPages}
                  onClick={() => setCurrentPage(currentPage + 1)}
                  className={pageBtnCls}
                >
                  <ChevronRight className="size-4" />
                </button>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
