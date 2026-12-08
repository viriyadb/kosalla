import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("@/lib/api", () => ({ apiFetch: vi.fn() }));

import { apiFetch } from "@/lib/api";
import { MAX_MENTIONS, appendMentions, filterCandidates, getMentionCandidates, mentionLine, mentionQueryAt } from "./mentions";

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
