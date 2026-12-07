# Saran artikel KB (fitur 12, fase 2) — desain

Status: ACC 12 Nov 2026. User 2026-12-02: "gasskan aja yg kecil kecil" — dikerjakan dari keputusan mockup ACC.

## Kenapa

Customer langsung membuat tiket walau jawabannya sudah ada di Knowledge Base. Form tiket baru hanya menyarankan cek KB lewat teks.

## Yang dibuat (keputusan mockup ACC)

- Saat customer mengetik **Subject** di form tiket baru, sampai **3 artikel KB** yang cocok muncul tepat di bawahnya. Tanpa AI.
- Subject dipecah jadi kata kunci: huruf kecil, dipisah selain huruf/angka, minimal 3 huruf, kata umum dibuang (daftar stopword sama dengan mockup: yang, dan, di, ke, dari, setelah, sebelum, tidak, bisa, saat, untuk, pada, ini, itu, ada, sudah, saya, kami, dengan, atau, jadi, juga, masih, sejak, tolong, mohon, kenapa, gimana, bagaimana, tiap, setiap).
- Skor per artikel: tiap kata kunci yang ada di judul +3, di isi +1. Urut skor tertinggi, lalu terbit terbaru. Skor 0 tidak tampil.
- **Hanya artikel terbit** (`status = published`, `published_at` terisi) dari **produk milik organisasi customer** — aturan yang sama dengan daftar KB portal.
- Tiap saran: judul (kata kunci ditandai), produk, cuplikan isi ±140 karakter tanpa HTML, tautan **Baca artikel** ke halaman tutorial yang ada (`/portal/tutorial/<slug>`, tab baru supaya isian form tidak hilang).
- Dua pilihan: **Masalah saya selesai** (form diganti pesan "Senang masalahnya sudah selesai. Tiket tidak dibuat." + tombol kembali ke form; isian tetap tersimpan) dan **Tetap buat tiket** (saran disembunyikan sampai subject berubah).

## Bukan tujuan

- Pencarian makna / AI (fitur 20).
- Memperbaiki bug `%`/`_` di pencarian KB yang sudah ada (bug terpisah, belum di-go-ahead). Endpoint baru ini meng-escape `%`, `_`, `\` di kata kunci.

## Kondisi kode (dicek 2026-12-02)

- `PortalKbController::index` (`GET /api/portal/kb/articles`): filter published + `ownedMasterProductIds($orgId)`, cari `title ilike`. `resolveOrgId`: superadmin wajib `org_id`, viriyastaff boleh override, custstaff = org sendiri.
- Tabel `kb_articles`: `title`, `slug`, `body_html`, `product_id`, `status`, `published_at` (tanpa kolom tag).
- Form tiket baru: `apps/client/src/app/portal/tickets/new/page.tsx`, state `subject`.

## API

`GET /api/portal/kb/suggest?q=<subject>` di grup `portal/kb` yang sama. Respons `{ data: [{ id, title, slug, product_name, excerpt, keywords }] }` maksimal 3. `q` tanpa kata kunci → `{ data: [] }`.
