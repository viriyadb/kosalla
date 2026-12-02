import { describe, it, expect, afterEach } from "vitest";
import { render, cleanup } from "@testing-library/react";
import { TicketFacts } from "./TicketFacts";

afterEach(() => cleanup());

describe("TicketFacts", () => {
  it("renders facts separated by a middle dot, with 'oleh' before the person", () => {
    const { container } = render(
      <TicketFacts
        facts={[
          { label: "Dibuat", value: "21 Nov 2026 09.14", by: "Hendra Gunawan" },
          { label: "Terbuka", value: "11 hari 1 jam" },
        ]}
      />,
    );

    expect(container.textContent).toBe("Dibuat 21 Nov 2026 09.14 oleh Hendra Gunawan · Terbuka 11 hari 1 jam");
  });

  it("renders nothing when there are no facts", () => {
    const { container } = render(<TicketFacts facts={[]} />);
    expect(container.innerHTML).toBe("");
  });

  it("drops the empty value of a closed ticket without a time", () => {
    const { container } = render(<TicketFacts facts={[{ label: "Ditutup", value: "" }]} />);
    expect(container.textContent).toBe("Ditutup");
  });
});
