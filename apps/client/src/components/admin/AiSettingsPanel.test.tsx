import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, cleanup, waitFor, within } from "@testing-library/react";

vi.mock("@/lib/ai-settings", async (orig) => ({
  ...(await orig<typeof import("@/lib/ai-settings")>()),
  getAiSettings: vi.fn(),
  saveAiSettings: vi.fn(),
  setOrgAi: vi.fn(),
  getAiStatus: vi.fn(),
}));

import { getAiSettings, getAiStatus, saveAiSettings, setOrgAi, type AiSettingsPayload } from "@/lib/ai-settings";
import AiSettingsPanel from "./AiSettingsPanel";

const get = vi.mocked(getAiSettings);
const save = vi.mocked(saveAiSettings);
const setOrg = vi.mocked(setOrgAi);
const status = vi.mocked(getAiStatus);

const base: AiSettingsPayload = {
  settings: { enabled: true, assistant_enabled: true, draft_enabled: true, topics_enabled: true, summary_enabled: true },
  organizations: [
    { id: 5, name: "PT Uji Gelombang", ai_enabled: false, changed_by: null, changed_at: null },
  ],
  usage: [
    { organization_id: 5, organization: "PT Uji Gelombang", assistant: 142, draft: 37, summary: 21, topics: 0, document: 2, unanswered: 9 },
  ],
  history: [{ at: "2026-12-15T03:12:00Z", by: "Admin Uji", text: "AI di Kosalla: mati → nyala" }],
};

beforeEach(() => {
  get.mockReset().mockResolvedValue(base);
  save.mockReset();
  setOrg.mockReset();
  status.mockReset().mockResolvedValue({ ok: true, checked_at: "2026-12-15T03:00:00Z" });
});
afterEach(() => cleanup());

describe("AiSettingsPanel", () => {
  it("shows server status, organizations, usage and history", async () => {
    render(<AiSettingsPanel />);

    expect(await screen.findByText("Server AI terhubung")).toBeTruthy();
    expect(screen.getAllByText("PT Uji Gelombang").length).toBeGreaterThan(0);
    expect(screen.getByText("Belum pernah diubah")).toBeTruthy();
    expect(screen.getByText("142")).toBeTruthy();
    expect(screen.getByText("AI di Kosalla: mati → nyala")).toBeTruthy();
  });

  it("shows disconnected status", async () => {
    status.mockResolvedValue({ ok: false, checked_at: "2026-12-15T03:00:00Z" });
    render(<AiSettingsPanel />);
    expect(await screen.findByText("Server AI tidak terhubung")).toBeTruthy();
  });

  it("toggles an organization and shows who changed it", async () => {
    setOrg.mockResolvedValue({
      ...base,
      organizations: [{ id: 5, name: "PT Uji Gelombang", ai_enabled: true, changed_by: "Admin Uji", changed_at: "2026-12-15T03:12:00Z" }],
    });
    render(<AiSettingsPanel />);

    fireEvent.click(await screen.findByRole("switch", { name: "AI PT Uji Gelombang" }));

    await waitFor(() => expect(setOrg).toHaveBeenCalledWith(5, true));
    const row = (await screen.findByRole("switch", { name: "AI PT Uji Gelombang" })).closest("tr")!;
    await waitFor(() => expect(within(row).getByText(/Admin Uji/)).toBeTruthy());
  });

  it("saves a feature switch immediately", async () => {
    save.mockResolvedValue({ ...base, settings: { ...base.settings, draft_enabled: false } });
    render(<AiSettingsPanel />);

    fireEvent.click(await screen.findByRole("switch", { name: "Draf balasan" }));

    await waitFor(() => expect(save).toHaveBeenCalledWith({ ...base.settings, draft_enabled: false }));
    await waitFor(() => expect(screen.getByRole("switch", { name: "Draf balasan" }).getAttribute("aria-checked")).toBe("false"));
  });

  it("shows an error and reverts the switch when saving fails", async () => {
    save.mockRejectedValue(new Error("Gagal menyimpan pengaturan AI."));
    render(<AiSettingsPanel />);

    const sw = await screen.findByRole("switch", { name: "Draf balasan" });
    fireEvent.click(sw);

    expect(await screen.findByText("Gagal menyimpan pengaturan AI.")).toBeTruthy();
    await waitFor(() => expect(screen.getByRole("switch", { name: "Draf balasan" }).getAttribute("aria-checked")).toBe("true"));
  });
});
