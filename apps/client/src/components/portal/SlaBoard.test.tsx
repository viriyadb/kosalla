import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, cleanup, within } from "@testing-library/react";
import { SlaAssessmentTable, SlaOverdueList } from "./SlaBoard";

vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
  useLinkStatus: () => ({ pending: false }),
}));

afterEach(() => cleanup());

describe("SlaAssessmentTable", () => {
  it("shows both sides per organisation, with a dash when there is nothing to score", () => {
    render(
      <SlaAssessmentTable
        rows={[
          { organization_id: 1, organization: "PT Sinar Logistik", viriya: { turns: 2, on_time: 2, pct: 100, avg_minutes: 9 }, customer: { turns: 2, on_time: 1, pct: 50, avg_minutes: 1501 } },
          { organization_id: 2, organization: "PT Arta Finance", viriya: { turns: 1, on_time: 0, pct: 0, avg_minutes: 700 }, customer: { turns: 0, on_time: 0, pct: null, avg_minutes: null } },
        ]}
      />
    );

    const [, sinar, arta] = screen.getAllByRole("row");
    expect(within(sinar).getByText("100%")).toBeTruthy();
    expect(within(sinar).getByText("2/2 giliran · rata-rata 9 menit")).toBeTruthy();
    expect(within(sinar).getByText("50%")).toBeTruthy();
    expect(within(arta).getByText("0%")).toBeTruthy();
    expect(within(arta).getByText("Belum ada giliran")).toBeTruthy();
  });

  it("menandai giliran Viriya yang berasal dari jam pengerjaan, hanya bila ada", () => {
    const customer = { turns: 1, on_time: 1, pct: 100, avg_minutes: 5, manual: 0 };
    render(
      <SlaAssessmentTable
        rows={[
          { organization_id: 1, organization: "PT Isi", viriya: { turns: 3, on_time: 3, pct: 100, avg_minutes: 9, manual: 2 }, customer },
          { organization_id: 2, organization: "PT Nol", viriya: { turns: 1, on_time: 1, pct: 100, avg_minutes: 9, manual: 0 }, customer },
          { organization_id: 3, organization: "PT Lama", viriya: { turns: 1, on_time: 1, pct: 100, avg_minutes: 9 }, customer },
        ]}
      />
    );

    const [, isi, nol, lama] = screen.getAllByRole("row");
    expect(within(within(isi).getAllByRole("cell")[1]).getByText("2 dari jam pengerjaan")).toBeTruthy();
    expect(within(isi).getAllByText(/dari jam pengerjaan/)).toHaveLength(1);
    expect(within(nol).queryByText(/dari jam pengerjaan/)).toBeNull();
    expect(within(lama).queryByText(/dari jam pengerjaan/)).toBeNull();
  });

  it("has an empty state", () => {
    render(<SlaAssessmentTable rows={[]} />);
    expect(screen.getByText("Belum ada giliran yang dinilai di rentang ini.")).toBeTruthy();
  });
});

describe("SlaOverdueList", () => {
  it("lists tickets past target with the waiting side and a link", () => {
    render(
      <SlaOverdueList
        rows={[{ ticket_id: 7, ticket_number: "TCK-7", subject: "Gateway", organization_id: 2, organization: "PT Arta", side: "viriya", since: "2026-11-30T01:00:00Z", minutes: 700, target_minutes: 240 }]}
      />
    );

    expect(screen.getByText("Gateway").closest("a")?.getAttribute("href")).toBe("/portal/tickets/7");
    expect(screen.getByText("Menunggu Viriya")).toBeTruthy();
    expect(screen.getByText("11 jam 40 menit dari target 4 jam")).toBeTruthy();
  });

  it("has an empty state", () => {
    render(<SlaOverdueList rows={[]} />);
    expect(screen.getByText("Tidak ada tiket yang lewat target saat ini.")).toBeTruthy();
  });
});
