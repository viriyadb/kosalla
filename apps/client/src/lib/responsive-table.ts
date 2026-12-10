// Tabel yang di HP tampil sebagai kartu (revisi T4/T6). DOM-nya tetap satu tabel:
// di bawah md tiap baris jadi kotak flex yang membungkus, mulai md tabel biasa.

export const RT = {
  table: "block w-full text-sm md:table",
  head: "hidden md:table-header-group",
  body: "block md:table-row-group",
  row: "flex flex-wrap items-center gap-x-3 gap-y-2 border-t border-slate-100 px-4 py-3 hover:bg-slate-50/60 md:table-row md:p-0",
  /** Sel biasa: tanpa padding di HP, padding tabel mulai md. */
  cell: "md:table-cell md:px-5 md:py-3",
  /** Sel utama (tiket/nama): satu baris penuh di kartu HP. */
  main: "w-full md:w-auto md:table-cell md:px-5 md:py-3",
  /** Baris kosong / pesan: tetap blok di HP. */
  emptyRow: "block md:table-row",
  emptyCell: "block md:table-cell",
} as const;
