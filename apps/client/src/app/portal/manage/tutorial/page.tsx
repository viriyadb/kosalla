"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import PageTitle from "@/components/portal/PageTitle";
import { apiFetch } from "@/lib/api";
import { cn } from "@/lib/utils";
import { useClientSession } from "@/hooks/useClientSession";

type Product = { id: number; name: string };
type MasterProductsResp = { data: Product[] };

type ArticleRow = {
  id: number;

  organization_id?: number | null;
  organization_name?: string | null;

  product_id: number;
  product_name?: string | null;

  title: string;
  status: string;

  reviewer_id?: number | null;

  submitted_at?: string | null;
  reviewed_at?: string | null;
  rejected_at?: string | null;
  rejected_reason?: string | null;
  published_at?: string | null;

  updated_at?: string | null;

  created_by?: number | null;
  created_by_email?: string | null;

  // ✅ NEW
  published_by_email?: string | null;
};

type Paginated<T> = {
  data: T[];
  current_page: number;
  last_page: number;
  per_page: number;
  total: number;
};

function fmt(dt?: string | null) {
  const d = dt ? new Date(dt) : null;
  if (!d || Number.isNaN(d.getTime())) return "-";
  return d.toLocaleDateString("id-ID", { day: "numeric", month: "short", year: "numeric" });
}

function workflowLabel(a: ArticleRow) {
  const s = String(a.status ?? "").toLowerCase();
  if (s === "draft") return "draft";
  if (s === "rejected") return "rejected";
  if (s === "published") return "published";

  if (s === "review") {
    if (a.reviewed_at && !a.published_at) return "approved";
    return "review";
  }

  return s || "unknown";
}

/** Label status di layar; nilai yang dikirim ke API tetap aslinya. */
const STATUS_LABEL: Record<string, string> = {
  all: "Semua",
  draft: "Draf",
  review: "Menunggu tinjauan",
  approved: "Disetujui",
  published: "Terbit",
  rejected: "Perlu perbaikan",
  unknown: "Tidak diketahui",
};

const BADGE_CLS: Record<string, string> = {
  draft: "bg-[#eceff0] text-[#3c4b4e]",
  review: "bg-[var(--k-marigold-2)] text-[#7a4a06]",
  approved: "bg-white text-[var(--k-petrol)] ring-1 ring-inset ring-[var(--k-petrol)]",
  published: "bg-[var(--k-petrol-2)] text-[var(--k-petrol)]",
  rejected: "bg-[#fbe9e5] text-[#8f2a18]",
};

type Viewer = { id?: number | null; master_role_id?: number | null } | null | undefined;
type Perms = { canCreate: boolean; canReview: boolean; canPublish: boolean };

/**
 * Nama tombol baris. Syaratnya sama dengan tombol di halaman detail (manage/tutorial/[id]):
 * hanya nama tombol, izin sebenarnya tetap diperiksa di sana dan di server.
 */
function rowAction(a: ArticleRow, user: Viewer, perms: Perms): string {
  const label = workflowLabel(a);
  const mine = Boolean(a.created_by && user?.id && Number(a.created_by) === Number(user.id));
  const internalPublisher = perms.canPublish && [1, 2].includes(Number(user?.master_role_id ?? 0));
  const canWrite = (perms.canCreate && mine) || internalPublisher;

  if (label === "published") return perms.canPublish && a.published_at ? "Ubah" : "Buka";
  if (label === "review") {
    const heldByOther = Boolean(a.reviewer_id && user?.id && Number(a.reviewer_id) !== Number(user.id));
    if (perms.canReview && !mine && !heldByOther) return "Tinjau";
    return canWrite ? "Ubah" : "Buka";
  }
  if (label === "draft" && canWrite) return "Lanjutkan";
  if (label === "rejected" && canWrite) return "Perbaiki";
  return "Buka";
}

const FOCUS = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--k-petrol)]";
const SECONDARY = `inline-flex min-h-11 items-center justify-center rounded-[10px] border border-[var(--k-petrol)] bg-white px-4 text-sm font-semibold text-[var(--k-petrol)] hover:bg-[var(--k-petrol-2)] disabled:opacity-60 ${FOCUS}`;
const FIELD = `min-h-11 w-full rounded-[10px] border border-[var(--k-line)] bg-white px-3 text-sm placeholder:text-[var(--k-muted)] ${FOCUS}`;

/** Pilihan daftar (tab bergaris bawah). */
function ViewTab({ active, onClick, children }: { active: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className={cn(
        "min-h-11 border-b-2 text-sm font-semibold transition-colors",
        FOCUS,
        active
          ? "border-[var(--k-petrol)] text-[var(--k-petrol)]"
          : "border-transparent text-[var(--k-muted)] hover:text-[var(--k-ink)]"
      )}
    >
      {children}
    </button>
  );
}

/** Saringan status (tombol bulat). */
function Pill({ active, onClick, children }: { active: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className={cn(
        "min-h-11 rounded-full border px-4 text-sm font-semibold transition-colors",
        FOCUS,
        active
          ? "border-[var(--k-petrol)] bg-[var(--k-petrol)] text-white"
          : "border-[var(--k-line)] bg-white text-[var(--k-ink)] hover:bg-[var(--k-petrol-2)]"
      )}
    >
      {children}
    </button>
  );
}

export default function ManageUserArticlesPage() {
  const { user, perms } = useClientSession();

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const [products, setProducts] = useState<Product[]>([]);
  const [items, setItems] = useState<ArticleRow[]>([]);

  // ✅ search input (debounced)
  const [qInput, setQInput] = useState("");
  const [q, setQ] = useState(""); // debounced value

  const [productId, setProductId] = useState<number | "">("");

  // view:
  const [view, setView] = useState<
    "mine" | "org_drafts" | "org_all" | "review_queue" | "my_reviews" | "ready_publish"
  >("mine");

  // status tab:
  const [tab, setTab] = useState<"all" | "draft" | "review" | "published" | "rejected">("all");

  // ✅ FIX #1: default Show = 10
  const [perPage, setPerPage] = useState(10);

  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [totalRows, setTotalRows] = useState(0);

  // ✅ FIX #2: request guard (hindari response lama overwrite)
  const reqIdRef = useRef(0);

  // ✅ default view:
  // kalau internal (reviewer/publisher) → langsung masuk Org Articles biar bisa lihat semua
  useEffect(() => {
    if (perms.canReview || perms.canPublish) setView("org_all");
    else if (perms.canCreate) setView("mine");
  }, [perms.canCreate, perms.canReview, perms.canPublish]);

  // debounce search input -> q
  useEffect(() => {
    const t = setTimeout(() => {
      setPage(1);
      setQ(qInput.trim());
    }, 350);
    return () => clearTimeout(t);
  }, [qInput]);

  async function loadProducts() {
    try {
      const mp = await apiFetch<MasterProductsResp>("/portal/master-products");
      setProducts(mp?.data ?? []);
    } catch {
      setProducts([]);
    }
  }

  async function loadList() {
    const myReq = ++reqIdRef.current;

    setLoading(true);
    setError("");

    try {
      const qs = new URLSearchParams();
      qs.set("per_page", String(perPage));
      qs.set("page", String(page));

      if (productId !== "") qs.set("product_id", String(productId));
      if (q) qs.set("q", q);

      let endpoint = "";

      // ✅ pakai else-if biar jelas hanya 1 branch
      if (view === "mine") {
        qs.set("mine", "1");
        if (tab !== "all") qs.set("status", tab);
        endpoint = `/portal/user-articles?${qs.toString()}`;
      } else if (view === "org_drafts") {
        qs.set("org_drafts", "1");
        if (tab === "draft" || tab === "rejected") qs.set("status", tab);
        endpoint = `/portal/user-articles?${qs.toString()}`;
      } else if (view === "org_all") {
        qs.set("org_all", "1");
        if (tab !== "all") qs.set("status", tab);
        endpoint = `/portal/user-articles?${qs.toString()}`;
      } else if (view === "review_queue") {
        endpoint = `/portal/user-articles/review/queue?${qs.toString()}`;
      } else if (view === "my_reviews") {
        qs.set("reviewed_by_me", "1");
        endpoint = `/portal/user-articles?${qs.toString()}`;
      } else if (view === "ready_publish") {
        qs.set("ready_publish", "1");
        endpoint = `/portal/user-articles?${qs.toString()}`;
      }

      const json = await apiFetch<Paginated<ArticleRow>>(endpoint);

      // ✅ ignore stale response
      if (myReq !== reqIdRef.current) return;

      setItems(json?.data ?? []);
      setTotalPages(json?.last_page ?? 1);
      setTotalRows(json?.total ?? 0);
    } catch (e: any) {
      if (myReq !== reqIdRef.current) return;

      setError(e?.message ?? "Gagal memuat artikel.");
      setItems([]);
      setTotalPages(1);
      setTotalRows(0);
    } finally {
      if (myReq !== reqIdRef.current) return;
      setLoading(false);
    }
  }

  useEffect(() => {
    loadProducts();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ✅ Single source of truth: reload setiap query state berubah (tanpa double fetch)
  useEffect(() => {
    // saat pindah ke org_drafts, paksa tab valid
    if (view === "org_drafts") {
      if (tab !== "all" && tab !== "draft" && tab !== "rejected") {
        setTab("draft");
        setPage(1);
        return; // tunggu state update, effect akan jalan lagi
      }
    }

    loadList();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [page, perPage, tab, productId, view, q]);

  const filteredClient = useMemo(() => {
    // NOTE: server sudah filter; ini hanya safety
    let arr = items;

    if (productId !== "") {
      arr = arr.filter((x) => Number(x.product_id) === Number(productId));
    }

    const qq = q.trim().toLowerCase();
    if (qq) {
      arr = arr.filter((x) => String(x.title ?? "").toLowerCase().includes(qq));
    }

    return arr;
  }, [items, productId, q]);

  const showMine = perms.canCreate;
  const showOrgDrafts = perms.canReview || perms.canPublish;
  const showOrgAll = perms.canReview || perms.canPublish;
  const showReviewQueue = perms.canReview;
  const showMyReviews = perms.canReview;
  const showReadyPublish = perms.canPublish;

  const openReturn = `/portal/manage/tutorial`;

  /** Tanggal yang relevan untuk daftar yang sedang dibuka. */
  const dateNote = (a: ArticleRow): string => {
    if (view === "review_queue") return `Diajukan ${fmt(a.submitted_at)}`;
    if (view === "ready_publish") return `Ditinjau ${fmt(a.reviewed_at)}`;
    if (view === "my_reviews") return `Ditinjau ${fmt(a.reviewed_at ?? a.rejected_at ?? a.updated_at)}`;
    if (workflowLabel(a) === "published" && a.published_at) return `Diterbitkan ${fmt(a.published_at)}`;
    return `Diperbarui ${fmt(a.updated_at)}`;
  };

  const views = [
    { key: "mine", label: "Artikel saya", show: showMine },
    { key: "org_drafts", label: "Draf Viriya", show: showOrgDrafts },
    { key: "org_all", label: "Artikel organisasi", show: showOrgAll },
    { key: "review_queue", label: "Antrean tinjauan", show: showReviewQueue },
    { key: "my_reviews", label: "Tinjauan saya", show: showMyReviews },
    { key: "ready_publish", label: "Siap terbit", show: showReadyPublish },
  ] as const;

  const statusTabs: readonly (typeof tab)[] =
    view === "mine" || view === "org_all"
      ? ["all", "draft", "review", "published", "rejected"]
      : view === "org_drafts"
      ? ["all", "draft", "rejected"]
      : [];

  const rangeStart = (page - 1) * perPage + 1;

  let body: React.ReactNode;
  if (loading) {
    body = <p className="py-8 text-[var(--k-muted)]">Memuat…</p>;
  } else if (error) {
    body = (
      <p role="alert" className="py-6 text-sm text-[var(--k-signal)]">
        {error}
      </p>
    );
  } else if (filteredClient.length === 0) {
    const filtered = q !== "" || productId !== "" || (statusTabs.length > 0 && tab !== "all");
    body = (
      <p className="py-8 text-[var(--k-muted)]">
        {filtered
          ? "Tidak ada artikel yang cocok."
          : perms.canCreate
          ? "Belum ada artikel. Tulis artikel pertama lewat tombol di atas."
          : "Belum ada artikel."}
      </p>
    );
  } else {
    body = (
      <ul>
        {filteredClient.map((a) => {
          const label = workflowLabel(a);
          const action = rowAction(a, user, perms);
          const href = `/portal/manage/tutorial/${a.id}?return=${encodeURIComponent(openReturn)}`;
          const showOrg = view === "review_queue" || view === "my_reviews" || view === "ready_publish";
          const note = [
            a.product_name,
            a.created_by_email && `ditulis ${a.created_by_email}`,
            showOrg && a.organization_name,
          ]
            .filter(Boolean)
            .join(" · ");
          return (
            <li
              key={a.id}
              className="grid items-center gap-3 border-b border-[var(--k-line)] py-5 md:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)_160px_110px] md:gap-5"
            >
              <div className="min-w-0">
                <Link href={href} className={`break-words text-base font-bold text-[var(--k-ink)] hover:underline ${FOCUS}`}>
                  {a.title}
                </Link>
                {note && <p className="mt-1 break-words text-[13.5px] text-[var(--k-muted)]">{note}</p>}
              </div>
              <div className="min-w-0 text-sm">
                <p>{dateNote(a)}</p>
                {label === "published" && a.published_by_email && (
                  <p className="break-words text-[13px] text-[var(--k-muted)]">oleh {a.published_by_email}</p>
                )}
                {label === "rejected" && a.rejected_reason && (
                  <p className="break-words text-[13px] text-[var(--k-muted)]">Alasan: {a.rejected_reason}</p>
                )}
              </div>
              <div>
                <span
                  data-status={label}
                  className={cn(
                    "inline-flex whitespace-nowrap rounded-full px-3 py-1 text-[13px] font-bold",
                    BADGE_CLS[label] ?? BADGE_CLS.draft
                  )}
                >
                  {STATUS_LABEL[label] ?? label}
                </span>
              </div>
              <Link href={href} aria-label={`${action} ${a.title}`} className={SECONDARY}>
                {action}
              </Link>
            </li>
          );
        })}
      </ul>
    );
  }

  return (
    <div className="max-w-[1040px]">
      <PageTitle
        title="Pengetahuan"
        subtitle="Artikel yang dibaca customer dan dipakai Sala saat menjawab."
        action={
          perms.canCreate ? (
            <Link
              href="/portal/manage/tutorial/new"
              className={`inline-flex min-h-11 items-center justify-center rounded-[10px] bg-[var(--k-petrol)] px-[18px] text-sm font-semibold text-white hover:opacity-90 ${FOCUS}`}
            >
              Tulis artikel
            </Link>
          ) : undefined
        }
      />

      <div role="group" aria-label="Daftar artikel" className="mt-6 flex flex-wrap gap-x-6 border-b border-[var(--k-line)]">
        {views
          .filter((v) => v.show)
          .map((v) => (
            <ViewTab
              key={v.key}
              active={view === v.key}
              onClick={() => {
                setView(v.key);
                setPage(1);
              }}
            >
              {v.label}
            </ViewTab>
          ))}
      </div>

      <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
        {statusTabs.length > 0 && (
          <div role="group" aria-label="Status artikel" className="flex flex-wrap gap-2">
            {statusTabs.map((t) => (
              <Pill
                key={t}
                active={tab === t}
                onClick={() => {
                  setTab(t);
                  setPage(1);
                }}
              >
                {STATUS_LABEL[t]}
              </Pill>
            ))}
          </div>
        )}

        <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
          <select
            aria-label="Produk"
            className={`${FIELD} sm:w-[180px]`}
            value={productId === "" ? "" : String(productId)}
            onChange={(e) => {
              setProductId(e.target.value ? Number(e.target.value) : "");
              setPage(1);
            }}
          >
            <option value="">Semua produk</option>
            {products.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
          <input
            type="search"
            aria-label="Cari judul artikel"
            placeholder="Cari judul artikel"
            className={`${FIELD} sm:w-[220px]`}
            value={qInput}
            onChange={(e) => setQInput(e.target.value)}
          />
          <button type="button" onClick={() => loadList()} disabled={loading} className={SECONDARY}>
            Muat ulang
          </button>
        </div>
      </div>

      <div className="mt-6 border-t-2 border-[var(--k-ink)]">{body}</div>

      {!error && (
        <div className="mt-5 flex flex-wrap items-center justify-between gap-3 text-sm text-[var(--k-muted)]">
          <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
            <div className="flex items-center gap-2">
              <label htmlFor="articles-per-page">Tampilkan</label>
              <select
                id="articles-per-page"
                className={`min-h-11 rounded-[10px] border border-[var(--k-line)] bg-white px-3 text-[var(--k-ink)] ${FOCUS}`}
                value={perPage}
                onChange={(e) => {
                  setPerPage(Number(e.target.value));
                  setPage(1);
                }}
              >
                {[10, 20, 50, 100].map((n) => (
                  <option key={n} value={n}>
                    {n}
                  </option>
                ))}
              </select>
            </div>
            <span className="tabular-nums">
              {loading
                ? "Memuat…"
                : items.length === 0
                ? `${totalRows} artikel`
                : `${rangeStart}–${rangeStart + items.length - 1} dari ${totalRows} artikel`}
            </span>
          </div>

          {totalPages > 1 && (
            <nav aria-label="Halaman" className="flex flex-wrap items-center gap-1.5">
              {Array.from({ length: totalPages }, (_, i) => i + 1).map((p) => (
                <button
                  key={p}
                  type="button"
                  aria-label={`Halaman ${p}`}
                  aria-current={page === p ? "page" : undefined}
                  onClick={() => setPage(p)}
                  className={cn(
                    "min-h-11 min-w-11 rounded-[10px] border px-3 font-semibold tabular-nums",
                    FOCUS,
                    page === p
                      ? "border-[var(--k-petrol)] bg-[var(--k-petrol)] text-white"
                      : "border-[var(--k-line)] bg-white text-[var(--k-ink)] hover:bg-[var(--k-petrol-2)]"
                  )}
                >
                  {p}
                </button>
              ))}
            </nav>
          )}
        </div>
      )}

      {perms.canReview && (
        <p className="mt-5 max-w-[620px] text-[13.5px] text-[var(--k-muted)]">
          Setelah disetujui atau ditolak, artikel hilang dari <b>Antrean tinjauan</b>. Hasilnya ada di{" "}
          <b>Tinjauan saya</b>, dan artikel yang disetujui ada di <b>Siap terbit</b>.
        </p>
      )}
    </div>
  );
}
