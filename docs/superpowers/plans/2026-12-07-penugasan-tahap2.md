# Penugasan Tahap 2 Implementation Plan

> Eksekusi inline (permintaan user 2026-12-07). Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Ketersediaan PIC (fitur 10) dan Tiket Saya (fitur 13) di atas paket penugasan tahap 1.

**Architecture:** Tabel `user_unavailabilities` + `DatabaseAvailability` (implementasi `AvailabilityChecker`, diikat di `AppServiceProvider`). Controller portal baru `PortalAvailabilityController`, `PortalReassignController`, `PortalMyTicketsController`. Perencana pengalihan `ReassignPlanner` memakai `PicPicker`; eksekusi lewat `TicketAssignmentService::changePic`. Email ganti PIC dipindah ke `PicChangeNotifier` supaya dipakai ganti manual dan pengalihan. Web: halaman `/portal/availability`, `/portal/my-tickets`, helper `lib/availability.ts`, `lib/my-tickets.ts`.

**Spec:** `docs/superpowers/specs/2026-12-07-penugasan-tahap2-design.md`

## Global Constraints

- Branch lokal `feat/penugasan`, jangan push. Commit identitas git user, tanpa atribusi Claude.
- Test API: DB `kosalla_test_penugasan` lewat `phpunit.penugasan.xml` di scratchpad (lihat SPEC tahap 1). WEB: vitest + `tsc --noEmit`.

## Task 1: Data ketersediaan + DatabaseAvailability (API)
- [ ] Test `Service/DatabaseAvailabilityTest`: aktif s.d. hari ini (WIB) termasuk, lewat tanggal → tersedia, `ended_at` → tersedia, label `Cuti s.d. 28 Nov` / bulan Indonesia. `Penugasan/AvailabilityPickTest`: tiket baru dan sweep melewati orang tidak tersedia.
- [ ] Migration, model `UserUnavailability`, checker, binding. Commit.

## Task 2: API tandai / akhiri / daftar (API)
- [ ] Test `Penugasan/AvailabilityEndpointTest`: GET (Team Lead: divisinya; superadmin: semua; engineer: kosong; customer 403), POST (validasi, satu periode aktif, Team Lead divisi lain 403, bukan anggota 403), DELETE.
- [ ] Controller + route + `is_team_lead` di `/auth/me` (test di `AuthTest`). Commit.

## Task 3: Pengalihan tiket aktif (API)
- [ ] Test `Penugasan/ReassignTest`: tiket aktif anggota; rencana auto (urut prioritas, beban dihitung ulang, seri); mode one; dry_run tanpa tulis; eksekusi → `pic_changed` + email; tiket asing → 422 tanpa perubahan; tak ada tujuan → 422; otorisasi.
- [ ] `ReassignPlanner`, `PicChangeNotifier` (dipakai juga `PortalTicketPicController`), controller + route. Commit.

## Task 4: Tiket Saya (API)
- [ ] Test `Penugasan/MyTicketsTest`: hanya tiket aktif milik user, urutan prioritas lalu waiting_since, last_public_from tanpa catatan internal, customer 403.
- [ ] Controller + route. Commit.

## Task 5: Web
- [ ] Test helper `lib/availability.test.ts`, `lib/my-tickets.test.ts`; halaman `availability` (render, tandai, perkiraan pengalihan) dan `my-tickets` (urutan tampil, tautan); menu PortalShell sesuai peran.
- [ ] Implementasi, vitest + tsc. Commit.

## Task 6: Penutup
- [ ] Suite penuh API + WEB, self-review diff vs SPEC, ledger.
