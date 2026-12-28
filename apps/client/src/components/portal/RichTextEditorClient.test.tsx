import { describe, it, expect, afterEach } from "vitest";
import { useState } from "react";
import { render, screen, cleanup, fireEvent } from "@testing-library/react";
import RichTextEditorClient from "./RichTextEditorClient";

afterEach(() => cleanup());

/** Seperti halaman pemakainya: nilai disimpan induk, jadi toolbar ikut diperbarui saat isi berubah. */
function Host({ compact }: { compact?: boolean }) {
  const [value, setValue] = useState("<p>halo</p>");
  return <RichTextEditorClient value={value} onChange={setValue} compact={compact} />;
}

async function editorArea(props: { compact?: boolean } = {}) {
  const { container } = render(<Host {...props} />);
  await screen.findByTitle("Urungkan");
  return container.querySelector(".ProseMirror") as HTMLElement;
}

describe("RichTextEditorClient tinggi area tulis", () => {
  it("compact: mulai 200 px, tumbuh sampai 480 px", async () => {
    const area = await editorArea({ compact: true });
    for (const cls of ["min-h-[200px]", "max-h-[480px]", "overflow-y-auto"]) expect(area.classList.contains(cls)).toBe(true);
    expect(area.classList.contains("h-[660px]")).toBe(false);
  });

  it("tanpa compact: tetap 660 px", async () => {
    const area = await editorArea();
    expect(area.classList.contains("h-[660px]")).toBe(true);
    expect(area.classList.contains("min-h-[200px]")).toBe(false);
  });
});

describe("RichTextEditorClient toolbar berbahasa Indonesia", () => {
  it("nama tombol dan tooltip", async () => {
    await editorArea();
    for (const name of [/Tabel$/, /^Baris/, /^Kolom/, /^Gabung sel/, /^Catatan/, /Kode$/, /^Hapus$/]) {
      expect(screen.getByRole("button", { name })).toBeTruthy();
    }
    for (const title of ["Urungkan", "Ulangi", "Warna teks", "Rata kiri", "Rata tengah", "Rata kanan", "Sisipkan tabel (3x3)", "Blok kode", "Hapus tabel"]) {
      expect(screen.getByTitle(title)).toBeTruthy();
    }
    expect(screen.getByRole("option", { name: "Daftar berpoin" })).toBeTruthy();
    expect(screen.getByRole("option", { name: "Daftar bernomor" })).toBeTruthy();
    expect(document.body.textContent).not.toMatch(/\b(table|Row|Column|Merge|Admonition|pre|Delete|List)\b/);
  });

  it("isi menu Catatan, Baris, Kolom, dan Gabung sel", async () => {
    await editorArea();
    const openMenu = (name: RegExp) => fireEvent.click(screen.getByRole("button", { name }));

    openMenu(/^Catatan ▾/);
    for (const name of ["Catatan", "Info", "Tips", "Peringatan", "Bahaya"]) expect(screen.getByRole("button", { name })).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: /Tabel$/ }));
    openMenu(/^Baris/);
    openMenu(/^Kolom/);
    openMenu(/^Gabung sel/);
    for (const name of [
      "Tambah baris di atas",
      "Tambah baris di bawah",
      "Hapus baris",
      "Tambah kolom di kiri",
      "Tambah kolom di kanan",
      "Hapus kolom",
      "Gabungkan sel terpilih",
      "Gabungkan ke kanan (→)",
      "Gabungkan ke bawah (↓)",
      "Pisahkan sel",
    ]) {
      expect(screen.getByRole("button", { name })).toBeTruthy();
    }
  });
});
