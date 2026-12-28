import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";

const { apiFetch, replace } = vi.hoisted(() => ({ apiFetch: vi.fn(), replace: vi.fn() }));
vi.mock("@/lib/api", () => ({ apiFetch }));
vi.mock("@/lib/auth", () => ({ logout: vi.fn().mockResolvedValue(undefined) }));
const router = { replace };
const params = new URLSearchParams();
vi.mock("next/navigation", () => ({ useRouter: () => router, useSearchParams: () => params }));

import AdminUserArticleReviewersPage from "./page";

// Bentuk jawaban AdminUserArticleReviewerController::index (nama di kolom datar).
const PENINJAU = [
  { id: 1, organization_id: null, organization_name: null, product_id: 9, product_name: "Oracle", reviewer_user_id: 5, reviewer_name: "Andi", reviewer_email: "andi@viriya.example" },
  { id: 2, organization_id: 4, organization_name: "PT Sinar Niaga", product_id: 60, product_name: "Zabbix", reviewer_user_id: 6, reviewer_name: "Budi", reviewer_email: "budi@viriya.example" },
];

beforeEach(() => {
  apiFetch.mockReset().mockImplementation(async (path: string, init?: RequestInit) => {
    if (init?.method) return {};
    if (path.startsWith("/admin/master-products")) {
      const page = path.includes("page=2") ? 2 : 1;
      return { data: [page === 1 ? { id: 9, name: "Oracle" } : { id: 60, name: "Zabbix" }], current_page: page, last_page: 2 };
    }
    if (path.startsWith("/admin/organizations")) return { data: [{ id: 4, name: "PT Sinar Niaga" }] };
    if (path.startsWith("/admin/users")) return { data: [{ id: 5, name: "Andi", email: "andi@viriya.example", master_role_id: 2 }] };
    return PENINJAU;
  });
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

async function buka() {
  render(<AdminUserArticleReviewersPage />);
  await screen.findByText("budi@viriya.example");
}

describe("/admin/user-articles/reviewers", () => {
  it("berbahasa Indonesia dan menampilkan nama, bukan nomor", async () => {
    await buka();
    expect(screen.getByRole("heading", { name: "Peninjau artikel" })).toBeTruthy();
    const baris = screen.getAllByRole("row")[2];
    expect(within(baris).getByText("PT Sinar Niaga")).toBeTruthy();
    expect(within(baris).getByText("Zabbix")).toBeTruthy();
    expect(document.body.textContent).not.toMatch(
      /Reviewer|Assign|assignment|Scope|Global|Organization|Product|Search|Picked|Save|Delete|Refresh|Action|Back|Logout|Loading|All|role|#\d/
    );
    expect(screen.getByRole("button", { name: "Simpan" }).className).toContain("bg-[var(--k-petrol");
  });

  it("kedua pilihan produk memuat semua halaman", async () => {
    await buka();
    expect(screen.getAllByRole("option", { name: "Zabbix" })).toHaveLength(2);
  });

  it("Simpan mengirim payload yang sama seperti sebelumnya", async () => {
    await buka();
    fireEvent.change(screen.getByLabelText("Produk"), { target: { value: "60" } });
    fireEvent.change(screen.getByLabelText("Email peninjau"), { target: { value: "andi" } });
    fireEvent.click(screen.getByRole("button", { name: "Cari" }));
    fireEvent.click(await screen.findByRole("button", { name: /^andi@viriya.example/ }));
    fireEvent.click(screen.getByRole("button", { name: "Simpan" }));
    await waitFor(() =>
      expect(apiFetch).toHaveBeenCalledWith("/admin/user-article-reviewers", {
        method: "POST",
        body: JSON.stringify({ organization_id: null, product_id: 60, reviewer_user_id: 5 }),
      })
    );
  });

  it("Hapus menghapus setelah konfirmasi", async () => {
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(true);
    await buka();
    fireEvent.click(screen.getAllByRole("button", { name: /^Hapus/ })[0]);
    expect(confirm).toHaveBeenCalledWith("Hapus andi@viriya.example sebagai peninjau Oracle? Tindakan ini tidak bisa dibatalkan.");
    await waitFor(() => expect(apiFetch).toHaveBeenCalledWith("/admin/user-article-reviewers/1", { method: "DELETE" }));
  });
});
