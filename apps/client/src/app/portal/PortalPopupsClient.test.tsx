import { afterEach, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";

const api = vi.hoisted(() => ({ fn: vi.fn() }));
vi.mock("@/lib/api", () => ({ apiFetch: (...a: unknown[]) => api.fn(...a) }));

import PortalPopupsClient from "./PortalPopupsClient";

afterEach(cleanup);

it("pengingat kontrak memakai bahasa customer, tanpa kode D30 dan dengan tanggal Indonesia", async () => {
  api.fn.mockResolvedValue({
    items: [{ type: "contract_alert", contract_id: 1, contract_number: "CN-2", end_date: "2027-01-01", days_left: 3, alert_type: "D30" }],
  });
  render(<PortalPopupsClient />);

  expect(await screen.findByText("Kontrak akan habis")).toBeTruthy();
  expect(screen.getByText("1 Januari 2027")).toBeTruthy();
  expect(screen.getByText("3 hari")).toBeTruthy();
  expect(document.body.textContent).not.toContain("D30");
});
