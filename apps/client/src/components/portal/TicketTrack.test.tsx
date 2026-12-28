import { describe, it, expect, afterEach } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";
import TicketTrack from "./TicketTrack";

afterEach(() => cleanup());

const states = (c: HTMLElement) => Array.from(c.querySelectorAll("[data-state]")).map((e) => e.getAttribute("data-state"));

describe("TicketTrack", () => {
  it("tiga tahap dengan tahap berjalan", () => {
    const { container } = render(<TicketTrack stage="dikerjakan" />);
    expect(screen.getByRole("img", { name: "Status: Dikerjakan" })).toBeTruthy();
    expect(["Diterima", "Dikerjakan", "Selesai"].every((l) => screen.getByText(l))).toBe(true);
    expect(states(container)).toEqual(["done", "now", "todo"]);
  });

  it("diterima dan selesai", () => {
    const a = render(<TicketTrack stage="diterima" />);
    expect(states(a.container)).toEqual(["now", "todo", "todo"]);
    cleanup();
    const b = render(<TicketTrack stage="selesai" />);
    expect(states(b.container)).toEqual(["done", "done", "done"]);
  });

  it("teks tahap yang belum tercapai memakai warna redup yang cukup kontras", () => {
    const { container } = render(<TicketTrack stage="diterima" />);
    const todo = container.querySelector('[data-state="todo"]') as HTMLElement;
    expect(todo.className).toContain("text-[var(--k-muted,#5a6b6e)]");
    expect(todo.className).not.toContain("#8a999b");
  });

  it("keterangan per tahap dan nada", () => {
    const { container } = render(<TicketTrack stage="dikerjakan" tone="late" size="lg" captions={["17 Des, 09.12", "oleh Andi", null]} />);
    expect(screen.getByText("17 Des, 09.12")).toBeTruthy();
    expect(screen.getByText("oleh Andi")).toBeTruthy();
    expect(container.firstElementChild?.getAttribute("data-tone")).toBe("late");
    expect(container.firstElementChild?.getAttribute("data-size")).toBe("lg");
  });
});
