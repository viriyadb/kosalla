# G4 Tahap 1 — Fondasi AI + Pengaturan AI (fitur 22) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans (user minta INLINE, tanpa subagent) to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Kosalla punya klien server AI yang bisa diganti palsu, sensor ringan, pembatas 2 permintaan, aturan nyala/mati (global, per fitur, per organisasi) dan halaman Admin "Pengaturan AI". Belum ada fitur AI yang terlihat customer.

**Architecture:**
- Semua panggilan AI lewat tiga kontrak di `App\Services\Ai\Contracts`, dipilih dari `config('ai.driver')`:
  - `http` = vLLM/docling sungguhan;
  - `fake` = jawaban tetap untuk uji browser lokal.
- `AiGate` adalah satu-satunya tempat yang memutuskan apakah sebuah fitur boleh jalan untuk sebuah organisasi.
- Pengaturan disimpan satu baris + kolom `organizations.ai_enabled`, dengan riwayat perubahan seperti `SlaSettingChange`.

**Tech Stack:** Laravel 12 / PHP 8.4 (prod 8.2: jangan pakai fitur khusus 8.3+), PostgreSQL, Next.js 16 / React 19, Vitest.

**Spec:** `docs/superpowers/specs/2026-12-15-gelombang-4-ai-design.md` (§2, §3.1, §3.3, §3.5, §4.1, §5)

**Peta tahap G4** (PLAN per tahap ditulis setelah tahap sebelumnya selesai):
1. **Fondasi + Pengaturan AI (22)** ← dokumen ini
2. Dokumen sumber AI (27): tabel, unggah, antrean docling → potongan → pgvector, pencarian konteks
3. Asisten (23): penyaring, penjawab, percakapan, floating chat, kotak di Buat tiket, halaman Percakapan Asisten, hapus 90 hari
4. Draf balasan (24) + Ringkasan (26)
5. Topik masalah (25) + draf artikel KB

## Global Constraints

- **Bahasa:** semua teks UI dan pesan error dalam bahasa Indonesia.
- **Commit:** pesan commit tanpa atribusi Claude; author = identitas git user. **Jangan push.**
- **Test API:**
  - pakai `bash $SP/tg4.sh test --filter <Nama>`, dengan `$SP` = scratchpad sesi;
  - skrip ini salinan `trev.sh` dengan worktree `gelombang-4-ai`, DB `kosalla_test_g4`, konfigurasi `phpunit.g4.xml` (salinan `phpunit.revisi.xml` dengan `DB_DATABASE=kosalla_test_g4`);
  - migrasi: `bash $SP/tg4.sh migrate`.
- **Test web:** `NODE_OPTIONS=--no-experimental-webstorage pnpm -C apps/client exec vitest run <path>`.
- **Server AI:** di test SELALU palsu (`Http::fake` atau kelas Fake). Tidak ada test yang memanggil jaringan.
- **Variabel `.env` (§2):** `AI_DRIVER` (`http`|`fake`, default `fake`), `AI_BASE_URL`, `AI_API_KEY`, `AI_CHAT_MODEL`, `AI_EMBED_BASE_URL`, `AI_EMBED_MODEL`, `AI_EMBED_DIM` (default 1024), `AI_DOCLING_URL`, `AI_TIMEOUT_SECONDS` (default 60).
- **Batas bersamaan:** 2 slot. Tunggu slot maks 10 detik, lalu `AiBusy`.
- **Pesan ramah:**
  - server gagal: `"Asisten sedang tidak tersedia, coba lagi nanti."`;
  - sibuk: `"AI sedang sibuk, coba lagi sebentar lagi."`.
- **Hak akses:** superadmin = `master_role_id === 1`. Rute Admin di grup `prefix('admin')` + `master_role:superadmin` yang sudah ada.
- **Fitur:** `assistant`, `draft`, `topics`, `summary`. Pemakaian juga mencatat `document`.

## Review Focus

1. **Organisasi baru dibuat lewat Admin → AI harus mati.** Test di Task 4 memanggil `POST /api/admin/organizations` lalu cek `ai_enabled === false`.
2. **Tombol utama mati tapi organisasi & fitur nyala → semua fitur tertolak.** Test `AiGate` di Task 4.
3. **Teks berisi kata sandi di tengah kalimat bahasa Indonesia** (`"passwordnya Admin#2026 ya"`) → tersamarkan; nomor 16 digit yang **bukan** kartu (gagal Luhn, mis. nomor tiket/telepon panjang) → **tidak** disamarkan. Test di Task 2.
4. **Server AI membalas 200 tapi tanpa `choices`/kosong** → dianggap gagal (`AiUnavailable`), bukan string kosong yang ditampilkan. Test di Task 1.
5. **Superadmin menyimpan pengaturan tanpa mengubah apa pun** → tidak menambah baris riwayat. Test di Task 5.

---

### Task 1: Konfigurasi + klien server AI (http & fake)

**Files:**
- Create: `kosalla-api/config/ai.php`
- Create: `kosalla-api/app/Services/Ai/Contracts/ChatClient.php`, `EmbedClient.php`, `DocumentReader.php`
- Create: `kosalla-api/app/Services/Ai/Http/HttpChatClient.php`, `HttpEmbedClient.php`, `HttpDocumentReader.php`
- Create: `kosalla-api/app/Services/Ai/Fake/FakeChatClient.php`, `FakeEmbedClient.php`, `FakeDocumentReader.php`
- Create: `kosalla-api/app/Services/Ai/AiUnavailable.php` (RuntimeException), `AiBusy.php` (RuntimeException)
- Modify: `kosalla-api/app/Providers/AppServiceProvider.php` (binding sesuai `ai.driver`)
- Modify: `kosalla-api/.env.example` (variabel AI dengan nilai kosong + `AI_DRIVER=fake`)
- Test: `kosalla-api/tests/Feature/Ai/AiClientTest.php`

**Interfaces:**
- Produces:
  - `ChatClient::complete(array $messages, array $opts = []): string`. `$messages` = list `['role'=>'system'|'user'|'assistant','content'=>string]`. `$opts`: `max_tokens` (int), `choice` (list<string>, untuk penyaring), `json` (array schema, untuk tahap berikutnya).
    - Badan permintaan meniru ROSA `consultation-service/src/integrations/llm.ts`:
      - `chat_template_kwargs: {enable_thinking:false}` (Qwen3: tanpa ini jawaban pertama 44–63 detik);
      - `temperature` 0 bila `choice`/`json`, selain itu 0.3; `top_p` 0.8; `top_k` 20;
      - `max_tokens` default 16 bila `choice`, 3072 bila `json`, 1536 selain itu;
      - pilihan dikirim sebagai `structured_outputs: {choice: [...]}` (atau `{json: schema}`). **Bukan** `guided_choice`, karena vLLM 0.28 mengabaikannya tanpa error.
    - Non-streaming (`stream:false`) di G4.
  - `ChatClient::ping(): bool`
  - `EmbedClient::embed(array $texts): array` → `list<list<float>>`
  - `DocumentReader::read(string $absolutePath, string $originalName): array` → `list<array{page:int,text:string}>`
  - `FakeChatClient::$replies` (antrean string; kosong → `"Jawaban contoh dari AI palsu."`), `FakeChatClient::$calls` (pesan yang diterima), `FakeChatClient::$fail` (bool → lempar `AiUnavailable`)
  - `FakeEmbedClient` → vektor deterministik panjang `config('ai.embed_dim')` dari hash teks
  - `FakeDocumentReader::$pages`

- [ ] **Step 1: Siapkan lingkungan.**
  - `composer install` di `kosalla-api`, `pnpm install` di root worktree.
  - Buat `$SP/tg4.sh` + `$SP/phpunit.g4.xml` (lihat Global Constraints).
  - `createdb -h 127.0.0.1 -p 54329 -U postgres kosalla_test_g4`, lalu `bash $SP/tg4.sh migrate`.

  Expected: migrasi selesai tanpa error.

- [ ] **Step 2: Tulis test gagal** `AiClientTest`:
  - `test_http_chat_posts_openai_request_and_returns_content`: `Http::fake([ 'ai.test/*' => Http::response(['choices'=>[['message'=>['content'=>'Halo']]]]) ])`, config `ai.base_url='http://ai.test/v1'`, `ai.api_key='k'`, `ai.chat_model='m'`. Lalu:
    - `complete([['role'=>'user','content'=>'hai']])` === `'Halo'`;
    - `Http::assertSent` url `http://ai.test/v1/chat/completions`, header `Authorization: Bearer k`, body `model`=`m`.
  - `test_http_chat_sends_structured_choice_when_choice_given`: body memuat `structured_outputs.choice` = `['lanjut','luar_lingkup']`, `temperature` 0, `max_tokens` 16, `chat_template_kwargs.enable_thinking` false, dan **tidak** memuat `guided_choice`.
  - `test_http_chat_throws_unavailable_on_connection_error_500_and_empty_choices`: tiga kasus (`Http::response([],500)`, `Http::response(['choices'=>[]])`, `ConnectionException` lewat `Http::fake(fn() => throw new ConnectionException())`), masing-masing `expectException(AiUnavailable::class)`.
  - `test_http_embed_returns_vectors_in_input_order`: respons `data` dengan `index` terbalik → hasil diurutkan menurut `index`.
  - `test_http_docling_returns_pages`: respons docling `{"document":{"md_content":"..."}}` dengan penanda halaman. Lihat Step 3, pemetaan halaman: pakai endpoint `POST {docling}/v1/convert/file` dengan `to_formats=["md"]` dan `md_page_break_placeholder` = `"<!-- halaman -->"`; pecah per penanda → `page` mulai 1.
  - `test_container_resolves_fake_when_driver_fake_and_http_when_http`.

- [ ] **Step 3: Jalankan → gagal** (`bash $SP/tg4.sh test --filter AiClientTest`). Expected: FAIL kelas belum ada.

- [ ] **Step 4: Implementasi.**
  - Http client: `Http::withToken()->timeout(config('ai.timeout'))`. Setiap `ConnectionException`/`RequestException`/status ≥400/`choices` kosong → `throw new AiUnavailable(...)`.
  - `ping()` = GET `{base}/models` sukses → true, selain itu false (tidak melempar).
  - Binding di `AppServiceProvider::register()`.

- [ ] **Step 5: Jalankan → lulus.**

- [ ] **Step 6: Commit** `feat(ai): klien server AI http dan palsu`

### Task 2: Sensor ringan

**Files:**
- Create: `kosalla-api/app/Services/Ai/Redactor.php`
- Test: `kosalla-api/tests/Feature/Ai/RedactorTest.php` (unit murni, boleh extend `Tests\TestCase`)

**Interfaces:**
- Produces: `Redactor::redact(string $text): string` (statik). Pengganti selalu `[DISAMARKAN]`.

- [ ] **Step 1: Tulis test gagal**, satu test dengan data provider berisi pasangan masukan → keluaran:
  - `"password: Rahasia123!"` → `"password: [DISAMARKAN]"`
  - `"pwd=abc"` → `"pwd=[DISAMARKAN]"`
  - `"passwordnya Admin#2026 ya"` → `"passwordnya [DISAMARKAN] ya"`
  - `"kata sandi: qwerty"` → `"kata sandi: [DISAMARKAN]"`
  - `"Authorization: Bearer eyJhbGciOi.abc.def"` → `"Authorization: Bearer [DISAMARKAN]"`
  - `"api_key=sk-12345abcdef"` → `"api_key=[DISAMARKAN]"`
  - blok `-----BEGIN PRIVATE KEY-----…-----END PRIVATE KEY-----` → `"[DISAMARKAN]"`
  - `"kartu 4111 1111 1111 1111"` → `"kartu [DISAMARKAN]"` (lulus Luhn)
  - `"tiket 1234567812345678"` → tidak berubah (gagal Luhn)
  - `"email budi@pt.co.id, HP 081234567890, IP 10.0.0.5"` → tidak berubah

- [ ] **Step 2: Jalankan → gagal.**

- [ ] **Step 3: Implementasi** dengan regex berurutan:
  1. blok PEM;
  2. `Bearer <token>`;
  3. kata kunci (`password|passwd|pwd|kata ?sandi|sandi|api[_-]?key|secret|token`, diikuti akhiran opsional `nya`, lalu `[:=]?\s*`) + nilai sampai spasi;
  4. deret 13–19 digit (boleh dipisah spasi/strip) yang lulus Luhn.

- [ ] **Step 4: Jalankan → lulus.**

- [ ] **Step 5: Commit** `feat(ai): sensor ringan sebelum dikirim ke AI`

### Task 3: Pembatas 2 permintaan bersamaan

**Files:**
- Create: `kosalla-api/app/Services/Ai/AiSlots.php`
- Test: `kosalla-api/tests/Feature/Ai/AiSlotsTest.php`

**Interfaces:**
- Produces: `AiSlots::run(callable $fn, int $waitSeconds = 10): mixed`. Memegang salah satu dari 2 lock cache (`ai-slot-0`, `ai-slot-1`, TTL = `ai.timeout + 30` detik), menjalankan `$fn`, lalu selalu melepas lock (finally). Kalau tidak dapat slot sampai `$waitSeconds` habis → `AiBusy`.

- [ ] **Step 1: Tulis test gagal:**
  - `test_runs_callback_and_releases_slot`: dua `run()` berurutan sukses, lock bebas setelahnya.
  - `test_throws_busy_when_both_slots_taken`: `Cache::lock('ai-slot-0',60)->get()` + `Cache::lock('ai-slot-1',60)->get()`, lalu `run(fn()=>1, 0)` → `AiBusy`.
  - `test_releases_slot_when_callback_throws`.

- [ ] **Step 2: Jalankan → gagal. Step 3: Implementasi. Step 4: Jalankan → lulus.**

- [ ] **Step 5: Commit** `feat(ai): batas 2 permintaan AI bersamaan`

### Task 4: Data pengaturan + AiGate + pencatat pemakaian

**Files:**
- Create migrasi:
  - `2026_12_15_000001_create_ai_settings_table` (id, `enabled` bool default false, `assistant_enabled`/`draft_enabled`/`topics_enabled`/`summary_enabled` bool default true, `updated_by` fk users nullable, timestamps);
  - `2026_12_15_000002_add_ai_enabled_to_organizations_table` (bool default false);
  - `2026_12_15_000003_create_ai_setting_changes_table` (id, `changed_by` fk users nullable, `scope` string `global|feature|organization`, `organization_id` fk nullable, `field` string, `from` string, `to` string, timestamps);
  - `2026_12_15_000004_create_ai_usage_daily_table` (id, `date` date, `organization_id` fk nullable, `feature` string, `count` int default 0, `unanswered` int default 0, unique `[date, organization_id, feature]`).
- Create: `kosalla-api/app/Models/AiSetting.php`, `AiSettingChange.php`, `AiUsageDaily.php`
- Create: `kosalla-api/app/Services/Ai/AiGate.php`, `AiUsage.php`
- Modify: `kosalla-api/app/Models/Organization.php` (cast `ai_enabled` boolean; **jangan** tambahkan ke `$fillable` OrganizationController store/update)
- Test: `kosalla-api/tests/Feature/Ai/AiGateTest.php`, `AiUsageTest.php`

**Interfaces:**
- Produces:
  - `AiSetting::current(): AiSetting` (baris pertama atau instance baru dengan default);
  - `AiSetting::FEATURES = ['assistant','draft','topics','summary']`;
  - `AiGate::allows(string $feature, ?int $organizationId): bool`;
  - `AiGate::featureOn(string $feature): bool` (global + fitur, tanpa organisasi);
  - `AiUsage::record(?int $organizationId, string $feature, bool $unanswered = false): void` (upsert hari ini, timezone Asia/Jakarta, increment).

- [ ] **Step 1: Tulis test gagal:**
  - `AiGateTest::test_allows_only_when_global_feature_and_org_are_on`: 4 kombinasi; hanya semua nyala → true. Termasuk Review Focus #2: global mati, fitur + org nyala → false.
  - `test_unknown_feature_is_false`.
  - `test_null_org_is_false_for_org_scoped_check`.
  - `test_new_organization_via_admin_api_has_ai_off`: superadmin `POST /api/admin/organizations ['name'=>'PT Baru']` → `Organization::find(id)->ai_enabled === false`. (Review Focus #1)
  - `AiUsageTest::test_record_increments_per_day_org_feature`: dua kali `record(5,'assistant')` + sekali `record(5,'assistant',true)` → satu baris `count=3`, `unanswered=1`.

- [ ] **Step 2: Jalankan → gagal.**

- [ ] **Step 3: Implementasi** migrasi + model + service. Jalankan `bash $SP/tg4.sh migrate`.

- [ ] **Step 4: Jalankan → lulus**, ditambah `--filter OrganizationControllerTest` tetap hijau.

- [ ] **Step 5: Commit** `feat(ai): pengaturan nyala/mati dan catatan pemakaian`

### Task 5: API Admin Pengaturan AI + kemampuan AI untuk user

**Files:**
- Create: `kosalla-api/app/Http/Controllers/Api/AdminAiSettingsController.php`, `AiCapabilitiesController.php`
- Modify: `kosalla-api/routes/api.php`:
  - di grup admin: `GET ai-settings`, `PUT ai-settings`, `PUT ai-settings/organizations/{organization}`, `GET ai-settings/status`;
  - di grup auth umum: `GET ai/capabilities`.
- Test: `kosalla-api/tests/Feature/Ai/AdminAiSettingsTest.php`, `AiCapabilitiesTest.php`

**Interfaces:**
- Consumes: `AiSetting`, `AiSettingChange`, `AiGate`, `AiUsageDaily`, `ChatClient::ping()`.
- Produces (JSON):
  - `GET /api/admin/ai-settings` → `{ settings:{enabled,assistant_enabled,draft_enabled,topics_enabled,summary_enabled}, organizations:[{id,name,ai_enabled,changed_by:?string,changed_at:?string}], usage:[{organization_id,organization,assistant,draft,summary,topics,document,unanswered}] (7 hari terakhir termasuk hari ini, hanya org yang punya pemakaian), history:[{at,by,text}] (10 terbaru) }`.
  - `PUT /api/admin/ai-settings` body 5 boolean (semua `required|boolean`) → payload sama dengan GET.
  - `PUT /api/admin/ai-settings/organizations/{organization}` body `{ai_enabled:boolean}` → payload sama.
  - `GET /api/admin/ai-settings/status` → `{ok:bool, checked_at:string}`.
  - `GET /api/ai/capabilities` → `{assistant:bool, draft:bool, summary:bool, topics:bool}`:
    - **customer** (`master_role_id` 3): `assistant = AiGate::allows('assistant', user.organization_id)`, yang lain false;
    - **staf/superadmin**: `assistant` false, `draft/summary/topics = AiGate::featureOn(...)` (cek per organisasi dilakukan per tiket di tahap 4).
- Teks riwayat (`text`):
  - global: `"AI di Kosalla: mati → nyala"`;
  - fitur: `"Draf balasan: nyala → mati"` (nama: Asisten, Draf balasan, Topik masalah, Ringkasan);
  - organisasi: `"PT Uji Gelombang: mati → nyala"`.

- [ ] **Step 1: Tulis test gagal:**
  - `test_non_superadmin_gets_403` (viriyastaff & custstaff untuk keempat rute admin).
  - `test_update_settings_records_one_change_per_changed_field`: ubah `enabled` & `draft_enabled` → 2 baris `ai_setting_changes`, `history[0].text` sesuai format.
  - `test_saving_without_changes_adds_no_history` (Review Focus #5).
  - `test_toggle_organization_records_change_and_returns_changed_by`.
  - `test_usage_lists_last_7_days_only`: baris tanggal hari ini & 8 hari lalu → hanya hari ini terhitung.
  - `test_status_uses_ping`: bind `FakeChatClient` yang `ping()` false → `ok:false`.
  - `AiCapabilitiesTest`: customer org nyala + global nyala → `assistant:true`; org mati → false; staf → `assistant:false`, `draft:true` bila global+fitur nyala.

- [ ] **Step 2: Jalankan → gagal. Step 3: Implementasi** (bandingkan nilai lama/baru sebelum mencatat; semua dalam `DB::transaction`). **Step 4: Jalankan → lulus.**

- [ ] **Step 5: Commit** `feat(ai): API pengaturan AI dan kemampuan AI per user`

### Task 6: Halaman Admin "Pengaturan AI"

**Files:**
- Create: `apps/client/src/lib/ai-settings.ts`
- Create: `apps/client/src/components/admin/AiSettingsPanel.tsx` + `AiSettingsPanel.test.tsx`
- Create: `apps/client/src/app/admin/ai/page.tsx`
- Modify: `apps/client/src/components/admin/admin-modules.tsx` (modul `{ title: "Pengaturan AI", description: "Nyala/mati AI global, per fitur, dan per organisasi", href: "/admin/ai", icon: Sparkles }` + item navigasi)

**Interfaces:**
- Consumes: Task 5 JSON.
- Produces: `getAiSettings(): Promise<AiSettingsPayload>`, `saveAiSettings(s: AiSettings): Promise<AiSettingsPayload>`, `setOrgAi(id: number, on: boolean): Promise<AiSettingsPayload>`, `getAiStatus(): Promise<{ok:boolean; checked_at:string}>` (semua via `apiFetch` dari `@/lib/api`).

Tampilan mengikuti tab 22 mockup:
- status server + tombol "Cek ulang";
- saklar "AI di Kosalla" + 4 saklar fitur ("Asisten di portal customer", "Draf balasan", "Topik masalah terbanyak", "Ringkasan tiket");
- tabel organisasi (saklar + "Terakhir diubah"; kalau belum pernah: "Belum pernah diubah");
- tabel pemakaian 7 hari;
- riwayat.

Saklar fitur langsung menyimpan. Gagal → pesan error di atas panel, dan saklar kembali ke nilai sebelumnya.

- [ ] **Step 1: Tulis test gagal** `AiSettingsPanel.test.tsx` (mock `@/lib/ai-settings` seperti `ErrorLogPanel.test.tsx`):
  - menampilkan status "Server AI terhubung" / "Server AI tidak terhubung";
  - klik saklar organisasi memanggil `setOrgAi(5, true)` dan menampilkan "Admin Uji" di kolom terakhir diubah dari payload balasan;
  - klik saklar "Draf balasan" memanggil `saveAiSettings` dengan `draft_enabled:false`;
  - `saveAiSettings` gagal → teks error tampil dan saklar kembali;
  - tabel pemakaian menampilkan angka per kolom.

- [ ] **Step 2: Jalankan → gagal. Step 3: Implementasi. Step 4: Jalankan → lulus**, ditambah `pnpm -C apps/client exec tsc --noEmit` bersih.

- [ ] **Step 5: Commit** `feat(ai): halaman Admin Pengaturan AI`

### Task 7: Verifikasi tahap

- [ ] **Step 1:** Seluruh test API `bash $SP/tg4.sh test` → semua hijau (baseline 766 + test baru).
- [ ] **Step 2:** Seluruh test web `NODE_OPTIONS=--no-experimental-webstorage pnpm -C apps/client exec vitest run` → hijau (baseline 523 + baru).
- [ ] **Step 3:** Uji browser inline (Claude in Chrome):
  - API lokal dengan `AI_DRIVER=fake` + migrasi di DB dev `kosalla_gabungan_dev`;
  - login admin@uji.test → `/admin/ai`;
  - nyalakan AI + PT Uji Gelombang → riwayat bertambah;
  - login customer@uji.test → `GET /api/ai/capabilities` = `assistant:true`.
- [ ] **Step 4:** Ledger `.superpowers/sdd/progress.md` + memori diperbarui. Lalu tulis PLAN tahap 2.
