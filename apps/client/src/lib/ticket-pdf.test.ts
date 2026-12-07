import { describe, it, expect, vi, beforeEach } from "vitest";
import { API_BASE } from "./api";
import {
  downloadPdf,
  filenameFromDisposition,
  presetRange,
  reportFallbackName,
  reportPdfUrl,
  ticketFallbackName,
  ticketPdfUrl,
  todayWib,
} from "./ticket-pdf";

type FakeRes = {
  ok: boolean;
  status: number;
  headers: { get: (k: string) => string | null };
  json: () => Promise<unknown>;
  blob: () => Promise<Blob>;
};

function mockFetch(over: Partial<FakeRes> & { disposition?: string | null } = {}) {
  const { disposition = null, ...rest } = over;
  const res: FakeRes = {
    ok: true,
    status: 200,
    headers: { get: (k: string) => (k.toLowerCase() === "content-disposition" ? disposition : null) },
    json: async () => ({}),
    blob: async () => new Blob(["%PDF"]),
    ...rest,
  };
  const fn = vi.fn().mockResolvedValue(res);
  global.fetch = fn as unknown as typeof fetch;
  return fn;
}

function stubDownloadDom() {
  URL.createObjectURL = vi.fn(() => "blob:x") as unknown as typeof URL.createObjectURL;
  URL.revokeObjectURL = vi.fn() as unknown as typeof URL.revokeObjectURL;
  const names: string[] = [];
  vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (this: HTMLAnchorElement) {
    names.push(this.download);
  });
  return names;
}

beforeEach(() => {
  vi.restoreAllMocks();
  localStorage.clear();
});

describe("lib/ticket-pdf URL", () => {
  it("builds the single-ticket URL with and without internal notes", () => {
    expect(ticketPdfUrl(42, false)).toBe(`${API_BASE}/tickets/42/pdf`);
    expect(ticketPdfUrl("42", true)).toBe(`${API_BASE}/tickets/42/pdf?internal=1`);
  });

  it("builds the report URL with only the filled filters", () => {
    expect(reportPdfUrl({ organizationId: 7 })).toBe(`${API_BASE}/tickets/report-pdf?organization_id=7`);
    expect(
      reportPdfUrl({ organizationId: 7, from: "2026-11-01", to: "2026-11-30", status: "closed" })
    ).toBe(`${API_BASE}/tickets/report-pdf?organization_id=7&from=2026-11-01&to=2026-11-30&status=closed`);
    expect(reportPdfUrl({ organizationId: 7, from: "", to: "", status: "" })).toBe(
      `${API_BASE}/tickets/report-pdf?organization_id=7`
    );
  });
});

describe("lib/ticket-pdf rentang cepat (WIB)", () => {
  // 6 Des 17.30 UTC = 7 Des 00.30 WIB
  const now = new Date("2026-12-06T17:30:00Z");

  it("uses the WIB date as today", () => {
    expect(todayWib(now)).toBe("2026-12-07");
    expect(todayWib(new Date("2026-12-06T16:59:00Z"))).toBe("2026-12-06");
  });

  it("computes the preset ranges", () => {
    expect(presetRange("d30", now)).toEqual({ from: "2026-11-08", to: "2026-12-07" });
    expect(presetRange("prev", now)).toEqual({ from: "2026-11-01", to: "2026-11-30" });
    expect(presetRange("ytd", now)).toEqual({ from: "2026-01-01", to: "2026-12-07" });
    expect(presetRange("all", now)).toEqual({ from: "", to: "" });
  });

  it("goes back to December of last year in January", () => {
    expect(presetRange("prev", new Date("2027-01-15T03:00:00Z"))).toEqual({ from: "2026-12-01", to: "2026-12-31" });
  });
});

describe("lib/ticket-pdf nama file", () => {
  it("reads the filename from Content-Disposition", () => {
    expect(filenameFromDisposition('attachment; filename="TCK-7-1.pdf"')).toBe("TCK-7-1.pdf");
    expect(filenameFromDisposition("attachment; filename=report.pdf")).toBe("report.pdf");
    expect(filenameFromDisposition("attachment; filename*=UTF-8''r%C3%A9port.pdf")).toBe("réport.pdf");
    expect(filenameFromDisposition(null)).toBeNull();
    expect(filenameFromDisposition("inline")).toBeNull();
  });

  it("builds fallback names", () => {
    expect(ticketFallbackName("TCK-7-20261121-0012", false)).toBe("TCK-7-20261121-0012.pdf");
    expect(ticketFallbackName("TCK-7-20261121-0012", true)).toBe("TCK-7-20261121-0012-internal.pdf");
    expect(reportFallbackName(12, "2026-11-01", "2026-11-30")).toBe("report-tiket-org-12-20261101-20261130.pdf");
    expect(reportFallbackName(12, "", "")).toBe("report-tiket-org-12-semua.pdf");
    expect(reportFallbackName(12, "", "2026-11-30")).toBe("report-tiket-org-12-awal-20261130.pdf");
  });
});

describe("lib/ticket-pdf downloadPdf", () => {
  it("downloads with the server filename and sends the Bearer token", async () => {
    localStorage.setItem("kosalla_token", "tok-1");
    const fetchMock = mockFetch({ disposition: 'attachment; filename="TCK-7-1-internal.pdf"' });
    const names = stubDownloadDom();

    await downloadPdf("https://api/x.pdf", "cadangan.pdf");

    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("https://api/x.pdf");
    expect((init.headers as Record<string, string>).Authorization).toBe("Bearer tok-1");
    expect(names).toEqual(["TCK-7-1-internal.pdf"]);
  });

  it("falls back to the given name when the header is missing", async () => {
    mockFetch();
    const names = stubDownloadDom();

    await downloadPdf("https://api/x.pdf", "cadangan.pdf");

    expect(names).toEqual(["cadangan.pdf"]);
  });

  it("throws the server message when refused", async () => {
    mockFetch({
      ok: false,
      status: 422,
      json: async () => ({ message: "Ada 640 tiket, lewat batas PDF 500 tiket per file. Persempit rentang tanggal." }),
    });

    await expect(downloadPdf("https://api/x.pdf", "a.pdf")).rejects.toThrow(
      "Ada 640 tiket, lewat batas PDF 500 tiket per file. Persempit rentang tanggal."
    );
  });

  it("throws a generic message when the error has no JSON", async () => {
    mockFetch({
      ok: false,
      status: 500,
      json: async () => {
        throw new Error("not json");
      },
    });

    await expect(downloadPdf("https://api/x.pdf", "a.pdf")).rejects.toThrow("Gagal membuat PDF. Coba lagi.");
  });

  it("throws a generic message when the network fails", async () => {
    global.fetch = vi.fn().mockRejectedValue(new TypeError("Failed to fetch")) as unknown as typeof fetch;

    await expect(downloadPdf("https://api/x.pdf", "a.pdf")).rejects.toThrow("Gagal membuat PDF. Coba lagi.");
  });
});
