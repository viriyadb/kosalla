import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, fireEvent, cleanup } from "@testing-library/react";
import ProjectSelect, { PROJECT_LOCK_TEXT, PROJECT_REQUIRED_TEXT, projectError } from "./ProjectSelect";
import type { PortalProject } from "@/lib/projects";

afterEach(() => cleanup());

const projects: PortalProject[] = [
  { id: 1, name: "Migrasi Data Gudang", pm_name: "Rina Kartika" },
  { id: 2, name: "Upgrade Server Cabang", pm_name: null },
];

describe("ProjectSelect", () => {
  it("organisasi tanpa proyek: hanya 'Tanpa proyek'", () => {
    render(<ProjectSelect projects={[]} value={null} onChange={vi.fn()} />);
    const select = screen.getByLabelText("Proyek") as HTMLSelectElement;
    expect(Array.from(select.options).map((o) => o.text)).toEqual(["Tanpa proyek"]);
  });

  it("satu proyek: terisi otomatis, dikunci, dengan keterangan", () => {
    const onChange = vi.fn();
    render(<ProjectSelect projects={[projects[0]]} value={null} onChange={onChange} />);

    expect(onChange).toHaveBeenCalledWith(1);
    const select = screen.getByLabelText("Proyek") as HTMLSelectElement;
    expect(select.disabled).toBe(true);
    expect(screen.getByText(PROJECT_LOCK_TEXT)).toBeTruthy();
    expect(PROJECT_LOCK_TEXT).toBe(
      "Organisasi Anda punya satu proyek, jadi tiket otomatis masuk ke proyek ini dan tidak bisa diganti.",
    );
  });

  it("dua proyek: wajib pilih, tanpa 'Tanpa proyek'", () => {
    const onChange = vi.fn();
    render(<ProjectSelect projects={projects} value={null} onChange={onChange} />);

    const select = screen.getByLabelText("Proyek") as HTMLSelectElement;
    const texts = Array.from(select.options).map((o) => o.text);
    expect(texts).not.toContain("Tanpa proyek");
    expect(texts).toEqual(["Pilih proyek", "Migrasi Data Gudang", "Upgrade Server Cabang"]);
    expect(select.options[0].disabled).toBe(true);
    expect(select.required).toBe(true);

    fireEvent.change(select, { target: { value: "2" } });
    expect(onChange).toHaveBeenCalledWith(2);
  });

  it("projectError: 2+ proyek tanpa pilihan ditolak; selain itu lolos", () => {
    expect(projectError(projects, null)).toBe(PROJECT_REQUIRED_TEXT);
    expect(PROJECT_REQUIRED_TEXT).toBe("Pilih proyek untuk tiket ini.");
    expect(projectError(projects, 2)).toBeNull();
    // Draf lama berisi proyek yang sudah tidak aktif = belum memilih.
    expect(projectError(projects, 99)).toBe(PROJECT_REQUIRED_TEXT);
    expect(projectError([projects[0]], null)).toBeNull();
    expect(projectError([], null)).toBeNull();
  });

  it("menjelaskan rute: proyek ber-PM ke PM, selain itu by produk", () => {
    const { rerender } = render(<ProjectSelect projects={projects} value={1} onChange={vi.fn()} />);
    expect(screen.getByText("Tiket diteruskan ke Rina Kartika untuk ditentukan divisinya.")).toBeTruthy();

    rerender(<ProjectSelect projects={projects} value={2} onChange={vi.fn()} />);
    expect(screen.getByText("Proyek tanpa PM: tiket langsung ke divisi sesuai produk.")).toBeTruthy();
  });
});
