import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, fireEvent, cleanup } from "@testing-library/react";
import { ConversationTabs } from "./ConversationTabs";

afterEach(() => cleanup());

describe("ConversationTabs", () => {
  it("shows both tabs with the internal count and marks the active one", () => {
    render(<ConversationTabs tab="public" onChange={() => {}} internalCount={2} />);

    const pub = screen.getByRole("tab", { name: "Percakapan dengan customer" });
    const internal = screen.getByRole("tab", { name: "Catatan internal (2)" });
    expect(pub.getAttribute("aria-selected")).toBe("true");
    expect(internal.getAttribute("aria-selected")).toBe("false");
    for (const t of [pub, internal]) expect(t.className).toContain("min-h-11");
  });

  it("label tab pertama bisa diganti untuk tiket internal", () => {
    render(<ConversationTabs tab="public" onChange={() => {}} internalCount={0} publicLabel="Percakapan tim" />);

    expect(screen.getAllByRole("tab").map((t) => t.textContent)).toEqual(["Percakapan tim", "Catatan internal (0)"]);
  });

  it("switches to the internal tab on click", () => {
    const onChange = vi.fn();
    render(<ConversationTabs tab="public" onChange={onChange} internalCount={0} />);

    fireEvent.click(screen.getByRole("tab", { name: "Catatan internal (0)" }));

    expect(onChange).toHaveBeenCalledWith("internal");
  });
});
