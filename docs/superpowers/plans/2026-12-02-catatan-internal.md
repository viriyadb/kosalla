# Catatan Internal Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Staf bisa menulis dan membaca catatan internal di tab terpisah pada halaman detail tiket.

**Architecture:** Backend sudah lengkap; Task 1 mengunci perilakunya dengan test. FE: helper murni `src/lib/comment-tabs.ts`, komponen `ConversationTabs`, lalu halaman tiket mengirim `is_internal` sesuai tab.

**Spec:** `docs/superpowers/specs/2026-12-02-catatan-internal-design.md`

## Global Constraints

- Branch lokal `feat/catatan-internal`, jangan push, tanpa atribusi Claude.
- Teks persis: `Percakapan dengan customer`, `Catatan internal (N)`, `Hanya terlihat oleh staf Viriya. Customer tidak melihat dan tidak menerima email catatan ini.`
- `is_internal` dikirim `"1"` (tab internal, staf) atau tidak dikirim sama sekali (balasan biasa).

## Review Focus

1. Customer tidak boleh melihat tab atau catatan internal walau data salah kirim → helper mengembalikan hanya balasan publik untuk non-staf (Task 2).
2. Setelah kirim di tab internal, tab tetap internal dan catatan baru muncul di sana (Task 3, manual + tsc).
3. Custstaff memalsukan `is_internal=1` tetap tersimpan publik (Task 1).

---

### Task 1: Test perilaku backend catatan internal

**Files:** Test: `kosalla-api/tests/Feature/Ticket/TicketCommentControllerTest.php`

- [ ] Tambah test: `test_staff_can_post_internal_note` (multipart `is_internal=1` → `is_internal` true di DB), `test_custstaff_cannot_mark_comment_internal` (→ false), `test_index_hides_internal_notes_from_custstaff` (custstaff hanya melihat publik; staf melihat keduanya), `test_internal_note_email_goes_only_to_staff` (`Notification::fake`, custstaff pelapor tidak menerima `TicketChatNotification`).
- [ ] Jalankan; ini test karakterisasi (perilaku sudah ada), jadi lolos langsung — catat di ledger.
- [ ] Commit — `test(api): kunci perilaku catatan internal`

### Task 2: Helper pemilah balasan

**Files:** Create `apps/client/src/lib/comment-tabs.ts`, test `apps/client/src/lib/comment-tabs.test.ts`

**Interfaces:** `type CommentTab = "public" | "internal"`; `visibleComments<T extends { is_internal: boolean }>(comments: T[], tab: CommentTab, viewerIsStaff: boolean): T[]` (non-staf → hanya publik, staf → sesuai tab); `countInternal(comments: { is_internal: boolean }[]): number`.

- [ ] Test gagal → implementasi → vitest + tsc → commit `feat(web): helper tab catatan internal`

### Task 3: Tab di halaman detail tiket

**Files:** Create `apps/client/src/components/portal/ConversationTabs.tsx` + test; Modify `apps/client/src/app/portal/tickets/[id]/page.tsx`

**Interfaces:** `ConversationTabs({ tab, onChange, internalCount }: { tab: CommentTab; onChange: (t: CommentTab) => void; internalCount: number })` — dua tombol `role="tab"`, `aria-selected`.

- [ ] Test komponen gagal (label, `aria-selected`, klik memanggil `onChange("internal")`) → implementasi.
- [ ] Page: state `tab` (`"public"`), tab hanya untuk staf, daftar memakai `visibleComments`, composer kuning + keterangan saat tab internal, `fd.append("is_internal", "1")` saat staf di tab internal.
- [ ] Vitest penuh + tsc + eslint file baru → commit `feat(web): tab catatan internal di detail tiket`
