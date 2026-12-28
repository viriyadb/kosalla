import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { Field, PageHead, RowIcon, SectionCard, adminGhostBtn, adminInput, adminPrimaryBtn } from "./ui";

afterEach(cleanup);

describe("PageHead", () => {
  it("menampilkan judul 40 px, penjelas, dan aksi tanpa kotak ikon", () => {
    render(
      <PageHead
        icon={<svg data-testid="ikon" />}
        title="Pengguna"
        subtitle="Akun yang bisa masuk."
        action={<button type="button">Tambah pengguna</button>}
      />
    );
    expect(screen.getByRole("heading", { level: 1, name: "Pengguna" }).className).toContain("text-[40px]");
    expect(screen.getByText("Akun yang bisa masuk.")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Tambah pengguna" })).toBeTruthy();
    expect(screen.queryByTestId("ikon")).toBeNull();
  });
});

describe("tombol dan isian bersama", () => {
  it("bersudut 10 px dan setinggi sasaran sentuh 44 px", () => {
    for (const cls of [adminPrimaryBtn, adminGhostBtn]) {
      expect(cls).toContain("rounded-[10px]");
      expect(cls).toContain("min-h-11");
    }
    expect(adminInput).toContain("rounded-[10px]");
    expect(adminInput).toContain("h-11");
  });

  // Dialog dirender ke <body>, di luar .portal-theme: tanpa warna cadangan tombol utama jadi putih di atas putih.
  it("setiap variabel tema membawa warna cadangan", () => {
    for (const cls of [adminPrimaryBtn, adminGhostBtn, adminInput]) {
      expect(cls).toContain("var(--k-");
      expect(cls).not.toMatch(/var\(--k-[\w-]+\)/);
    }
  });
});

describe("kartu dan isian", () => {
  it("judul kartu dan label tidak ditulis kapital semua", () => {
    render(
      <SectionCard title="Daftar pengguna">
        <Field label="Nama">
          <input />
        </Field>
      </SectionCard>
    );
    const title = screen.getByRole("heading", { name: "Daftar pengguna" });
    expect(title.className).toContain("text-base");
    expect(title.className).not.toContain("uppercase");
    expect(screen.getByText("Nama").className).not.toContain("uppercase");
  });

  it("ikon baris memakai petrol, bukan toska", () => {
    const { container } = render(<RowIcon icon={<svg />} />);
    expect((container.firstElementChild as HTMLElement).className).toContain("--k-petrol");
    expect(container.innerHTML).not.toContain("teal-");
  });
});
