import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, cleanup, waitFor } from "@testing-library/react";

vi.mock("@/lib/assistant", async (orig) => ({
  ...(await orig<typeof import("@/lib/assistant")>()),
  startConversation: vi.fn(),
  getConversation: vi.fn(),
  sendMessage: vi.fn(),
  sendFeedback: vi.fn(),
  getSuggestions: vi.fn(),
}));

import { getConversation, getSuggestions, sendFeedback, sendMessage, startConversation, type ConvRow } from "@/lib/assistant";
import AssistantChat from "./AssistantChat";

const start = vi.mocked(startConversation);
const get = vi.mocked(getConversation);
const send = vi.mocked(sendMessage);
const feedback = vi.mocked(sendFeedback);
const suggestions = vi.mocked(getSuggestions);

const answered: ConvRow = {
  id: 7,
  outcome: null,
  ticket_id: null,
  offer_ticket: false,
  messages: [
    { id: 1, role: "user", content: "Cara restart?", sources: [], unanswered: false, blocked: false, feedback: null, created_at: null },
    {
      id: 2,
      role: "assistant",
      content: "Buka menu Layanan.",
      sources: [{ type: "document", title: "panduan.pdf", page: 3 }],
      unanswered: false,
      blocked: false,
      feedback: null,
      created_at: null,
    },
  ],
};

beforeEach(() => {
  start.mockReset().mockResolvedValue({ ...answered, messages: [] });
  get.mockReset().mockResolvedValue(answered);
  send.mockReset().mockResolvedValue(answered);
  suggestions.mockReset().mockResolvedValue([]);
  feedback.mockReset().mockResolvedValue({ ...answered, messages: [answered.messages[0], { ...answered.messages[1], feedback: "terjawab" }] });
});
afterEach(() => cleanup());

describe("AssistantChat", () => {
  it("renders labels, sources and feedback buttons", async () => {
    render(<AssistantChat conversationId={7} onConversation={() => {}} />);

    expect(await screen.findByText("Buka menu Layanan.")).toBeTruthy();
    expect(screen.getByText("Anda")).toBeTruthy();
    expect(screen.getByText("Sala")).toBeTruthy();
    expect(screen.getByText("Sumber: panduan.pdf hlm. 3")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Terjawab, terima kasih" }));
    await waitFor(() => expect(feedback).toHaveBeenCalledWith(2, true));
    await waitFor(() => expect(screen.queryByRole("button", { name: "Belum terjawab" })).toBeNull());
  });

  it("sends a question and shows typing state", async () => {
    let resolve!: (c: ConvRow) => void;
    send.mockReturnValue(new Promise((r) => (resolve = r)));
    const onConversation = vi.fn();
    render(<AssistantChat conversationId={null} onConversation={onConversation} />);

    fireEvent.change(screen.getByLabelText("Pertanyaan untuk Sala"), { target: { value: "Cara restart?" } });
    fireEvent.click(screen.getByRole("button", { name: "Kirim" }));

    expect(await screen.findByText("Sala sedang menyiapkan jawaban…")).toBeTruthy();
    await waitFor(() => expect(start).toHaveBeenCalled());
    expect(onConversation).toHaveBeenCalledWith(7);
    expect(send).toHaveBeenCalledWith(7, "Cara restart?");
    resolve(answered);
    expect(await screen.findByText("Buka menu Layanan.")).toBeTruthy();
    expect(screen.queryByText("Sala sedang menyiapkan jawaban…")).toBeNull();
  });

  it("shows friendly error on 503 and keeps input enabled", async () => {
    send.mockRejectedValue(Object.assign(new Error("Asisten sedang tidak tersedia, coba lagi nanti."), { status: 503 }));
    render(<AssistantChat conversationId={7} onConversation={() => {}} />);
    await screen.findByText("Buka menu Layanan.");

    fireEvent.change(screen.getByLabelText("Pertanyaan untuk Sala"), { target: { value: "Halo" } });
    fireEvent.click(screen.getByRole("button", { name: "Kirim" }));

    expect(await screen.findByText("Asisten sedang tidak tersedia, coba lagi nanti.")).toBeTruthy();
    expect((screen.getByLabelText("Pertanyaan untuk Sala") as HTMLTextAreaElement).disabled).toBe(false);
  });

  it("shows Buat tiket when offer_ticket", async () => {
    const conv = { ...answered, offer_ticket: true };
    get.mockResolvedValue(conv);
    const onOfferTicket = vi.fn();
    render(<AssistantChat conversationId={7} onConversation={() => {}} onOfferTicket={onOfferTicket} />);

    fireEvent.click(await screen.findByRole("button", { name: "Buat tiket" }));
    expect(onOfferTicket).toHaveBeenCalledWith(conv);
  });

  it("renders assistant markdown as formatted text", async () => {
    get.mockResolvedValue({
      ...answered,
      messages: [answered.messages[0], { ...answered.messages[1], content: "**Penting**:\n1. Tambah datafile\n2. Restart" }],
    });
    const { container } = render(<AssistantChat conversationId={7} onConversation={() => {}} />);

    expect(await screen.findByText("Penting")).toBeTruthy();
    expect(container.querySelector("strong")?.textContent).toBe("Penting");
    expect(container.querySelectorAll("ol li").length).toBe(2);
    expect(container.textContent).not.toContain("**");
  });

  it("drops a conversation that no longer exists", async () => {
    get.mockRejectedValue(Object.assign(new Error("Not found"), { status: 404 }));
    const onConversation = vi.fn();
    render(<AssistantChat conversationId={99} onConversation={onConversation} />);

    await waitFor(() => expect(onConversation).toHaveBeenCalledWith(null));
  });

  it("sapaan tanpa sumber: tanpa tombol Terjawab / Belum terjawab", async () => {
    const greeting: ConvRow = {
      ...answered,
      messages: [
        { ...answered.messages[0], content: "halo" },
        { ...answered.messages[1], content: "Halo! Ada yang bisa dibantu?", sources: [] },
      ],
    };
    get.mockResolvedValueOnce(greeting);
    render(<AssistantChat conversationId={7} onConversation={() => {}} />);

    expect(await screen.findByText("Halo! Ada yang bisa dibantu?")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Terjawab, terima kasih" })).toBeNull();
  });

  it("jawaban belum terjawab: tanpa tombol penilaian", async () => {
    get.mockResolvedValueOnce({ ...answered, messages: [answered.messages[0], { ...answered.messages[1], unanswered: true }] });
    render(<AssistantChat conversationId={7} onConversation={() => {}} />);

    expect(await screen.findByText("Buka menu Layanan.")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Belum terjawab" })).toBeNull();
  });

  it("penolakan produk lain: nama produk tebal, tombol Buat tiket, tanpa tombol penilaian", async () => {
    get.mockResolvedValueOnce({
      ...answered,
      outcome: "produk_lain",
      offer_ticket: true,
      messages: [
        answered.messages[0],
        { ...answered.messages[1], content: "Sala hanya membantu untuk produk Anda: **Oracle Database**.", sources: [], other_product: true },
      ],
    });
    render(<AssistantChat conversationId={7} onConversation={() => {}} onOfferTicket={() => {}} />);

    expect((await screen.findByText("Oracle Database")).tagName).toBe("STRONG");
    expect(screen.getByRole("button", { name: "Buat tiket" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Belum terjawab" })).toBeNull();
  });

  it("chat kosong menampilkan contoh pertanyaan yang bisa diklik", async () => {
    suggestions.mockResolvedValueOnce(["Reset password user database", "Backup Oracle gagal karena disk penuh"]);
    render(<AssistantChat conversationId={null} onConversation={() => {}} />);

    fireEvent.click(await screen.findByRole("button", { name: "Reset password user database" }));

    await waitFor(() => expect(send).toHaveBeenCalledWith(7, "Reset password user database"));
  });

  it("sapaan awal memakai istilah Pengetahuan", () => {
    render(<AssistantChat conversationId={null} onConversation={() => {}} />);
    expect(screen.getByText(/Sala menjawab dari Pengetahuan dan dokumen produk Anda\./)).toBeTruthy();
  });

  it("saat menunggu jawaban, Sala tampil sedang berpikir", async () => {
    send.mockReturnValueOnce(new Promise(() => {}));
    const { container } = render(<AssistantChat conversationId={7} onConversation={() => {}} />);
    await screen.findByText("Buka menu Layanan.");

    fireEvent.change(screen.getByLabelText("Pertanyaan untuk Sala"), { target: { value: "U171?" } });
    fireEvent.submit(screen.getByLabelText("Pertanyaan untuk Sala").closest("form")!);

    expect(await screen.findByText("Sala sedang menyiapkan jawaban…")).toBeTruthy();
    expect(container.querySelector("svg.sala-thinking")).toBeTruthy();
  });
});
