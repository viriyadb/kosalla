import { describe, it, expect, vi, afterEach } from "vitest";
import { render, cleanup, screen, fireEvent } from "@testing-library/react";
import { TicketFacts } from "./TicketFacts";
import type { TicketFact } from "@/lib/ticket-facts";

afterEach(() => cleanup());

const facts: TicketFact[] = [
  { label: "Status", value: "Open", detail: "· terbuka 10 hari 1 jam" },
  { label: "Menunggu", value: "Balasan Viriya", detail: "· sejak 28 Nov 2026 16.40" },
  { label: "Respons pertama", value: "48 menit", detail: "setelah dibuat" },
  { label: "Dibuat", value: "21 Nov 2026 09.14", detail: "· Hendra Gunawan" },
  { label: "Ditutup", value: "–" },
  { label: "Percakapan", value: "3 pesan", detail: "· 1 catatan internal" },
  { label: "Lampiran", value: "2 file", detail: "· 9,0 MB" },
  { label: "Pesan terakhir", value: "Andi Pratama (catatan internal)", detail: "· 1 jam lalu" },
];

describe("TicketFacts", () => {
  it("renders every fact as a term and its value in a description list", () => {
    const { container } = render(<TicketFacts facts={facts} />);

    const terms = Array.from(container.querySelectorAll("dl > div > dt")).map((dt) => dt.textContent);
    expect(terms).toEqual(facts.map((f) => f.label));

    const values = Array.from(container.querySelectorAll("dl > div > dd")).map((dd) => dd.textContent);
    expect(values[0]).toBe("Open · terbuka 10 hari 1 jam");
    expect(values[2]).toBe("48 menit setelah dibuat");
    expect(values[4]).toBe("–");
  });

  it("writes the detail in a lighter span after the value", () => {
    render(<TicketFacts facts={facts} />);

    const detail = screen.getByText("· 9,0 MB");
    expect(detail.tagName).toBe("SPAN");
    expect(detail.className).toContain("font-normal");
    expect(detail.closest("dd")?.className).toContain("font-semibold");
  });

  it("uses two columns on small screens and four from md", () => {
    const { container } = render(<TicketFacts facts={facts} />);
    const dl = container.querySelector("dl");
    expect(dl?.className).toContain("grid-cols-2");
    expect(dl?.className).toContain("md:grid-cols-4");
  });

  it("writes empty values in a muted, normal weight", () => {
    render(<TicketFacts facts={[{ label: "Respons pertama", value: "belum ada", empty: true }, { label: "Lampiran", value: "1 file" }]} />);

    expect(screen.getByText("belum ada").className).toContain("text-slate-600");
    expect(screen.getByText("Lampiran").className).toBe("text-xs font-semibold text-slate-600");
    expect(screen.getByText("belum ada").className).toContain("font-normal");
    expect(screen.getByText("1 file").className).toContain("font-semibold");
  });

  it("looks like the other detail cards: a white card titled Ringkasan, each fact in its own bordered box", () => {
    const { container } = render(<TicketFacts facts={facts} />);

    const card = container.firstElementChild as HTMLElement;
    expect(card.className).toContain("bg-white");
    expect(card.className).toContain("rounded-2xl");
    expect(screen.getByRole("heading", { name: "Ringkasan" })).toBeTruthy();
    const boxes = container.querySelectorAll("dl > div");
    expect(boxes).toHaveLength(facts.length);
    expect((boxes[0] as HTMLElement).className).toContain("rounded-xl");
    expect((boxes[0] as HTMLElement).className).toContain("border");
  });

  it("renders nothing when there are no facts", () => {
    const { container } = render(<TicketFacts facts={[]} />);
    expect(container.innerHTML).toBe("");
  });
});

describe("TicketFacts jam pengerjaan", () => {
  const box = (action?: "isi" | "ubah"): TicketFact[] => [{ label: "Terbuka", value: "2 jam", note: "Dikerjakan di luar tiket?", action }];

  it.each([
    ["isi", "Isi jam pengerjaan"],
    ["ubah", "Ubah"],
  ] as const)("action %s: tombol %s memanggil onWorkHours", (action, name) => {
    const onWorkHours = vi.fn();
    render(<TicketFacts facts={box(action)} onWorkHours={onWorkHours} />);

    expect(screen.getByText(/Dikerjakan di luar tiket\?/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name }));
    expect(onWorkHours).toHaveBeenCalledTimes(1);
  });

  it("tanpa onWorkHours atau tanpa action: keterangan tampil, tombol tidak", () => {
    const { rerender } = render(<TicketFacts facts={box("isi")} />);
    expect(screen.getByText(/Dikerjakan di luar tiket\?/)).toBeTruthy();
    expect(screen.queryByRole("button")).toBeNull();

    rerender(<TicketFacts facts={box()} onWorkHours={vi.fn()} />);
    expect(screen.queryByRole("button")).toBeNull();
  });
});
