# G4 Tahap 2 — Dokumen sumber AI (fitur 27) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans (user minta INLINE, tanpa subagent) to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Superadmin dan Team Lead bisa mengunggah dokumen (PDF/DOCX/PPTX/XLSX/PNG/JPG) per produk/organisasi. Dokumen diproses di antrean: docling → potongan → embedding → pgvector. Tersedia satu layanan pencarian konteks yang dipakai tahap 3–4, dan layanan ini **tidak pernah** mengembalikan dokumen "Hanya untuk staf" untuk jawaban customer.

**Architecture:**
- Satu baris `ai_documents` per dokumen. Setiap unggahan (awal atau ganti versi) menaikkan `version`. Potongan disimpan per versi di `ai_document_chunks`.
- Pencarian hanya memakai potongan versi `active_version`. Versi lama tetap dipakai sampai versi baru Siap, lalu potongan dan filenya dihapus.
- Hak akses ada di satu kelas, `AiDocumentAccess`.
- Pemrosesan dilakukan job `ProcessAiDocument` di antrean `ai`.
- Pencarian dilakukan `AiDocumentSearch`, dengan cosine distance pgvector.

**Tech Stack:** Laravel 12 / PHP 8.4 (prod 8.2: tanpa fitur 8.3+), PostgreSQL 17 + pgvector (Docker lokal), Next.js 16 / React 19, Vitest.

**Spec:** `docs/superpowers/specs/2026-12-15-gelombang-4-ai-design.md` (§2, §3.2, §3.2a, §3.3, §3.5, §4.6, §5, §6)

**Peta tahap G4:** 1 Fondasi ✅ · **2 Dokumen (27) ← dokumen ini** · 3 Asisten (23) · 4 Draf + Ringkasan (24/26) · 5 Topik (25)

## Global Constraints

- Semua yang ada di Global Constraints PLAN tahap 1 tetap berlaku: bahasa Indonesia, tanpa atribusi Claude, **jangan push**, `tg4.sh`, server AI selalu palsu di test.
- **DB lokal pindah ke Postgres + pgvector:**
  - container baru `kosalla-pgvector`, image `pgvector/pgvector:pg17`, port **54330**, password `kosalla_test`;
  - container lama `kosalla-test-pg` (:54329) **tidak diubah atau dihapus**, karena dipakai worktree lain.
- **Batas file (§4.6):**
  - `pdf, docx, pptx, xlsx, png, jpg, jpeg`;
  - maks **50 MB** (`max:51200` KB);
  - maks **500 halaman**, kalau lebih → Gagal dengan pesan "pecah dokumen".
- **Potongan:**
  - ±**800** karakter dengan tumpang tindih **150**;
  - satu potongan tidak melewati batas halaman;
  - teks disensor `Redactor::redact()` **sebelum** di-embed dan disimpan (§3.3).
- **Label audiens:**
  - `staff` = "Hanya untuk staf" (bawaan);
  - `customer` = "Boleh dipakai untuk jawaban customer".
- **Status UI:** `processing` → "Diproses", `ready` → "Siap (N hlm)", `failed` → "Gagal dibaca" + tombol **Ulangi**.
- **Pesan gagal (disimpan di `ai_documents.error`):**
  - lebih dari 500 halaman: `"Dokumen lebih dari 500 halaman. Pecah dokumen menjadi beberapa file lalu unggah lagi."`;
  - pembaca/embedding gagal: `"Dokumen tidak bisa dibaca. Coba Ulangi atau unggah ulang."`;
  - tanpa teks: `"Tidak ada teks yang bisa dibaca dari dokumen ini."`.
- **Disk:**
  - file di disk `local` (privat, `storage/app/private`), path `ai-documents/{id}/v{version}/{nama-asli-aman}`;
  - **tidak ada** endpoint unduh di tahap ini.
- **Pencarian:**
  - K = `config('ai.top_k')` (default **5**);
  - ambang kemiripan `config('ai.min_similarity')` (default **0.35**), dengan kemiripan = `1 - (embedding <=> query)`.
- **Team Lead:** lihat Ruling R1.

## Ruling yang perlu dikonfirmasi user

- **R1 (Team Lead):**
  - SPEC §3.2a bilang Team Lead = `role = 'engineer-manager'`, tapi kode fase 2 (`TeamLeadScope`, menu "Ketersediaan PIC") memakai `role = 'team-lead'`.
  - Keputusan: **keduanya** (`team-lead` dan `engineer-manager`, aktif, di tim aktif) dihitung pengelola dokumen.
  - Biaya kalau salah: satu konstanta `AiDocumentAccess::MANAGER_ROLES` diubah.
- **R2 (embedding di luar semaphore):**
  - Job dokumen tidak memakai `AiSlots`, karena antrean `ai` sudah berjalan satu per satu (§2). Kalau ikut semaphore, dokumen besar akan menahan Asisten.
  - Biaya kalau salah: bungkus panggilan embed dengan `AiSlots::run`.

## Review Focus

1. **Dokumen `staff` tidak boleh muncul untuk audiens `customer`**, walaupun teksnya sama persis dengan pertanyaan. Test di Task 5.
2. **Organisasi A tidak mendapat dokumen khusus organisasi B** untuk produk yang sama. Test di Task 5.
3. **Ganti versi yang gagal tidak merusak versi lama:** pencarian tetap memakai versi lama, dan status menampilkan Gagal dengan versi lama tetap Siap. Test di Task 4.
4. **Dokumen dihapus → langsung hilang dari pencarian** walaupun job versi baru masih di antrean. Job untuk dokumen terhapus berhenti tanpa menulis potongan. Test di Task 4 + 5.
5. **Engineer (bukan lead) mencoba unggah/hapus lewat API → 403**, dan Team Lead tim X ke produk tim Y → 403. Test di Task 6.

---

### Task 1: Postgres + pgvector lokal, tabel dan model

**Files:**
- Create: `kosalla-api/database/migrations/2026_12_16_000001_create_ai_documents_table.php`
- Create: `kosalla-api/database/migrations/2026_12_16_000002_create_ai_document_chunks_table.php`
- Create: `kosalla-api/database/migrations/2026_12_16_000003_create_ai_document_events_table.php`
- Create: `kosalla-api/app/Models/AiDocument.php`, `AiDocumentChunk.php`, `AiDocumentEvent.php`
- Modify: `kosalla-api/config/ai.php` (`top_k`, `min_similarity`, `docling_timeout`), `kosalla-api/.env.example`
- Modify (scratchpad, bukan repo): `tg4.sh` port 54330; worktree `kosalla-api/.env` `DB_PORT=54330`
- Test: `kosalla-api/tests/Feature/Ai/AiDocumentSchemaTest.php`

**Interfaces:**
- Produces (dipakai Task 2–6):
  - Tabel `ai_documents`: `id`, `master_product_id` (FK master_products), `organization_id` (nullable FK organizations), `audience` string(10) default `'staff'`, `original_name`, `mime`, `size` (bigint), `path`, `version` int default 1, `active_version` int default 0, `status` string(12) default `'processing'`, `pages` int nullable, `error` string nullable, `uploaded_by` (nullable FK users, null on delete), `timestamps`, `softDeletes`. Indeks `(master_product_id, organization_id)`.
  - Tabel `ai_document_chunks`: `id`, `ai_document_id` (FK cascade), `version` int, `page` int, `chunk_index` int, `content` text, `embedding vector(config('ai.embed_dim'))` NOT NULL. Indeks `(ai_document_id, version)` + HNSW `vector_cosine_ops`.
  - Tabel `ai_document_events`: `id`, `ai_document_id` (FK cascade), `user_id` (nullable FK users, null on delete), `action` string(20), `version` int nullable, `created_at`.
  - `AiDocument`:
    - konstanta `AUDIENCES = ['staff','customer']`, `STATUSES = ['processing','ready','failed']`, `MAX_PAGES = 500`;
    - relasi `product()`, `organization()`, `uploader()`, `chunks()`, `events()`;
    - casts integer/boolean;
    - `SoftDeletes`.
  - `AiDocumentEvent`:
    - konstanta `ACTIONS = ['upload','new_version','delete','retry','ready','failed']`;
    - `UPDATED_AT = null`;
    - `AiDocumentEvent::log(AiDocument $doc, string $action, ?int $userId, ?int $version = null): void`.
  - `config('ai.top_k')` = `(int) env('AI_TOP_K', 5)`, `config('ai.min_similarity')` = `(float) env('AI_MIN_SIMILARITY', 0.35)`, `config('ai.docling_timeout')` = `(int) env('AI_DOCLING_TIMEOUT_SECONDS', 900)` (dipakai `HttpDocumentReader` menggantikan `max(120, timeout)`).

- [ ] **Step 1: Siapkan container pgvector + salin DB dev** (perintah lokal, tidak menyentuh container lama)

```bash
docker run -d --name kosalla-pgvector -e POSTGRES_PASSWORD=kosalla_test -p 54330:5432 pgvector/pgvector:pg17
export PGPASSWORD=kosalla_test PATH="/c/Program Files/PostgreSQL/17/bin:$PATH"
createdb -h 127.0.0.1 -p 54330 -U postgres kosalla_test_g4
createdb -h 127.0.0.1 -p 54330 -U postgres kosalla_gabungan_dev
pg_dump -h 127.0.0.1 -p 54329 -U postgres kosalla_gabungan_dev | psql -q -h 127.0.0.1 -p 54330 -U postgres kosalla_gabungan_dev
```

Lalu ubah `DB_PORT=54329` → `54330` di `$SP/tg4.sh` dan di worktree `kosalla-api/.env`.

Expected: `psql -p 54330 -c "select count(*) from tickets" kosalla_gabungan_dev` = jumlah yang sama dengan :54329; `bash $SP/tg4.sh migrate` sukses.

- [ ] **Step 2: Tulis test gagal `AiDocumentSchemaTest`**
  - `test_chunk_embedding_is_vector_with_configured_dim`: `select format_type(atttypid, atttypmod) from pg_attribute where attrelid='ai_document_chunks'::regclass and attname='embedding'` = `'vector(1024)'`.
  - `test_document_defaults`: `AiDocument::create([...minimal])` → `audience === 'staff'`, `status === 'processing'`, `version === 1`, `active_version === 0`.
  - `test_event_log_records_user_action_version`: `AiDocumentEvent::log($doc, 'upload', $user->id, 1)` → satu baris dengan nilai itu.
  - `test_deleting_document_soft_deletes_and_keeps_events`.

- [ ] **Step 3: Jalankan** `bash $SP/tg4.sh test --filter AiDocumentSchemaTest`. Expected: FAIL (tabel tidak ada).

- [ ] **Step 4: Implementasi migrasi + model + config**
  - Migrasi chunks: `DB::statement('CREATE EXTENSION IF NOT EXISTS vector')`, lalu `Schema::create` untuk kolom biasa, lalu `ALTER TABLE ai_document_chunks ADD COLUMN embedding vector(N) NOT NULL` dan `CREATE INDEX ai_document_chunks_embedding_hnsw ON ai_document_chunks USING hnsw (embedding vector_cosine_ops)`.
  - `down()` tidak menghapus ekstensi.
  - Setelah migrasi, jalankan `bash $SP/tg4.sh migrate`, lalu `php artisan migrate` untuk DB dev.

- [ ] **Step 5: Jalankan test.** Expected: PASS 4/4. Jalankan juga seluruh suite API: Expected 814 + 4 hijau (memastikan port baru jalan).

- [ ] **Step 6: Commit** `feat(ai): tabel dokumen sumber AI + pgvector (G4 tahap 2 task 1)`

---

### Task 2: Hak akses dokumen (`AiDocumentAccess`)

**Files:**
- Create: `kosalla-api/app/Services/Ai/AiDocumentAccess.php`
- Test: `kosalla-api/tests/Feature/Ai/AiDocumentAccessTest.php`

**Interfaces:**
- Consumes: `AiDocument` (Task 1), tabel `team_group_user`, `team_groups`, `master_products.team_group_id`, `organization_team_groups`.
- Produces:
  - `MANAGER_ROLES = ['team-lead','engineer-manager']` (R1)
  - `teamIds(User $u): array<int>`: tim aktif tempat user anggota aktif (peran apa pun).
  - `managedTeamIds(User $u): array<int>`: tim aktif tempat peran user ∈ `MANAGER_ROLES` dan aktif.
  - `isManager(User $u): bool`: superadmin, atau `managedTeamIds` tidak kosong.
  - `visibleQuery(User $u): Builder<AiDocument>`:
    - superadmin → semua;
    - viriyastaff → dokumen dengan `product.team_group_id ∈ teamIds`, **atau** `organization_id ∈` organisasi milik `teamIds`;
    - lainnya → kosong (`whereRaw('1=0')`).
  - `canManage(User $u, int $productId, ?int $organizationId): bool`:
    - superadmin → true;
    - lainnya → `product.team_group_id ∈ managedTeamIds`, **dan** (`$organizationId === null` atau organisasi itu milik salah satu `managedTeamIds`).
  - `manageOptions(User $u): array{products: list<array{id:int,name:string}>, organizations: list<array{id:int,name:string}>}` untuk form unggah.

- [ ] **Step 1: Tulis test gagal**
  - `test_superadmin_sees_and_manages_everything`
  - `test_team_lead_manages_own_team_product_but_not_other_team`: lead tim X → `canManage(produkX, null)` true, `canManage(produkY, null)` false.
  - `test_engineer_manager_role_also_counts_as_manager`
  - `test_lead_cannot_attach_organization_outside_team`: `canManage(produkX, orgBukanMilikX)` false; `canManage(produkX, orgMilikX)` true.
  - `test_engineer_sees_team_documents_but_cannot_manage`: anggota `engineer-staff` → dokumen produk timnya ada di `visibleQuery`, dokumen tim lain tidak; `isManager` false.
  - `test_inactive_membership_or_inactive_team_grants_nothing`
  - `test_customer_sees_nothing`
  - `test_manage_options_lists_only_managed_products_and_orgs`

- [ ] **Step 2: Jalankan** `--filter AiDocumentAccessTest`. Expected: FAIL (kelas tidak ada).
- [ ] **Step 3: Implementasi.** Query mengikuti pola `TeamLeadScope::ledTeamIds` (join `team_groups.is_active`).
- [ ] **Step 4: Jalankan.** Expected: PASS 8/8.
- [ ] **Step 5: Commit** `feat(ai): hak akses dokumen AI per tim (G4 tahap 2 task 2)`

---

### Task 3: Pemotong teks (`TextChunker`)

**Files:**
- Create: `kosalla-api/app/Services/Ai/TextChunker.php`
- Test: `kosalla-api/tests/Unit/Ai/TextChunkerTest.php`

**Interfaces:**
- Produces: `TextChunker::chunk(array $pages, int $size = 800, int $overlap = 150): array`
  - masukan: `list<array{page:int,text:string}>`;
  - keluaran: `list<array{page:int,index:int,content:string}>`, dengan `index` berurutan global mulai 0.

Aturan (algoritma ini tidak ditentukan oleh signature):
- Per halaman:
  - rapikan spasi berlebih (`preg_replace('/[ \t]+/u',' ')`, maksimal 2 newline beruntun);
  - kalau panjang ≤ `$size` → satu potongan.
- Selain itu, geser jendela `$size` karakter (`mb_*`, UTF-8):
  - akhir jendela dimundurkan ke spasi/newline terakhir bila ada dalam 100 karakter terakhir;
  - langkah berikutnya mulai di `akhir - $overlap`, juga dimajukan ke awal kata.
- Potongan kosong setelah `trim` dibuang.
- `Redactor::redact()` dipanggil di sini, per halaman, sebelum dipotong.

- [ ] **Step 1: Tulis test gagal**
  - `test_short_page_is_one_chunk_with_page_number`
  - `test_long_page_splits_with_overlap`: teks 2000 karakter (kata-kata) → ≥3 potongan; setiap `mb_strlen ≤ 800`; 150 karakter terakhir potongan n (±1 kata) muncul di awal potongan n+1.
  - `test_chunks_never_cross_pages`: 2 halaman pendek → 2 potongan, `page` 1 dan 2.
  - `test_does_not_cut_inside_a_word`
  - `test_multibyte_text_is_not_broken`: teks berisi `é`/emoji → setiap potongan valid UTF-8 (`mb_check_encoding`).
  - `test_secrets_are_redacted_before_chunking`: `"password=Rahasia#1"` → potongan memuat `[DISAMARKAN]`, tidak memuat `Rahasia#1`.
  - `test_blank_pages_are_skipped`

- [ ] **Step 2: Jalankan** `--filter TextChunkerTest`. Expected: FAIL.
- [ ] **Step 3: Implementasi.**
- [ ] **Step 4: Jalankan.** Expected: PASS 7/7.
- [ ] **Step 5: Commit** `feat(ai): pemotong teks dokumen 800/150 + sensor (G4 tahap 2 task 3)`

---

### Task 4: Simpan, proses, ganti versi, ulangi, hapus

**Files:**
- Create: `kosalla-api/app/Services/Ai/AiDocumentStore.php`
- Create: `kosalla-api/app/Jobs/ProcessAiDocument.php`
- Modify: `kosalla-api/app/Services/Ai/Fake/FakeEmbedClient.php` (tambah `public bool $fail = false;` → lempar `AiUnavailable`)
- Modify: `kosalla-api/app/Services/Ai/Http/HttpDocumentReader.php` (timeout = `config('ai.docling_timeout')`)
- Test: `kosalla-api/tests/Feature/Ai/AiDocumentProcessingTest.php`

**Interfaces:**
- Consumes:
  - `DocumentReader::read`, `EmbedClient::embed`, `TextChunker::chunk`;
  - `AiUsage::record(?int $org, 'document')`;
  - `AiDocumentEvent::log`.
- Produces:
  - `AiDocumentStore::create(UploadedFile $f, int $productId, ?int $orgId, string $audience, User $by): AiDocument`: simpan file versi 1, event `upload`, dispatch job.
  - `AiDocumentStore::replace(AiDocument $d, UploadedFile $f, User $by): AiDocument`: `version+1`, path/nama/mime/size baru, `status='processing'`, `error=null`, event `new_version`, dispatch job. `active_version` **tidak** diubah.
  - `AiDocumentStore::retry(AiDocument $d, User $by): AiDocument`: hanya bila `status==='failed'`, selain itu `ValidationException` "Dokumen tidak dalam status gagal.". Set `processing`, event `retry`, dispatch.
  - `AiDocumentStore::delete(AiDocument $d, User $by): void`: event `delete`, hapus semua potongan, soft delete, hapus folder `ai-documents/{id}` dari disk.
  - `ProcessAiDocument(int $documentId, int $version)`:
    - `$tries = 1`, `onQueue('ai')`;
    - `handle(DocumentReader, EmbedClient)`.

Alur `handle`:
1. Ambil dokumen `withTrashed`. Berhenti diam-diam bila dokumen terhapus atau `$version !== $doc->version` (sudah diganti lagi).
2. `read(Storage::disk('local')->path($doc->path), $doc->original_name)`.
3. Kalau halaman terakhir > `MAX_PAGES` → gagal dengan pesan 500 halaman. Kalau tidak ada potongan → gagal dengan pesan tanpa teks.
4. Embed per 32 potongan.
5. Dalam satu transaksi:
   - cek ulang dokumen belum terhapus dan versinya sama;
   - insert potongan dengan `version` (embedding sebagai literal `'[a,b,...]'`);
   - hapus potongan versi lain;
   - set `active_version = version`, `status='ready'`, `pages = halaman terakhir`, `error=null`.
6. Hapus folder `ai-documents/{id}/v*` selain versi ini. Event `ready` (user null). `AiUsage::record($doc->organization_id, 'document')`.
7. Kalau `AiUnavailable` / `Throwable` → `status='failed'`, `error` = pesan baca, event `failed`. Potongan versi aktif **tidak disentuh**. Job **tidak** dilempar ulang.

- [ ] **Step 1: Tulis test gagal** (pakai `Storage::fake('local')`, `UploadedFile::fake()->create('a.pdf', 100, 'application/pdf')`, `FakeDocumentReader`/`FakeEmbedClient` dari container; `QUEUE_CONNECTION=sync` di phpunit)
  - `test_create_stores_private_file_and_processes_to_ready`: status `ready`, `pages`=2, `active_version`=1, file ada di `ai-documents/{id}/v1/`, potongan > 0, event `upload` + `ready`, `ai_usage_daily` feature `document` +1.
  - `test_more_than_500_pages_fails_with_split_message`: halaman terakhir 501 → `failed` + pesan persis 500 halaman, 0 potongan.
  - `test_reader_failure_marks_failed_and_retry_succeeds`: `$fail=true` → `failed`; lalu `fail=false` + `retry` → `ready`; event `retry` tercatat.
  - `test_retry_rejected_when_not_failed`
  - `test_replace_keeps_old_chunks_until_new_ready`: versi 1 siap → `replace` dengan embed gagal → `status=failed`, `active_version=1`, potongan versi 1 masih ada. Lalu `retry` sukses → `active_version=2`, potongan versi 1 hilang, folder `v1` hilang.
  - `test_stale_job_for_old_version_does_nothing`: jalankan `ProcessAiDocument($id, 1)` saat `version=2` → tidak ada potongan versi 1 baru.
  - `test_delete_removes_chunks_files_and_stops_pending_job`: `delete` lalu jalankan job → 0 potongan, folder hilang, `trashed()` true, event `delete`.
  - `test_empty_text_fails_with_no_text_message`

- [ ] **Step 2: Jalankan** `--filter AiDocumentProcessingTest`. Expected: FAIL.
- [ ] **Step 3: Implementasi.**
  - Nama file aman: `Str::slug(nama tanpa ekstensi) . '.' . ekstensi kecil`.
  - Dispatch: `ProcessAiDocument::dispatch($id, $version)->afterCommit()`.
- [ ] **Step 4: Jalankan.** Expected: PASS 8/8. Lalu `--filter Ai` untuk seluruh suite AI: hijau.
- [ ] **Step 5: Commit** `feat(ai): proses dokumen di antrean + ganti versi/ulangi/hapus (G4 tahap 2 task 4)`

---

### Task 5: Pencarian konteks (`AiDocumentSearch`)

**Files:**
- Create: `kosalla-api/app/Services/Ai/AiDocumentSearch.php`
- Test: `kosalla-api/tests/Feature/Ai/AiDocumentSearchTest.php`

**Interfaces:**
- Consumes: `EmbedClient::embed`, tabel Task 1.
- Produces (dipakai tahap 3 Asisten dan tahap 4 Draf):
  - `AiDocumentSearch::search(string $query, ?int $organizationId, array $productIds, string $audience, ?int $k = null): array`
    - `$audience`: `'customer'` → hanya `ai_documents.audience='customer'`; `'staff'` → semua audiens. Nilai lain → `InvalidArgumentException`.
    - Hasil: `list<array{document_id:int, name:string, page:int, content:string, similarity:float}>`, diurutkan kemiripan menurun, maksimal `$k ?? config('ai.top_k')`, hanya yang `similarity >= config('ai.min_similarity')`.

Filter (SQL):
- `deleted_at IS NULL`, `chunks.version = documents.active_version`, `active_version > 0`;
- dan salah satu:
  - (`organization_id = :org` dan (`$productIds` kosong atau `master_product_id IN productIds`));
  - (`organization_id IS NULL` dan `master_product_id IN productIds`).
- `$organizationId` null → hanya cabang kedua.
- `$productIds` kosong dan `$organizationId` null → `[]` tanpa memanggil embed.
- Query di-redact sebelum di-embed.

- [ ] **Step 1: Tulis test gagal** (buat dokumen + potongan lewat `AiDocumentStore` dengan `FakeDocumentReader::$pages` berbeda per dokumen; `config(['ai.min_similarity' => -1])` kecuali test ambang)
  - `test_customer_audience_never_gets_staff_documents`: dokumen `staff` dengan teks **sama persis** dengan query → hasil `customer` kosong; hasil `staff` berisi dokumen itu.
  - `test_org_specific_document_not_visible_to_other_org`: dokumen produk P untuk org A → search org B produk P tidak memuatnya; org A memuatnya.
  - `test_product_document_visible_to_any_org_using_product`
  - `test_ticket_without_product_uses_only_org_documents`: `$productIds=[]`, org A → hanya dokumen khusus org A.
  - `test_only_active_version_chunks_are_used`: dokumen sedang ganti versi (versi 2 gagal) → hasil dari versi 1 saja.
  - `test_deleted_document_is_excluded`
  - `test_threshold_and_top_k`: `min_similarity=0.99`, query = teks potongan persis → 1 hasil dengan similarity ≈ 1.0; `k=2` dengan 4 potongan cocok → 2 hasil.
  - `test_result_carries_file_name_and_page`
  - `test_no_scope_returns_empty_without_embedding`: `FakeEmbedClient::$fail=true` tetap mengembalikan `[]`.

- [ ] **Step 2: Jalankan** `--filter AiDocumentSearchTest`. Expected: FAIL.
- [ ] **Step 3: Implementasi** dengan `DB::select` + binding, kemiripan `1 - (c.embedding <=> ?::vector)`, `ORDER BY c.embedding <=> ?::vector LIMIT ?`.
- [ ] **Step 4: Jalankan.** Expected: PASS 9/9.
- [ ] **Step 5: Commit** `feat(ai): pencarian konteks dokumen dengan filter audiens/organisasi (G4 tahap 2 task 5)`

---

### Task 6: API dokumen AI

**Files:**
- Create: `kosalla-api/app/Http/Controllers/Api/AiDocumentController.php`
- Create: `kosalla-api/app/Http/Requests/Ai/StoreAiDocumentRequest.php`, `ReplaceAiDocumentRequest.php`
- Modify: `kosalla-api/routes/api.php`: grup baru di dalam `auth:sanctum`, `middleware(['master_role:viriyastaff,superadmin'])->prefix('ai-documents')`
- Modify: `kosalla-api/app/Http/Controllers/Api/AuthController.php` (`me`): tambah `can_manage_ai_documents` = `AiDocumentAccess::isManager`
- Test: `kosalla-api/tests/Feature/Ai/AiDocumentApiTest.php`

**Interfaces:**
- Consumes: `AiDocumentAccess` (Task 2), `AiDocumentStore` (Task 4).
- Produces (dipakai Task 7):

| Method | Path | Isi |
|---|---|---|
| GET | `/api/ai-documents` | `{data: AiDocRow[], can_manage: bool}`, urut `updated_at` desc, dari `visibleQuery` |
| GET | `/api/ai-documents/options` | `manageOptions` (403 bila bukan pengelola) |
| GET | `/api/ai-documents/{id}` | `AiDocRow` + `events: {action, version, by, at}[]` (10 terakhir); 404 bila tak terlihat |
| POST | `/api/ai-documents` | multipart `file`, `master_product_id`, `organization_id?`, `audience?` → 201 `AiDocRow` |
| POST | `/api/ai-documents/{id}/versions` | multipart `file` → `AiDocRow` |
| POST | `/api/ai-documents/{id}/retry` | → `AiDocRow`; 422 bila bukan `failed` |
| DELETE | `/api/ai-documents/{id}` | → 204 |

`AiDocRow` = `{id, name, product: {id,name}, organization: {id,name}|null, audience, version, active_version, status, pages, error, size, uploaded_by: string|null, updated_at, can_manage}`.

- Validasi:
  - `file`: `required|file|mimes:pdf,docx,pptx,xlsx,png,jpg,jpeg|max:51200`;
  - `master_product_id`: `required|exists:master_products,id`;
  - `organization_id`: `nullable|exists:organizations,id`;
  - `audience`: `nullable|in:staff,customer` (default `staff`).
- Pesan bahasa Indonesia: `"Format file harus PDF, DOCX, PPTX, XLSX, PNG, atau JPG."` dan `"Ukuran file maksimal 50 MB."`.
- Bukan pengelola untuk produk/org itu → 403 `"Anda tidak berhak mengelola dokumen untuk produk/organisasi ini."`.
- Dokumen di luar `visibleQuery` → 404.
- Unggah, ganti versi, dan hapus **tidak** bergantung pada tombol AI (dokumen boleh disiapkan sebelum AI dinyalakan).

- [ ] **Step 1: Tulis test gagal**
  - `test_customer_gets_403_everywhere`
  - `test_engineer_lists_team_documents_but_cannot_upload_or_delete`: GET ok dan `can_manage=false`; POST/DELETE → 403. (Review Focus 5)
  - `test_lead_uploads_for_own_product_and_gets_processing_row`: 201, `audience='staff'`, setelah job sync `status='ready'`.
  - `test_lead_cannot_upload_for_other_team_product`: 403. (Review Focus 5)
  - `test_validation_rejects_wrong_type_and_oversize`: `.exe` → 422 pesan format; 51201 KB → 422 pesan ukuran.
  - `test_replace_version_increments_and_logs_event`
  - `test_retry_only_when_failed`
  - `test_delete_hides_document_from_list`
  - `test_document_outside_visibility_returns_404`
  - `test_show_includes_events_with_user_names`
  - `test_me_includes_can_manage_ai_documents`

- [ ] **Step 2: Jalankan** `--filter AiDocumentApiTest`. Expected: FAIL.
- [ ] **Step 3: Implementasi controller, request, dan route.**
- [ ] **Step 4: Jalankan**, lalu seluruh suite API. Expected: PASS 11/11, suite hijau.
- [ ] **Step 5: Commit** `feat(ai): API dokumen sumber AI (G4 tahap 2 task 6)`

---

### Task 7: Halaman "Dokumen AI" (staf + admin)

**Files:**
- Create: `apps/client/src/lib/ai-documents.ts`
- Create: `apps/client/src/components/ai/AiDocumentsPanel.tsx` + `AiDocumentsPanel.test.tsx`
- Create: `apps/client/src/app/portal/ai-documents/page.tsx`, `apps/client/src/app/admin/ai-documents/page.tsx` (keduanya hanya merender panel)
- Modify: `apps/client/src/components/portal/PortalShell.tsx`: item `{ label: "Dokumen AI", href: "/portal/ai-documents", icon: FileStack, staffOnly: true }`
- Modify: `apps/client/src/components/admin/admin-modules.tsx`: Overview `"Dokumen AI"` → `/admin/ai-documents` (ikon `FileStack`) + judul

**Interfaces:**
- Consumes: endpoint Task 6.
- Produces:
  - `listAiDocuments()`, `getAiDocument(id)`, `getAiDocumentOptions()`, `uploadAiDocument(fd: FormData)`, `replaceAiDocument(id, fd)`, `retryAiDocument(id)`, `deleteAiDocument(id)`;
  - tipe `AiDocRow`;
  - `AUDIENCE_LABEL = { staff: "Hanya untuk staf", customer: "Boleh dipakai untuk jawaban customer" }`;
  - `statusLabel(row): string` → `"Diproses"` | `` `Siap (${pages} hlm)` `` | `"Gagal dibaca"`.

Tampilan (ikuti tab 27 di mockup `VEx2VWd6S8cbsG95eSdsXp` dan gaya `AiSettingsPanel`: `PageHead`, `SectionCard`):
- Tabel dengan kolom: Nama file · Produk · Organisasi ("Semua") · Label · Versi · Status · Diubah · Aksi.
- Status dengan error menampilkan `error` di bawahnya.
- Bila `can_manage`:
  - tombol **"Unggah dokumen"** membuka form dengan pilihan produk, organisasi (opsi pertama "Semua"), label (radio, bawaan "Hanya untuk staf"), dan file (`accept=".pdf,.docx,.pptx,.xlsx,.png,.jpg,.jpeg"`);
  - aksi per baris (hanya bila `row.can_manage`): **Ganti versi**, **Ulangi** (bila `failed`), **Hapus** (konfirmasi di dalam halaman, bukan `window.confirm`).
- Engineer tanpa hak kelola: tanpa tombol, dengan teks "Anda hanya dapat melihat dokumen tim Anda."
- Saat ada baris `processing`: muat ulang daftar setiap 5 detik, berhenti bila tidak ada lagi.
- Validasi sisi klien sebelum kirim: ukuran > 50 MB → pesan `"Ukuran file maksimal 50 MB."` tanpa memanggil API.

- [ ] **Step 1: Tulis test gagal `AiDocumentsPanel.test.tsx`** (mock `@/lib/ai-documents` seperti `AiSettingsPanel.test.tsx`)
  - `shows rows with status labels and audience labels`: `"Siap (12 hlm)"`, `"Diproses"`, `"Gagal dibaca"` + error, `"Hanya untuk staf"`.
  - `engineer without manage rights sees no upload or row actions`
  - `upload form defaults to staff-only and sends FormData`: kirim → `uploadAiDocument` dipanggil dengan `audience=staff`, `master_product_id`, file.
  - `rejects files over 50 MB client side`
  - `retry button only on failed rows and calls retryAiDocument`
  - `delete asks for in-page confirmation then calls deleteAiDocument`
  - `polls while a row is processing` (`vi.useFakeTimers`, maju 5 detik → `listAiDocuments` dipanggil 2×)

- [ ] **Step 2: Jalankan** `NODE_OPTIONS=--no-experimental-webstorage pnpm -C apps/client exec vitest run src/components/ai/AiDocumentsPanel.test.tsx`. Expected: FAIL.
- [ ] **Step 3: Implementasi lib, panel, dua halaman, dan menu.**
- [ ] **Step 4: Jalankan test panel, lalu seluruh vitest + `pnpm -C apps/client exec tsc --noEmit`.** Expected: 7/7, suite web hijau (528 + 7), tsc bersih.
- [ ] **Step 5: Commit** `feat(ai): halaman Dokumen AI untuk staf dan admin (G4 tahap 2 task 7)`

---

### Task 8: Uji browser inline

Tanpa kode baru; temuan diperbaiki dengan TDD di task terkait.

- [ ] **Step 1:** Nyalakan API (`:8000`), web (`:3000`), dan `php artisan queue:work --queue=ai,default` dengan `AI_DRIVER=fake`. Nyalakan hanya kalau user setuju, karena memori laptop terbatas.
- [ ] **Step 2: Claude in Chrome:**
  - login admin@uji.test → Admin → Dokumen AI → unggah PDF kecil, label bawaan → status Diproses lalu Siap (N hlm);
  - Ganti versi → versi 2;
  - Hapus → hilang dari daftar.
- [ ] **Step 3:** Login sebagai Team Lead uji → hanya produk timnya di form. Login sebagai engineer biasa → tanpa tombol. Login sebagai customer → menu tidak ada, `/portal/ai-documents` ditolak.
- [ ] **Step 4:** Catat hasil di ledger `.superpowers/sdd/progress.md` + memori.
