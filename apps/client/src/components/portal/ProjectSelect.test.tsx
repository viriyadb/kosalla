import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, fireEvent, cleanup } from "@testing-library/react";
import ProjectSelect from "./ProjectSelect";
import type { PortalProject } from "@/lib/projects";

afterEach(() => cleanup());

const projects: PortalProject[] = [
  { id: 1, name: "Migrasi Data Gudang", pm_name: "Rina Kartika" },
  { id: 2, name: "Upgrade Server Cabang", pm_name: null },
];

describe("ProjectSelect", () => {
  it("offers 'Tanpa proyek' plus the organisation's projects and reports the id", () => {
    const onChange = vi.fn();
    render(<ProjectSelect projects={projects} value={null} onChange={onChange} />);

    const select = screen.getByLabelText("Proyek") as HTMLSelectElement;
    expect(Array.from(select.options).map((o) => o.text)).toEqual(["Tanpa proyek", "Migrasi Data Gudang", "Upgrade Server Cabang"]);

    fireEvent.change(select, { target: { value: "1" } });
    expect(onChange).toHaveBeenCalledWith(1);
    fireEvent.change(select, { target: { value: "" } });
    expect(onChange).toHaveBeenLastCalledWith(null);
  });

  it("explains the route: PM project goes to the PM, otherwise by product", () => {
    const { rerender } = render(<ProjectSelect projects={projects} value={1} onChange={vi.fn()} />);
    expect(screen.getByText("Tiket diteruskan ke Rina Kartika untuk ditentukan divisinya.")).toBeTruthy();

    rerender(<ProjectSelect projects={projects} value={2} onChange={vi.fn()} />);
    expect(screen.getByText("Proyek tanpa PM: tiket langsung ke divisi sesuai produk.")).toBeTruthy();
  });
});
