import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("@/lib/api", () => ({ apiFetch: vi.fn() }));

import { apiFetch } from "@/lib/api";
import { MAX_MENTIONS, appendMentions, filterCandidates, getMentionCandidates, mentionLine, mentionListPosition, mentionQueryAt, mentionsNotInBody, highlightMentions } from "./mentions";

const mocked = vi.mocked(apiFetch);

beforeEach(() => {
  mocked.mockReset();
});

describe("lib/mentions", () => {
  it("GETs mention candidates of a ticket", async () => {
    mocked.mockResolvedValue({ data: [{ id: 3, name: "Budi" }] });
    expect(await getMentionCandidates(7)).toEqual([{ id: 3, name: "Budi" }]);
    expect(mocked).toHaveBeenCalledWith("/portal/tickets/7/mention-candidates");
  });

  it("filters by name, skips already chosen, case-insensitive", () => {
    const all = [
      { id: 1, name: "Budi Santoso" },
      { id: 2, name: "Sari Wulandari" },
      { id: 3, name: "Bambang" },
    ];
    expect(filterCandidates(all, "b", [{ id: 3, name: "Bambang" }]).map((u) => u.id)).toEqual([1]);
    expect(filterCandidates(all, "", []).map((u) => u.id)).toEqual([1, 2, 3]);
  });

  it("appends mention_ids[] to the form", () => {
    const fd = new FormData();
    appendMentions(fd, [{ id: 4, name: "A" }, { id: 9, name: "B" }]);
    expect(fd.getAll("mention_ids[]")).toEqual(["4", "9"]);
  });

  it("formats the mention line and caps at the server limit", () => {
    expect(mentionLine([{ id: 1, name: "Sari" }, { id: 2, name: "Budi" }])).toBe("@Sari, @Budi");
    expect(mentionLine([])).toBe("");
    expect(MAX_MENTIONS).toBe(10);
  });
});

describe("mentionQueryAt (ketik @ di editor)", () => {
  it("finds the query right after @ at the cursor", () => {
    expect(mentionQueryAt("Tolong @")).toBe("");
    expect(mentionQueryAt("Tolong @di")).toBe("di");
    expect(mentionQueryAt("@Dina D")).toBe("Dina D");
  });

  it("ignores @ inside a word (e-mail) and closed or long queries", () => {
    expect(mentionQueryAt("kirim ke andi@uji")).toBeNull();
    expect(mentionQueryAt("Tolong cek")).toBeNull();
    expect(mentionQueryAt("@Dina  ")).toBeNull();
    expect(mentionQueryAt("@satu dua tiga empat")).toBeNull();
  });
});

describe("tampilan mention di catatan", () => {
  const dina = { id: 4, name: "Dina DBA" };
  const budi = { id: 2, name: "Budi" };

  it("only lists mentions that are not already written in the text", () => {
    expect(mentionsNotInBody("<p>@Dina DBA tolong dong din</p>", [dina, budi])).toEqual([budi]);
    expect(mentionsNotInBody("<p>din ini gimana ya</p>", [dina])).toEqual([dina]);
  });

  it("highlights @Name in the body html", () => {
    expect(highlightMentions("<p>@Dina DBA tolong dong din</p>", [dina])).toBe('<p><span class="kos-mention">@Dina DBA</span> tolong dong din</p>');
  });

  it("escapes names and leaves the body alone without mentions", () => {
    expect(highlightMentions("<p>halo</p>", [])).toBe("<p>halo</p>");
    expect(highlightMentions("<p>@O&amp;Brien cek</p>", [{ id: 9, name: "O&Brien" }])).toBe('<p><span class="kos-mention">@O&amp;Brien</span> cek</p>');
  });
});

describe("mentionListPosition", () => {
  const box = { left: 100, top: 1000, bottom: 1260, width: 600 };

  it("ruang di bawah cukup: daftar di bawah kursor", () => {
    expect(mentionListPosition(box, { left: 150, top: 1040, bottom: 1056 })).toEqual({ left: 50, top: 60, maxHeight: 196 });
  });

  it("kursor dekat dasar kotak pendek: daftar dibuka ke atas supaya tidak terpotong", () => {
    expect(mentionListPosition(box, { left: 150, top: 1230, bottom: 1246 })).toEqual({ left: 50, bottom: 34, maxHeight: 222 });
  });

  it("tidak keluar dari sisi kiri maupun kanan kotak", () => {
    expect(mentionListPosition(box, { left: 690, top: 1040, bottom: 1056 }).left).toBe(340);
    expect(mentionListPosition(box, { left: 100, top: 1040, bottom: 1056 }).left).toBe(8);
  });
});
