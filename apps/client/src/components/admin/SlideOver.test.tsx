import { useRef, useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { SlideOver } from "./SlideOver";

afterEach(() => {
  cleanup();
  document.body.style.overflow = "";
});

/** Halaman kecil: tombol pembuka + panel, seperti pemakaian di halaman Admin. */
function Halaman({ onClose, withFields = true }: { onClose?: () => void; withFields?: boolean }) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  return (
    <>
      <button type="button" onClick={() => setOpen(true)}>
        Tambah
      </button>
      <SlideOver
        open={open}
        title="Tambah pengguna"
        onClose={() => {
          onClose?.();
          setOpen(false);
        }}
        footer={withFields ? <button type="button">Simpan</button> : undefined}
      >
        {withFields ? <input aria-label="Nama" value={name} onChange={(e) => setName(e.target.value)} /> : <p>Hanya teks</p>}
      </SlideOver>
    </>
  );
}

function buka(props: Parameters<typeof Halaman>[0] = {}) {
  const view = render(<Halaman {...props} />);
  const opener = screen.getByRole("button", { name: "Tambah" });
  opener.focus();
  fireEvent.click(opener);
  return { ...view, opener };
}

describe("SlideOver", () => {
  it("tidak merender apa pun saat tertutup", () => {
    const { container } = render(
      <SlideOver open={false} title="Tambah pengguna" onClose={() => {}}>
        isi
      </SlideOver>
    );
    expect(container.innerHTML).toBe("");
    expect(document.body.style.overflow).toBe("");
  });

  it("berupa dialog modal yang bernama sesuai judulnya", () => {
    buka();
    const dialog = screen.getByRole("dialog", { name: "Tambah pengguna" });
    expect(dialog.getAttribute("aria-modal")).toBe("true");
    expect(screen.getByRole("heading", { level: 2, name: "Tambah pengguna" })).toBeTruthy();
    expect(dialog.contains(screen.getByRole("button", { name: "Simpan" }))).toBe(true);
  });

  it("dirender di tempat, supaya tetap di dalam .portal-theme", () => {
    render(
      <div className="portal-theme">
        <SlideOver open title="Tambah pengguna" onClose={() => {}}>
          isi
        </SlideOver>
      </div>
    );
    expect(screen.getByRole("dialog").closest(".portal-theme")).toBeTruthy();
  });

  it.each([
    ["Escape", () => fireEvent.keyDown(document.activeElement ?? document.body, { key: "Escape" })],
    ["klik latar", () => fireEvent.click(screen.getByTestId("slide-over-latar"))],
    ["tombol Tutup panel", () => fireEvent.click(screen.getByRole("button", { name: "Tutup panel" }))],
  ])("%s menutup panel", (_nama, tutup) => {
    const onClose = vi.fn();
    buka({ onClose });
    tutup();
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("klik di dalam panel tidak menutup", () => {
    const onClose = vi.fn();
    buka({ onClose });
    fireEvent.click(screen.getByRole("dialog"));
    fireEvent.click(screen.getByLabelText("Nama"));
    expect(onClose).not.toHaveBeenCalled();
  });

  it("fokus masuk ke isian pertama dan kembali ke tombol pembuka saat ditutup", () => {
    const { opener } = buka();
    expect(document.activeElement).toBe(screen.getByLabelText("Nama"));
    fireEvent.click(screen.getByRole("button", { name: "Tutup panel" }));
    expect(document.activeElement).toBe(opener);
  });

  it("initialFocusRef menentukan isian yang difokus saat panel dibuka, tanpa merebut fokus saat mengetik", () => {
    function DenganRef() {
      const [open, setOpen] = useState(false);
      const [nomor, setNomor] = useState("");
      const nomorRef = useRef<HTMLInputElement>(null);
      return (
        <>
          <button type="button" onClick={() => setOpen(true)}>
            Buka
          </button>
          <SlideOver open={open} title="Perpanjang" onClose={() => setOpen(false)} initialFocusRef={nomorRef}>
            <input aria-label="Organisasi" />
            <input aria-label="Nomor" ref={nomorRef} value={nomor} onChange={(e) => setNomor(e.target.value)} />
          </SlideOver>
        </>
      );
    }
    render(<DenganRef />);
    const opener = screen.getByRole("button", { name: "Buka" });
    opener.focus();
    fireEvent.click(opener);
    expect(document.activeElement).toBe(screen.getByLabelText("Nomor"));

    screen.getByLabelText("Organisasi").focus();
    fireEvent.change(screen.getByLabelText("Nomor"), { target: { value: "K-1" } });
    expect(document.activeElement).toBe(screen.getByLabelText("Organisasi"));

    fireEvent.click(screen.getByRole("button", { name: "Tutup panel" }));
    expect(document.activeElement).toBe(opener);
  });

  it("fokus ke panel bila isinya tidak punya elemen yang bisa difokus", () => {
    buka({ withFields: false });
    expect(document.activeElement).toBe(screen.getByRole("dialog"));
  });

  it("mengetik tidak memindahkan fokus walau onClose berganti tiap render", () => {
    buka();
    const simpan = screen.getByRole("button", { name: "Simpan" });
    simpan.focus();
    fireEvent.change(screen.getByLabelText("Nama"), { target: { value: "Budi" } });
    expect(document.activeElement).toBe(simpan);
  });

  it("Tab berputar di dalam panel", () => {
    const { opener } = buka();
    const pertama = screen.getByRole("button", { name: "Tutup panel" });
    const terakhir = screen.getByRole("button", { name: "Simpan" });

    terakhir.focus();
    fireEvent.keyDown(terakhir, { key: "Tab" });
    expect(document.activeElement).toBe(pertama);

    fireEvent.keyDown(pertama, { key: "Tab", shiftKey: true });
    expect(document.activeElement).toBe(terakhir);

    // Fokus yang terlanjur di luar panel ditarik masuk lagi.
    opener.focus();
    fireEvent.keyDown(opener, { key: "Tab" });
    expect(document.activeElement).toBe(pertama);
  });

  it("mengunci gulir halaman selama terbuka lalu memulihkannya", () => {
    document.body.style.overflow = "scroll";
    const { unmount } = buka();
    expect(document.body.style.overflow).toBe("hidden");
    fireEvent.keyDown(document.body, { key: "Escape" });
    expect(document.body.style.overflow).toBe("scroll");

    fireEvent.click(screen.getByRole("button", { name: "Tambah" }));
    expect(document.body.style.overflow).toBe("hidden");
    unmount();
    expect(document.body.style.overflow).toBe("scroll");
  });
});
