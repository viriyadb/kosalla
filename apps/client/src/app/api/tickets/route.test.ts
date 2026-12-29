// @vitest-environment node
import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("next/headers", () => ({
  cookies: async () => ({ get: (name: string) => (name === "kosalla_token" ? { value: "tok" } : undefined) }),
}));

import { POST } from "./route";

describe("POST /api/tickets (route Next)", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it("meneruskan upload_ids[] ke portal/tickets tanpa unggah kedua", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 201,
      json: async () => ({ message: "Ticket created", data: { id: 5 } }),
    });
    global.fetch = fetchMock as unknown as typeof fetch;

    const fd = new FormData();
    fd.append("subject", "Aplikasi error");
    fd.append("description_html", "<p>x</p>");
    fd.append("upload_ids[]", "11");
    fd.append("upload_ids[]", "12");

    const res = await POST(new Request("http://localhost/api/tickets", { method: "POST", body: fd }));

    expect(res.status).toBe(201);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0];
    expect(String(url)).toMatch(/\/portal\/tickets$/);
    const sent = init.body as FormData;
    expect(sent.getAll("upload_ids[]")).toEqual(["11", "12"]);
    expect(init.headers.Authorization).toBe("Bearer tok");
  });

  it("tanpa lampiran tidak mengirim upload_ids[]", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 201,
      json: async () => ({ data: { id: 6 } }),
    });
    global.fetch = fetchMock as unknown as typeof fetch;

    const fd = new FormData();
    fd.append("subject", "S");
    await POST(new Request("http://localhost/api/tickets", { method: "POST", body: fd }));

    expect((fetchMock.mock.calls[0][1].body as FormData).getAll("upload_ids[]")).toEqual([]);
    expect((fetchMock.mock.calls[0][1].body as FormData).get("assistant_conversation_id")).toBeNull();
  });

  it("meneruskan assistant_conversation_id (Asisten AI G4)", async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, status: 201, json: async () => ({ data: { id: 7 } }) });
    global.fetch = fetchMock as unknown as typeof fetch;

    const fd = new FormData();
    fd.append("subject", "S");
    fd.append("assistant_conversation_id", "42");
    await POST(new Request("http://localhost/api/tickets", { method: "POST", body: fd }));

    expect((fetchMock.mock.calls[0][1].body as FormData).get("assistant_conversation_id")).toBe("42");
  });

  // Halaman Buat tiket mengirim huruf kecil; klien lama huruf besar. Keduanya harus sampai.
  it.each([
    ["high", "high"],
    ["low", "low"],
    ["normal", "normal"],
    ["High", "high"],
    ["Low", "low"],
    ["Urgent", "high"],
    ["ngawur", "normal"],
    [null, "normal"],
  ])("prioritas %s diteruskan sebagai %s", async (input, expected) => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, status: 201, json: async () => ({ data: { id: 8 } }) });
    global.fetch = fetchMock as unknown as typeof fetch;

    const fd = new FormData();
    fd.append("subject", "S");
    if (input !== null) fd.append("priority", input);
    await POST(new Request("http://localhost/api/tickets", { method: "POST", body: fd }));

    expect((fetchMock.mock.calls[0][1].body as FormData).get("priority")).toBe(expected);
  });
});
