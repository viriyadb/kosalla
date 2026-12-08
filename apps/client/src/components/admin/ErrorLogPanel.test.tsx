import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, cleanup, waitFor } from "@testing-library/react";

vi.mock("@/lib/error-logs", async (orig) => ({
  ...(await orig<typeof import("@/lib/error-logs")>()),
  listErrorLogs: vi.fn(),
  getErrorLog: vi.fn(),
  downloadErrorLogs: vi.fn(),
  downloadErrorLog: vi.fn(),
  downloadRawLog: vi.fn(),
}));

import { downloadErrorLogs, getErrorLog, listErrorLogs, type ErrorLogList } from "@/lib/error-logs";
import ErrorLogPanel from "./ErrorLogPanel";

const list = vi.mocked(listErrorLogs);
const detail = vi.mocked(getErrorLog);
const dl = vi.mocked(downloadErrorLogs);

const row = {
  id: 4, ref: "K7F2Q9", kind: "database" as const, class: "QueryException", message: "SQLSTATE[23505]: Unique violation",
  location: "app/Http/Controllers/Api/ContractController.php:36", page: "POST /api/admin/contracts", user: "#1 admin@uji.test",
  fields: ["organization_id", "contract_number"], created_at: "2026-12-08T00:58:32Z",
};
const payload: ErrorLogList = {
  data: [row],
  meta: { total: 1, current_page: 1, last_page: 1 },
  stats: { today: 1, week: 3, top_file: { file: "ContractController.php", count: 2 }, retention_days: 30 },
  downloads: [{ user: "Admin Uji", file: "log-error-K7F2Q9.txt", at: "2026-12-08T01:00:00Z" }],
};

beforeEach(() => {
  list.mockReset().mockResolvedValue(payload);
  detail.mockReset().mockResolvedValue({ ...row, trace: "#0 app/Http/Controllers/Api/ContractController.php(36)" });
  dl.mockReset().mockResolvedValue(undefined);
});
afterEach(() => cleanup());

describe("ErrorLogPanel", () => {
  it("shows stats, rows and recent downloads", async () => {
    render(<ErrorLogPanel />);

    expect(await screen.findByText("K7F2Q9")).toBeTruthy();
    expect(screen.getByText("app/Http/Controllers/Api/ContractController.php:36")).toBeTruthy();
    expect(screen.getByText("ContractController.php")).toBeTruthy();
    expect(screen.getByText("log-error-K7F2Q9.txt")).toBeTruthy();
    expect(list).toHaveBeenCalledWith({ days: 7, q: "", kind: "", page: 1 });
  });

  it("searches by code after typing stops", async () => {
    render(<ErrorLogPanel />);
    await screen.findByText("K7F2Q9");

    fireEvent.change(screen.getByLabelText("Cari log error"), { target: { value: "K7F2" } });

    await waitFor(() => expect(list).toHaveBeenLastCalledWith({ days: 7, q: "K7F2", kind: "", page: 1 }));
  });

  it("opens the detail with the trace", async () => {
    render(<ErrorLogPanel />);
    fireEvent.click(await screen.findByText("K7F2Q9"));

    expect(await screen.findByText("#0 app/Http/Controllers/Api/ContractController.php(36)")).toBeTruthy();
    expect(detail).toHaveBeenCalledWith(4);
  });

  it("downloads the filtered list", async () => {
    render(<ErrorLogPanel />);
    await screen.findByText("K7F2Q9");

    fireEvent.click(screen.getByRole("button", { name: /Unduh hasil filter/ }));

    await waitFor(() => expect(dl).toHaveBeenCalledWith({ days: 7, q: "", kind: "" }));
  });
});
