import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { ReportPdfForm } from "./ReportPdfDialog";
import { downloadPdf, reportPdfUrl } from "@/lib/ticket-pdf";

vi.mock("@/lib/ticket-pdf", async (orig) => {
  const actual = await orig<typeof import("@/lib/ticket-pdf")>();
  return { ...actual, downloadPdf: vi.fn() };
});

const mocked = vi.mocked(downloadPdf);
const NOW = new Date("2026-12-07T03:40:00Z"); // 7 Des 2026 10.40 WIB
const ORGS = [
  { id: 7, name: "CV Mitra Agro" },
  { id: 12, name: "PT Sinar Logistik" },
];

function input(label: string) {
  return screen.getByLabelText(label) as HTMLInputElement | HTMLSelectElement;
}

function downloadButton() {
  return screen.getByRole("button", { name: /Unduh PDF|Menyiapkan/ }) as HTMLButtonElement;
}

beforeEach(() => {
  mocked.mockReset();
});

describe("ReportPdfForm", () => {
  it("starts with the active organisation and the last 30 days", () => {
    render(<ReportPdfForm organizations={ORGS} defaultOrganizationId={12} now={NOW} />);

    expect(input("Organisasi").value).toBe("12");
    expect(input("Dari tanggal").value).toBe("2026-11-08");
    expect(input("Sampai tanggal").value).toBe("2026-12-07");
    expect(input("Status").value).toBe("");
    expect(screen.getByText(/Maksimal 500 tiket per file/)).toBeTruthy();
  });

  it("fills the dates from a quick range", () => {
    render(<ReportPdfForm organizations={ORGS} defaultOrganizationId={12} now={NOW} />);

    fireEvent.click(screen.getByRole("button", { name: "Bulan lalu" }));
    expect(input("Dari tanggal").value).toBe("2026-11-01");
    expect(input("Sampai tanggal").value).toBe("2026-11-30");

    fireEvent.click(screen.getByRole("button", { name: "Semua" }));
    expect(input("Dari tanggal").value).toBe("");
    expect(input("Sampai tanggal").value).toBe("");
  });

  it("requires an organisation", () => {
    render(<ReportPdfForm organizations={ORGS} defaultOrganizationId="" now={NOW} />);

    expect(input("Organisasi").value).toBe("");
    expect(downloadButton().disabled).toBe(true);

    fireEvent.change(input("Organisasi"), { target: { value: "7" } });
    expect(downloadButton().disabled).toBe(false);
  });

  it("blocks a start date after the end date", () => {
    render(<ReportPdfForm organizations={ORGS} defaultOrganizationId={12} now={NOW} />);

    fireEvent.change(input("Dari tanggal"), { target: { value: "2026-12-10" } });

    expect(screen.getByText('Tanggal "Dari" tidak boleh setelah "Sampai".')).toBeTruthy();
    expect(downloadButton().disabled).toBe(true);
  });

  it("downloads with the chosen filters and calls onDone", async () => {
    mocked.mockResolvedValue(undefined);
    const onDone = vi.fn();
    render(<ReportPdfForm organizations={ORGS} defaultOrganizationId={12} now={NOW} onDone={onDone} />);

    fireEvent.change(input("Status"), { target: { value: "closed" } });
    fireEvent.click(downloadButton());

    await waitFor(() => expect(onDone).toHaveBeenCalledTimes(1));
    expect(mocked).toHaveBeenCalledWith(
      reportPdfUrl({ organizationId: 12, from: "2026-11-08", to: "2026-12-07", status: "closed" }),
      "report-tiket-org-12-20261108-20261207.pdf"
    );
  });

  it("shows the server message when refused and stays open", async () => {
    mocked.mockRejectedValue(new Error("Ada 640 tiket, lewat batas PDF 500 tiket per file. Persempit rentang tanggal."));
    const onDone = vi.fn();
    render(<ReportPdfForm organizations={ORGS} defaultOrganizationId={12} now={NOW} onDone={onDone} />);

    fireEvent.click(downloadButton());

    expect((await screen.findByRole("alert")).textContent).toBe(
      "Ada 640 tiket, lewat batas PDF 500 tiket per file. Persempit rentang tanggal."
    );
    expect(onDone).not.toHaveBeenCalled();
    expect(downloadButton().disabled).toBe(false);
  });
});
