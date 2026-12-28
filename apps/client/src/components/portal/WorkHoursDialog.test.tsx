import { describe, it, expect, vi, afterEach, beforeEach } from "vitest";
import { render, screen, cleanup, fireEvent, waitFor } from "@testing-library/react";

vi.mock("@/lib/work-hours", async (orig) => ({
  ...(await orig<typeof import("@/lib/work-hours")>()),
  saveWorkHours: vi.fn(),
  clearWorkHours: vi.fn(),
}));

import { clearWorkHours, saveWorkHours, type TicketWork } from "@/lib/work-hours";
import WorkHoursDialog from "./WorkHoursDialog";

const save = vi.mocked(saveWorkHours);
const clear = vi.mocked(clearWorkHours);
const work: TicketWork = { minutes: 210, date: "2026-12-26", note: "Routing lewat remote.", by_name: "Andi Engineer", at: "2026-12-28T03:00:00Z" };

function setup(props: { initial?: TicketWork | null; targetMinutes?: number | null } = {}) {
  const onClose = vi.fn();
  const onSaved = vi.fn();
  render(<WorkHoursDialog open ticketId={7} initial={null} targetMinutes={240} onClose={onClose} onSaved={onSaved} {...props} />);
  return { onClose, onSaved };
}

const input = (label: string | RegExp) => screen.getByLabelText(label) as HTMLInputElement;
const button = (name: string) => screen.getByRole("button", { name }) as HTMLButtonElement;
function fill(hours: string, minutes: string) {
  fireEvent.change(input("Jam"), { target: { value: hours } });
  fireEvent.change(input("Menit"), { target: { value: minutes } });
}

beforeEach(() => {
  save.mockReset().mockResolvedValue(work);
  clear.mockReset().mockResolvedValue(undefined);
});
afterEach(() => cleanup());

describe("WorkHoursDialog", () => {
  it("berjudul Jam pengerjaan dan menyebut siapa yang melihatnya", () => {
    setup();
    const dialog = screen.getByRole("dialog", { name: "Jam pengerjaan" });
    expect(dialog.textContent).toContain("Berapa lama engineer mengerjakan masalah ini. Hanya terlihat oleh staf Viriya.");
    expect(screen.queryByRole("button", { name: "Hapus jam pengerjaan" })).toBeNull();
  });

  it("tombol cepat mengisi jam dan menit", () => {
    setup();
    fireEvent.click(button("3 jam"));
    expect([input("Jam").value, input("Menit").value]).toEqual(["3", "0"]);
    expect(button("3 jam").getAttribute("aria-pressed")).toBe("true");
    fireEvent.click(button("30 menit"));
    expect([input("Jam").value, input("Menit").value]).toEqual(["0", "30"]);
  });

  it("membandingkan dengan target Viriya", () => {
    setup();
    fill("3", "30");
    expect(screen.getByText("3 jam 30 menit dari target 4 jam")).toBeTruthy();
    expect(screen.getByText("Tepat waktu")).toBeTruthy();
    fill("4", "0");
    expect(screen.getByText("Tepat waktu")).toBeTruthy();
    fill("5", "0");
    expect(screen.getByText("Lewat target")).toBeTruthy();
  });

  it("tanpa target: baris pembanding tidak ada", () => {
    setup({ targetMinutes: null });
    fill("3", "30");
    expect(screen.queryByText(/dari target/)).toBeNull();
  });

  it("lama kosong, nol, pecahan, atau di atas batas tidak bisa disimpan", () => {
    setup();
    expect(button("Simpan jam pengerjaan").disabled).toBe(true);
    fill("0", "0");
    expect(button("Simpan jam pengerjaan").disabled).toBe(true);
    fill("1,5", "0");
    expect(button("Simpan jam pengerjaan").disabled).toBe(true);
    expect(screen.getByText("Isi jam dan menit dengan angka bulat.")).toBeTruthy();
    fill("1000", "0");
    expect(button("Simpan jam pengerjaan").disabled).toBe(true);
    expect(screen.getByText("Paling banyak 999 jam 59 menit.")).toBeTruthy();
    fill("999", "59");
    expect(button("Simpan jam pengerjaan").disabled).toBe(false);
  });

  it("menyimpan lama, tanggal, dan catatan", async () => {
    const { onSaved } = setup();
    fill("3", "30");
    fireEvent.change(input(/^Tanggal dikerjakan/), { target: { value: "2026-12-26" } });
    fireEvent.change(input(/^Catatan/), { target: { value: " Routing lewat remote. " } });
    fireEvent.click(button("Simpan jam pengerjaan"));

    await waitFor(() => expect(onSaved).toHaveBeenCalledTimes(1));
    expect(save).toHaveBeenCalledWith(7, { minutes: 210, work_date: "2026-12-26", note: "Routing lewat remote." });
  });

  it("tanggal dan catatan yang dikosongkan dikirim null", async () => {
    const { onSaved } = setup({ initial: work });
    fireEvent.change(input(/^Tanggal dikerjakan/), { target: { value: "" } });
    fireEvent.change(input(/^Catatan/), { target: { value: "" } });
    fireEvent.click(button("Simpan jam pengerjaan"));

    await waitFor(() => expect(onSaved).toHaveBeenCalled());
    expect(save).toHaveBeenCalledWith(7, { minutes: 210, work_date: null, note: null });
  });

  it("gagal simpan: pesan server tampil, dialog tetap terbuka", async () => {
    save.mockRejectedValue(
      Object.assign(new Error("Tanggal salah. (and 1 more error)"), { errors: { work_date: ["Tanggal dikerjakan tidak boleh setelah hari ini."] } }),
    );
    const { onClose, onSaved } = setup();
    fill("3", "30");
    fireEvent.click(button("Simpan jam pengerjaan"));
    expect((await screen.findByRole("alert")).textContent).toBe("Tanggal dikerjakan tidak boleh setelah hari ini.");

    save.mockRejectedValue(new Error("Tiket sudah ditutup."));
    fireEvent.click(button("Simpan jam pengerjaan"));
    await waitFor(() => expect(screen.getByRole("alert").textContent).toBe("Tiket sudah ditutup."));
    expect(screen.getByRole("dialog")).toBeTruthy();
    expect(input("Jam").value).toBe("3");
    expect(onSaved).not.toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();
  });

  it("mengubah: isian terisi, hapus meminta penegasan di dialog yang sama", async () => {
    const { onSaved } = setup({ initial: work });
    expect([input("Jam").value, input("Menit").value]).toEqual(["3", "30"]);
    expect(input(/^Tanggal dikerjakan/).value).toBe("2026-12-26");
    expect(input(/^Catatan/).value).toBe("Routing lewat remote.");

    fireEvent.click(button("Hapus jam pengerjaan"));
    expect(screen.getByText("Hapus jam pengerjaan tiket ini?")).toBeTruthy();
    expect(clear).not.toHaveBeenCalled();
    fireEvent.click(button("Tidak jadi"));
    expect(screen.queryByText("Hapus jam pengerjaan tiket ini?")).toBeNull();

    fireEvent.click(button("Hapus jam pengerjaan"));
    fireEvent.click(button("Ya, hapus"));
    await waitFor(() => expect(onSaved).toHaveBeenCalledTimes(1));
    expect(clear).toHaveBeenCalledWith(7);
  });

  it("Batal dan Escape menutup dialog", () => {
    const { onClose } = setup();
    fireEvent.click(button("Batal"));
    expect(onClose).toHaveBeenCalledTimes(1);
    fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
    expect(onClose).toHaveBeenCalledTimes(2);
  });
});
