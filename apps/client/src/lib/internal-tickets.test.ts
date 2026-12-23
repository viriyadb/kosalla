import { describe, it, expect, vi, beforeEach } from "vitest";

const apiFetch = vi.fn();
vi.mock("@/lib/api", () => ({ apiFetch: (...a: unknown[]) => apiFetch(...a) }));

import { createInternalTicket, getInternalOptions, listInternalTickets, textToHtml } from "./internal-tickets";

describe("lib/internal-tickets", () => {
  beforeEach(() => apiFetch.mockReset().mockResolvedValue({}));

  it("mengambil opsi form", async () => {
    await getInternalOptions();
    expect(apiFetch).toHaveBeenCalledWith("/portal/internal-tickets/options");
  });

  it("daftar memakai scope", async () => {
    apiFetch.mockResolvedValue({ data: [] });
    const res = await listInternalTickets("division");
    expect(apiFetch).toHaveBeenCalledWith("/portal/internal-tickets?scope=division&page=1");
    expect(res).toEqual({ data: [], current_page: 1, last_page: 1, total: 0 });
  });

  it("daftar membawa halaman dan jumlah dari server", async () => {
    apiFetch.mockResolvedValue({ data: [{ id: 21 }], current_page: 2, last_page: 2, total: 21 });
    const res = await listInternalTickets("mine", 2);
    expect(apiFetch).toHaveBeenCalledWith("/portal/internal-tickets?scope=mine&page=2");
    expect(res).toMatchObject({ current_page: 2, last_page: 2, total: 21 });
  });

  it("membuat tiket internal dengan JSON", async () => {
    await createInternalTicket({ master_product_id: 7, subject: "Bug", description_html: "<p>x</p>", priority: "high", upload_ids: [3] });
    const [path, init] = apiFetch.mock.calls[0];
    expect(path).toBe("/portal/internal-tickets");
    expect(init.method).toBe("POST");
    expect(JSON.parse(init.body)).toEqual({ master_product_id: 7, subject: "Bug", description_html: "<p>x</p>", priority: "high", upload_ids: [3] });
  });

  it("textToHtml meloloskan karakter HTML dan memecah baris", () => {
    expect(textToHtml("a < b\nbaris 2")).toBe("<p>a &lt; b<br>baris 2</p>");
  });
});

describe("internalCommentBadge", () => {
  it("pembuat tiket = PELAPOR, lainnya = nama tim tujuan", async () => {
    const { internalCommentBadge } = await import("./internal-tickets");
    expect(internalCommentBadge(5, 5, "Tim RND Uji").label).toBe("Pelapor");
    expect(internalCommentBadge(8, 5, "Tim RND Uji").label).toBe("Tim RND Uji");
    expect(internalCommentBadge(8, 5, null).label).toBe("Tim tujuan");
    expect(internalCommentBadge(5, 5, "X").side).toBe("reporter");
  });

  it("pelapor disertai divisinya bila diketahui", async () => {
    const { internalCommentBadge } = await import("./internal-tickets");
    expect(internalCommentBadge(5, 5, "Tim RND Uji", "Tim Support Uji").label).toBe("Pelapor · Tim Support Uji");
    expect(internalCommentBadge(8, 5, "Tim RND Uji", "Tim Support Uji").label).toBe("Tim RND Uji");
  });
});
