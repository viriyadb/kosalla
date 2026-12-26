import { describe, expect, it } from "vitest";
import { CATEGORY_OPTIONS, categoryLabel, statusLabel } from "./ticket-labels";

describe("statusLabel", () => {
  it("menerjemahkan status tiket, huruf besar/kecil diabaikan", () => {
    expect(statusLabel("open")).toBe("Terbuka");
    expect(statusLabel("Closed")).toBe("Ditutup");
    expect(statusLabel("in_progress")).toBe("Dikerjakan");
    expect(statusLabel("resolved")).toBe("Selesai");
  });

  it("status lain tampil apa adanya; kosong jadi tanda hubung", () => {
    expect(statusLabel("menunggu")).toBe("menunggu");
    expect(statusLabel(null)).toBe("-");
  });
});

describe("categoryLabel", () => {
  it("nilai yang disimpan tetap bahasa Inggris, yang tampil bahasa Indonesia", () => {
    expect(CATEGORY_OPTIONS.map((c) => c.value)).toEqual(["Installation", "General Error", "Performance Issue", "Bug", "Others"]);
    expect(CATEGORY_OPTIONS.map((c) => c.label)).toEqual(["Instalasi", "Error umum", "Masalah performa", "Bug", "Lainnya"]);
    expect(categoryLabel("General Error")).toBe("Error umum");
  });

  it("kategori lama yang tidak dikenal tampil apa adanya; kosong jadi tanda hubung", () => {
    expect(categoryLabel("Konsultasi")).toBe("Konsultasi");
    expect(categoryLabel(undefined)).toBe("-");
  });
});
