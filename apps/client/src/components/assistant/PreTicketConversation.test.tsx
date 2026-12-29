import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, cleanup, waitFor } from "@testing-library/react";

vi.mock("@/lib/assistant", async (orig) => ({
  ...(await orig<typeof import("@/lib/assistant")>()),
  getTicketAssistantConversation: vi.fn(),
}));

import { getTicketAssistantConversation } from "@/lib/assistant";
import PreTicketConversation from "./PreTicketConversation";

const get = vi.mocked(getTicketAssistantConversation);

beforeEach(() => {
  get.mockReset();
});
afterEach(() => cleanup());

describe("PreTicketConversation", () => {
  it("renders nothing when null", async () => {
    get.mockResolvedValue({ conversation: null });
    const { container } = render(<PreTicketConversation ticketId={5} />);

    await waitFor(() => expect(get).toHaveBeenCalledWith(5));
    expect(container.textContent).toBe("");
  });

  it("renders messages", async () => {
    get.mockResolvedValue({
      conversation: {
        id: 1,
        created_at: "2026-12-16T03:00:00Z",
        messages: [
          { id: 1, role: "user", content: "DB lambat", sources: [], unanswered: false, blocked: false, feedback: null, created_at: null },
          { id: 2, role: "assistant", content: "Coba restart.", sources: [{ type: "kb", title: "Panduan DB", page: null }], unanswered: false, blocked: false, feedback: null, created_at: null },
        ],
      },
    });
    render(<PreTicketConversation ticketId={5} />);

    expect(await screen.findByRole("heading", { level: 2, name: "Sebelum tiket dibuat" })).toBeTruthy();
    expect(screen.getByText("Percakapan customer dengan Asisten AI. Hanya terlihat staf.")).toBeTruthy();
    expect(screen.getByText("DB lambat")).toBeTruthy();
    expect(screen.getByText("Coba restart.")).toBeTruthy();
    expect(screen.getByText("Sumber: Panduan DB")).toBeTruthy();
  });

  it("renders nothing when the request fails", async () => {
    get.mockRejectedValue(new Error("403"));
    const { container } = render(<PreTicketConversation ticketId={5} />);

    await waitFor(() => expect(get).toHaveBeenCalled());
    expect(container.textContent).toBe("");
  });
});
