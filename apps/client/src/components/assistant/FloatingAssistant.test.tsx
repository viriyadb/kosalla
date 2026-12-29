import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, cleanup, waitFor } from "@testing-library/react";

const nav = vi.hoisted(() => ({ pathname: "/portal", push: vi.fn() }));
vi.mock("next/navigation", () => ({
  usePathname: () => nav.pathname,
  useRouter: () => ({ push: nav.push }),
}));
vi.mock("@/lib/assistant", async (orig) => ({
  ...(await orig<typeof import("@/lib/assistant")>()),
  getAiCapabilities: vi.fn(),
  getConversation: vi.fn(),
  startConversation: vi.fn(),
  sendMessage: vi.fn(),
}));

import { getAiCapabilities, getConversation, sendMessage, startConversation } from "@/lib/assistant";
import FloatingAssistant, { STORAGE_KEY } from "./FloatingAssistant";

const caps = vi.mocked(getAiCapabilities);
const get = vi.mocked(getConversation);

beforeEach(() => {
  nav.pathname = "/portal";
  nav.push.mockReset();
  caps.mockReset().mockResolvedValue({ assistant: true, draft: false, summary: false, topics: false });
  get.mockReset().mockResolvedValue({ id: 5, outcome: null, ticket_id: null, offer_ticket: false, messages: [] });
  sessionStorage.clear();
});
afterEach(() => cleanup());

describe("FloatingAssistant", () => {
  it("opens the chat panel from the floating button", async () => {
    render(<FloatingAssistant />);

    fireEvent.click(await screen.findByRole("button", { name: "Tanya Sala" }));
    expect(screen.getByLabelText("Pertanyaan untuk Sala")).toBeTruthy();    expect(screen.getByText("Asisten AI Kosalla")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Tutup Sala" })).toBeTruthy();
  });

  it("panel can be enlarged and shrunk again", async () => {
    render(<FloatingAssistant />);
    fireEvent.click(await screen.findByRole("button", { name: "Tanya Sala" }));

    fireEvent.click(screen.getByRole("button", { name: "Perbesar panel" }));
    expect(screen.getByRole("button", { name: "Kecilkan panel" })).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Kecilkan panel" }));
    expect(screen.getByRole("button", { name: "Perbesar panel" })).toBeTruthy();
  });

  it("hidden when capability off", async () => {
    caps.mockResolvedValue({ assistant: false, draft: false, summary: false, topics: false });
    render(<FloatingAssistant />);

    await waitFor(() => expect(caps).toHaveBeenCalled());
    expect(screen.queryByRole("button", { name: "Tanya Sala" })).toBeNull();
  });

  it("hidden on /portal/tickets/new", async () => {
    nav.pathname = "/portal/tickets/new";
    render(<FloatingAssistant />);

    await waitFor(() => expect(caps).toHaveBeenCalled());
    expect(screen.queryByRole("button", { name: "Tanya Sala" })).toBeNull();
  });

  it("Buat tiket closes the panel and forgets the conversation", async () => {
    sessionStorage.setItem(STORAGE_KEY, "5");
    get.mockResolvedValue({ id: 5, outcome: "belum_terjawab", ticket_id: null, offer_ticket: true, messages: [] });
    render(<FloatingAssistant />);

    fireEvent.click(await screen.findByRole("button", { name: "Tanya Sala" }));
    fireEvent.click(await screen.findByRole("button", { name: "Buat tiket" }));

    expect(nav.push).toHaveBeenCalledWith("/portal/tickets/new?percakapan=5");
    expect(sessionStorage.getItem(STORAGE_KEY)).toBeNull();
    expect(screen.queryByLabelText("Pertanyaan untuk Sala")).toBeNull();
  });

  it("restores conversation from sessionStorage", async () => {
    sessionStorage.setItem(STORAGE_KEY, "5");
    render(<FloatingAssistant />);

    fireEvent.click(await screen.findByRole("button", { name: "Tanya Sala" }));
    await waitFor(() => expect(get).toHaveBeenCalledWith(5));
  });

  it("membuka panel saat ada event kosalla:open-sala", async () => {
    render(<FloatingAssistant />);
    await screen.findByRole("button", { name: "Tanya Sala" });

    window.dispatchEvent(new CustomEvent("kosalla:open-sala"));
    expect(await screen.findByLabelText("Pertanyaan untuk Sala")).toBeTruthy();
  });

  it("pertanyaan dari beranda langsung dikirim sekali, tidak terulang saat panel dibuka lagi", async () => {
    const conv = { id: 9, outcome: null, ticket_id: null, offer_ticket: false, messages: [] };
    vi.mocked(startConversation).mockReset().mockResolvedValue(conv);
    vi.mocked(sendMessage).mockReset().mockResolvedValue(conv);
    render(<FloatingAssistant />);
    await screen.findByRole("button", { name: "Tanya Sala" });

    window.dispatchEvent(new CustomEvent("kosalla:open-sala", { detail: { question: "DB lambat" } }));
    await waitFor(() => expect(sendMessage).toHaveBeenCalledWith(9, "DB lambat"));

    fireEvent.click(screen.getByRole("button", { name: "Tutup Sala" }));
    fireEvent.click(screen.getByRole("button", { name: "Tanya Sala" }));
    await screen.findByLabelText("Pertanyaan untuk Sala");
    expect(sendMessage).toHaveBeenCalledTimes(1);
  });

  it("Sala gagal menjawab: tulisan customer kembali ke kotak pertanyaan", async () => {
    vi.mocked(startConversation).mockReset().mockRejectedValue(new Error("Asisten sedang tidak tersedia, coba lagi nanti."));
    render(<FloatingAssistant />);
    await screen.findByRole("button", { name: "Tanya Sala" });

    window.dispatchEvent(new CustomEvent("kosalla:open-sala", { detail: { question: "DB lambat" } }));

    expect(await screen.findByText("Asisten sedang tidak tersedia, coba lagi nanti.")).toBeTruthy();
    expect((screen.getByLabelText("Pertanyaan untuk Sala") as HTMLTextAreaElement).value).toBe("DB lambat");
  });
});
