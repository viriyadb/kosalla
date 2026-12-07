# Penugasan Tahap 3 (Routing via PM) Implementation Plan

> Eksekusi inline. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Data Proyek (Admin), pilihan proyek di tiket baru, antrean dan distribusi oleh PM.

**Spec:** `docs/superpowers/specs/2026-12-07-penugasan-tahap3-design.md`

## Global Constraints
- Branch lokal `feat/penugasan`, jangan push. Commit identitas git user, tanpa atribusi Claude.
- API test: scratchpad `pt.sh` (DB `kosalla_test_penugasan`). WEB: vitest + tsc.

## Task 1: Data proyek + CRUD Admin (API)
- [ ] Test `Penugasan/AdminProjectTest`: list (filter organisasi), create/update, validasi (PM staf Viriya, divisi aktif & ter-attach ke org, nama unik per org, minimal 1 divisi), non-superadmin 403.
- [ ] Migration `projects`, `project_team_groups`, `tickets.project_id`; model `Project`; `AdminProjectController`; route admin. Commit.

## Task 2: Proyek di tiket baru + antrean PM (API)
- [ ] Test `Penugasan/ProjectTicketTest`: `GET /portal/projects` (customer: org sendiri, aktif saja); tiket proyek ber-PM → `created` + `pm_queued`, tanpa divisi/PIC, email sisi Viriya ke PM; proyek tanpa PM → alur produk; proyek org lain/nonaktif → 422; kolom `project` terisi nama.
- [ ] `PortalProjectController`, StoreTicketRequest `project_id`, `TicketAssignmentService::assignOnCreate`, `NotificationRecipientService::newTicketRecipients`, `TicketEvent::PM_QUEUED`, riwayat. Commit.

## Task 3: Distribusi oleh PM (API)
- [ ] Test `Penugasan/PmDistributionTest`: antrean hanya tiket proyek PM ini; distribusi → `distributed` (actor PM) + PIC otomatis + email PIC; divisi di luar proyek 422; bukan PM 403; sudah terdistribusi 422; PM bisa buka detail; daftar "hari ini"; `is_pm`.
- [ ] `TicketAssignmentService::distributeByPm`, `PortalDistributionController`, `TicketAccessService::canView` (PM), `is_pm`. Commit.

## Task 4: Web
- [ ] Test lebih dulu: `lib/projects.test.ts`, `lib/distribution.test.ts`, `DistributionBoard.test.tsx`, `ProjectSelect` di form tiket, `AdminProjects` (render + simpan), menu PortalShell `is_pm`.
- [ ] Implementasi, vitest + tsc. Commit.

## Task 5: Penutup
- [ ] Suite penuh, self-review diff vs SPEC, ledger.
