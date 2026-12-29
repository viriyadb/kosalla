import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, cleanup, waitFor } from "@testing-library/react";

vi.mock("@/lib/assistant", async (orig) => ({
  ...(await orig<typeof import("@/lib/assistant")>()),
  getConversation: vi.fn(),
  getTicketDraft: vi.fn(),
  resolveConversation: vi.fn(),
}));

import { getConversation, getTicketDraft, resolveConversation, type ConvRow } from "@/lib/assistant";
import CreateTicketAssistant from "./CreateTicketAssistant";

const get = vi.mocked(getConversation);
const draft = vi.mocked(getTicketDraft);
const resolve = vi.mocked(resolveConversation);

const conv: ConvRow = {
  id: 7,
  outcome: null,
  ticket_id: null,
  offer_ticket: false,
  messages: [
    { id: 1, role: "user", content: "DB lambat", sources: [], unanswered: false, blocked: false, feedback: null, created_at: null },
    { id: 2, role: "assistant", content: "Coba restart.", sources: [], unanswered: false, blocked: false, feedback: null, created_at: null },
  ],
};
const ticketDraft = { subject: "DB lambat", description: "Lambat sejak kemarin.", inventory_item_id: 3 };

beforeEach(() => {
  get.mockReset().mockResolvedValue(conv);
  draft.mockReset().mockResolvedValue(ticketDraft);
  resolve.mockReset().mockResolvedValue({ ...conv, outcome: "terjawab" });
});
afterEach(() => cleanup());

describe("CreateTicketAssistant", () => {
  it("continue button requests draft and calls onUseForm", async () => {
    const onUseForm = vi.fn();
    render(<CreateTicketAssistant initialConversationId={7} autoDraft={false} onUseForm={onUseForm} onSolved={() => {}} />);

    fireEvent.click(await screen.findByRole("button", { name: "Belum terjawab, lanjut buat tiket" }));

    await waitFor(() => expect(onUseForm).toHaveBeenCalledWith(ticketDraft, 7, false));
    expect(draft).toHaveBeenCalledWith(7);
  });

  it("direct form link skips draft", async () => {
    const onUseForm = vi.fn();
    render(<CreateTicketAssistant onUseForm={onUseForm} onSolved={() => {}} />);

    const direct = screen.getByRole("button", { name: "Langsung buat tiket" });
    expect(direct.className).toContain("min-h-11");
    expect(direct.className).toContain("border");
    expect(direct.className).not.toContain("underline");
    fireEvent.click(direct);

    expect(onUseForm).toHaveBeenCalledWith(null, null, false);
    expect(draft).not.toHaveBeenCalled();
    expect(screen.queryByRole("button", { name: "Belum terjawab, lanjut buat tiket" })).toBeNull();
  });

  it("masalah selesai resolves and calls onSolved", async () => {
    const onSolved = vi.fn();
    render(<CreateTicketAssistant initialConversationId={7} autoDraft={false} onUseForm={() => {}} onSolved={onSolved} />);

    fireEvent.click(await screen.findByRole("button", { name: "Masalah selesai" }));

    await waitFor(() => expect(onSolved).toHaveBeenCalled());
    expect(resolve).toHaveBeenCalledWith(7);
  });

  it("draft failure still opens empty form with failure flag", async () => {
    draft.mockRejectedValue(new Error("boom"));
    const onUseForm = vi.fn();
    render(<CreateTicketAssistant initialConversationId={7} autoDraft={false} onUseForm={onUseForm} onSolved={() => {}} />);

    fireEvent.click(await screen.findByRole("button", { name: "Belum terjawab, lanjut buat tiket" }));

    await waitFor(() => expect(onUseForm).toHaveBeenCalledWith(null, 7, true));
  });

  it("auto draft from ?percakapan opens the form directly", async () => {
    const onUseForm = vi.fn();
    render(<CreateTicketAssistant initialConversationId={7} autoDraft onUseForm={onUseForm} onSolved={() => {}} />);

    await waitFor(() => expect(onUseForm).toHaveBeenCalledWith(ticketDraft, 7, false));
  });
});
