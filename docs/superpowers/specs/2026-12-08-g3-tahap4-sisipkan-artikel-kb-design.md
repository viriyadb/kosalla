# G3 tahap 4: Sisipkan artikel KB (fitur 21) — desain

Status: mockup G3 ACC (referensi Freshdesk "insert solution article", Zendesk Knowledge di panel balasan). Inline di `feat/gelombang-3`.

## Perilaku

- Di balasan **ke customer** (tab Percakapan), staf punya tombol **Sisipkan artikel KB**. Panel berisi **saran dari subject tiket**, dan kotak cari judul. Artikel yang dipilih jadi kartu di atas tombol kirim (bisa dihapus), maksimal 3 per balasan.
- Hanya artikel **terbit** dari **produk yang dimiliki organisasi tiket** (aturan yang sama dengan pembaca KB portal), supaya customer pasti boleh membacanya.
- Balasan yang terkirim menampilkan **kartu artikel** (judul + produk). Customer dan staf membuka isinya **di halaman tiket** tanpa pindah halaman.
- Daftar kandidat menampilkan **"dipakai di N tiket"** (jumlah tiket berbeda yang pernah disisipi artikel itu).

## Keputusan default (pertanyaan terbuka di mockup)

- Artikel **tidak** bisa disisipkan di catatan internal (hanya balasan ke customer).
- Jumlah pemakaian **hanya** di panel sisipkan, tidak di halaman Knowledge Base.

## Saran dari subject

- Subject dipecah jadi kata (≥ 3 huruf), kata umum Indonesia/Inggris dibuang, lalu dicocokkan ke judul artikel (`ilike`). Urut: kata yang cocok terbanyak, lalu yang paling sering dipakai, lalu terbaru. Maksimal 5.
- Catatan integrasi: fitur 3 Saran KB (`feat/saran-kb`) punya pencocokan sendiri di form tiket baru; saat digabung, pencocokan bisa disatukan.

## API

- Tabel `ticket_comment_articles` (`ticket_id`, `ticket_comment_id`, `kb_article_id`, unik per komentar+artikel).
- `GET /api/portal/tickets/{ticket}/kb-candidates?q=` (staf yang boleh melihat tiket) → `[{id, title, slug, product_name, uses}]`.
- `POST /api/tickets/{ticket}/comments` menerima `kb_article_ids[]` (maks 3; hanya staf, hanya balasan publik; artikel tidak sah diabaikan).
- Komentar menambah `articles: [{id, title, slug, product_name}]`.
- `GET /api/tickets/{ticket}/articles/{article}` → isi artikel, hanya bila artikel itu memang disisipkan di tiket ini dan user boleh melihat tiket.
