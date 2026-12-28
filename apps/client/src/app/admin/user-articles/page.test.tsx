import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";

const { apiFetch } = vi.hoisted(() => ({ apiFetch: vi.fn() }));
vi.mock("@/lib/api", () => ({ apiFetch }));
vi.mock("next/navigation", () => ({ usePathname: () => "/admin/user-articles" }));

import AdminUserArticlesLayout from "./layout";
import AdminUserArticlesAccessPage from "./page";

const DATA = [
  { id: 5, name: "Andi", email: "andi@viriya.example", master_role_id: 2, can_create: true, can_review: false, can_publish: true },
  { id: 6, name: "Budi", email: "budi@viriya.example", master_role_id: 1, can_create: false, can_review: true, can_publish: false },
  { id: 7, name: null, email: "citra@viriya.example", master_role_id: 2 },
  { id: 8, name: "Dewi", email: "dewi@viriya.example", master_role_id: 2, can_create: true },
  { id: 9, name: "Pelanggan", email: "pelanggan@uji.test", master_role_id: 3 },
];

beforeEach(() => {
  apiFetch.mockReset().mockImplementation(async (_p: string, init?: RequestInit) => (init?.method ? { ok: true } : { data: DATA }));
});
afterEach(cleanup);

async function buka() {
  render(
    <AdminUserArticlesLayout>
      <AdminUserArticlesAccessPage />
    </AdminUserArticlesLayout>
  );
  await screen.findByText("andi@viriya.example");
}
const pilih = (email: string) => fireEvent.click(screen.getByRole("button", { name: new RegExp(`^${email}`) }));

describe("/admin/user-articles", () => {
  it("satu h1, tanpa istilah teknis, akses tiap orang tertulis dari izin sebenarnya", async () => {
    await buka();
    expect(screen.getAllByRole("heading", { level: 1 }).map((h) => h.textContent)).toEqual(["Artikel pengguna"]);
    const isi = (email: string) => screen.getByRole("button", { name: new RegExp(`^${email}`) }).textContent;
    expect(isi("andi@viriya.example")).toBe("andi@viriya.exampleAndi · Staf ViriyaMenulis, menerbitkan");
    expect(isi("budi@viriya.example")).toBe("budi@viriya.exampleBudi · SuperadminMeninjau");
    expect(isi("citra@viriya.example")).toBe("citra@viriya.exampleStaf ViriyaTanpa akses");
    expect(isi("dewi@viriya.example")).toContain("Menulis");
    expect(screen.queryByText("pelanggan@uji.test")).toBeNull();
    expect(document.body.textContent).not.toMatch(
      /create|review|publish|\bnone\b|can_|organization_id|role|\bmode\b|User\b|Refresh|Search|Pick|Access|Save|Saving|Loading|Flag|Tips|viriyastaff|true|false/
    );
  });

  it("nilai pilihan tidak berubah, hanya labelnya", async () => {
    await buka();
    expect(screen.getAllByRole("option").map((o) => [(o as HTMLOptionElement).value, o.textContent])).toEqual([
      ["create_publish", "Menulis dan menerbitkan"],
      ["review_only", "Meninjau saja"],
      ["none", "Tanpa akses"],
      ["create_review_publish", "Menulis, meninjau, dan menerbitkan"],
    ]);
  });

  it("Simpan akses mengirim payload yang sama dan memberi tahu hasilnya", async () => {
    await buka();
    pilih("andi@viriya.example");
    fireEvent.change(screen.getByLabelText("Akses"), { target: { value: "review_only" } });
    fireEvent.click(screen.getByRole("button", { name: "Simpan akses" }));
    await waitFor(() =>
      expect(apiFetch).toHaveBeenCalledWith("/admin/user-article-access", {
        method: "POST",
        body: JSON.stringify({ user_id: 5, mode: "review_only" }),
      })
    );
    expect((await screen.findByRole("status")).textContent).toBe("Akses andi@viriya.example sekarang: Meninjau saja.");
  });

  it("gagal menyimpan: pesan tampil", async () => {
    await buka();
    pilih("budi@viriya.example");
    apiFetch.mockRejectedValue({});
    fireEvent.click(screen.getByRole("button", { name: "Simpan akses" }));
    expect((await screen.findByRole("alert")).textContent).toBe("Gagal menyimpan akses.");
  });
});
