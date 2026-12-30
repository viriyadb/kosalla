import { describe, it, expect, vi, afterEach } from "vitest";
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

describe("RichTextEditorClient compact di HP", () => {
  it("area tulis mulai 120 px", async () => {
    const area = await editorArea({ compact: true });
    expect(area.classList.contains("max-sm:min-h-[120px]")).toBe(true);
  });

  it("tombol format lain disembunyikan sampai dibuka; urungkan, tebal, miring, garis bawah selalu ada", async () => {
    await editorArea({ compact: true });
    const hiddenOnPhone = (el: Element) => !!el.closest(".max-sm\\:hidden");
    const toggle = screen.getByRole("button", { name: "Format lain" });
    const table = screen.getByTitle("Sisipkan tabel (3x3)");
    const list = screen.getByRole("option", { name: "Daftar berpoin" });

    expect(toggle.getAttribute("aria-expanded")).toBe("false");
    expect(hiddenOnPhone(table)).toBe(true);
    expect(hiddenOnPhone(list)).toBe(true);
    for (const el of [screen.getByTitle("Urungkan"), ...["B", "I", "U"].map((name) => screen.getByRole("button", { name }))]) {
      expect(hiddenOnPhone(el)).toBe(false);
    }

    fireEvent.click(toggle);
    expect(toggle.getAttribute("aria-expanded")).toBe("true");
    expect(hiddenOnPhone(table)).toBe(false);
    expect(hiddenOnPhone(list)).toBe(false);
  });

  it("tanpa compact: semua tombol tampil dan tidak ada tombol Format lain", async () => {
    await editorArea();
    expect(screen.queryByRole("button", { name: "Format lain" })).toBeNull();
    expect(screen.getByTitle("Sisipkan tabel (3x3)").closest(".max-sm\\:hidden")).toBeNull();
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

  it("menu Catatan menyisipkan kotak catatan sesuai jenisnya tanpa galat", async () => {
    const onChange = vi.fn();
    const errors: unknown[] = [];
    const onError = (e: ErrorEvent) => {
      e.preventDefault();
      errors.push(e.error);
    };
    window.addEventListener("error", onError);
    try {
      render(<RichTextEditorClient value="<p>halo</p>" onChange={onChange} />);
      await screen.findByTitle("Urungkan");
      fireEvent.click(screen.getByRole("button", { name: /^Catatan ▾/ }));
      fireEvent.click(screen.getByRole("button", { name: "Peringatan" }));
    } finally {
      window.removeEventListener("error", onError);
    }
    expect(errors).toEqual([]);
    expect(onChange.mock.lastCall?.[0]).toContain('data-admonition="warning"');
    expect(onChange.mock.lastCall?.[0]).toContain("halo");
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
