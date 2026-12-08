# Statistik tiket (fitur 19, G3) — desain

Status: mockup G3 ACC (asal ROSA dashboard). Inline di `feat/statistik-tiket` dari `origin/main` (berdiri sendiri, hanya dashboard Admin).

## Perilaku (mockup)

- Bagian **Statistik tiket** di dashboard Admin.
- Filter: **organisasi** (termasuk "Semua organisasi"), **rentang** 30 hari (per hari) · 6 bulan (per minggu) · 12 bulan penuh terakhir (per bulan) · Semua (per bulan) · **tanggal pilihan sendiri** (≤ 45 hari per hari, ≤ 190 hari per minggu, selebihnya per bulan).
- 4 angka: tiket masuk (rentang), tiket selesai (rentang), masih open sekarang, rata-rata penyelesaian (tiket yang selesai di rentang).
- Kalimat: "…: masuk M, selesai S. … tiket open bertambah/berkurang N" (atau tetap).
- Grafik garis **Tiket masuk dan selesai**; minggu/bulan pertama atau terakhir yang hanya sebagian diberi catatan.
- **Tiket per produk**: tiket masuk di rentang, urut terbanyak, "Tanpa produk" paling bawah, dengan jumlah yang masih open. Klik produk = filter tren dan angka (chip "Produk: X" bisa dihapus). Daftar produk sendiri tidak ikut filter produk.
- Setiap grafik bisa dilihat sebagai **tabel**.
- Produk dari `inventory_items.master_product_id` tiket; tanpa item = "Tanpa produk".
- Hari dihitung WIB (Asia/Jakarta). "Selesai" = `closed_at` di rentang.

## Keputusan default (pertanyaan terbuka di mockup)

- Ada pilihan **Semua organisasi** (seperti mockup).
- Yang melihat **superadmin saja** (dashboard Admin).
- Tiket per produk dari **tiket masuk** di rentang (seperti mockup).

## API

- `GET /api/admin/ticket-stats?organization_id=&range=d30|m6|m12|all|custom&from=&to=&product_id=` (`product_id=0` = Tanpa produk).
- Respons: `granularity`, `from`, `to`, `buckets[{start,end,label,partial,in,out}]`, `summary{in,out,open_now,avg_resolution_hours}`, `products[{id,name,in,open}]`.
- Custom: `from` ≤ `to` ≤ hari ini, wajib keduanya; salah → 422 berbahasa Indonesia.
- Grafik digambar sendiri (SVG), tanpa library baru.
