import { apiFetch } from "@/lib/api";

/** Larik biasa; `truncated` + `total` (dari server) hanya diisi bila berhenti di `maxPages`. */
export type AllRows<T> = T[] & { truncated?: boolean; total?: number };

type Options = {
  /** Batas aman jumlah halaman yang diminta. */
  maxPages?: number;
  /** Pembungkus fetch milik modul pemanggil (token, alamat API, pesan galatnya sendiri). */
  fetcher?: (path: string) => Promise<unknown>;
};

type Page = { data?: unknown; last_page?: number; total?: number };

/**
 * Memuat semua halaman sebuah daftar. Menerima paginator Laravel ({ data, current_page, last_page }),
 * paginator yang dibungkus lagi ({ data: paginator }, seperti kontrak), maupun larik biasa.
 * Satu halaman gagal = seluruhnya gagal, supaya daftar yang tidak lengkap tidak dikira lengkap.
 */
export async function fetchAllPages<T>(path: string, { maxPages = 20, fetcher = apiFetch }: Options = {}): Promise<AllRows<T>> {
  const rows: AllRows<T> = [];
  // Baris bisa bergeser ke halaman berikutnya bila ada data baru selama dimuat.
  const seen = new Set<unknown>();

  for (let page = 1; ; page++) {
    const json = await fetcher(`${path}${path.includes("?") ? "&" : "?"}page=${page}`);
    const { items, lastPage, total } = readPage(json);

    for (const item of items as T[]) {
      const id = (item as { id?: unknown } | null)?.id;
      if (id !== undefined && seen.has(id)) continue;
      seen.add(id);
      rows.push(item);
    }

    if (page >= lastPage) return rows;
    if (page >= maxPages) {
      rows.truncated = true;
      rows.total = total;
      return rows;
    }
  }
}

function readPage(json: unknown): { items: unknown[]; lastPage: number; total?: number } {
  if (Array.isArray(json)) return { items: json, lastPage: 1 };
  const page = json as Page | null | undefined;
  if (Array.isArray(page?.data)) return { items: page.data, lastPage: page.last_page ?? 1, total: page.total };
  return page?.data ? readPage(page.data) : { items: [], lastPage: 1 };
}

/** Sama, dalam bentuk { data } yang dibaca halaman Admin. */
export async function fetchAllAsPage<T>(path: string, options?: Options) {
  const rows = await fetchAllPages<T>(path, options);
  return { data: rows as T[], total: rows.total, truncated: rows.truncated };
}
