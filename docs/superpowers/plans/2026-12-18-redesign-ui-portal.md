# Redesign UI portal (gaya "Lacak tiket") Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Mengganti tampilan portal Kosalla ke gaya "Lacak tiket" (10 bagian di SPEC) tanpa mengubah aturan bisnis.

**Architecture:** Token warna + font Onest dipasang di pembungkus `PortalShell` (kelas `portal-theme`, menimpa `--color-teal-*` hanya di portal). Dua komponen bersama, `TicketTrack` (jalur 3 tahap) dan `ticketStage()`, dipakai semua halaman. Data baru disediakan oleh dua endpoint beranda, kolom `sla` di Tiket Saya, dan filter `stage` di daftar tiket; halaman lain hanya ditata ulang di atas data yang sudah ada.

**Tech Stack:** Laravel 12 / PHPUnit; Next.js 16 / React 19 / Tailwind v4 / Vitest + Testing Library; `next/font/google` (Onest).

**Spec:** `docs/superpowers/specs/2026-12-18-redesign-ui-portal-design.md`

## Global Constraints

- Branch `feat/redesign-portal`, lokal, tidak di-push. Commit dengan identitas git user, tanpa atribusi Claude.
- Aturan bisnis/akses tidak berubah; tiket internal tidak pernah tampil ke customer.
- Customer tidak melihat SLA, tidak ada status "Menunggu Anda"; status customer hanya Diterima / Dikerjakan / Selesai; tombol baris "Detail tiket".
- Token: petrol `#0e4a4f`, petrol-2 `#e3eeee`, ink `#17262a`, muted `#5a6b6e`, line `#dbe3e3`, paper `#f5f7f7`, marigold `#e8a33d`/`#fdf1dc`, signal `#b93a24`, violet `#6d4fc2`/`#efeafb`. Font Onest, angka `tabular-nums`.
- Judul halaman 40px/800 (`text-[40px] font-extrabold tracking-[-0.035em]`), judul bagian 22px/700 + `border-b-2 border-[ink]`.
- Semua teks Bahasa Indonesia. Halaman Admin dan login tidak disentuh.
- Perintah test:
  - API: `cd kosalla-api && export PATH="/c/Program Files/PostgreSQL/17/bin:$PATH" && env DB_HOST=127.0.0.1 DB_PORT=54330 DB_USERNAME=postgres DB_PASSWORD=$(docker exec kosalla-pgvector printenv POSTGRES_PASSWORD) DB_DATABASE=kosalla_test_gab_ai php artisan test`
  - Web: `NODE_OPTIONS=--no-experimental-webstorage pnpm -C apps/client exec vitest run` dan `pnpm -C apps/client exec tsc --noEmit -p .`

## Review Focus

1. Organisasi customer tanpa tiket sama sekali → beranda & Tiket saya menampilkan keadaan kosong yang ramah, bukan error/kosong putih. (Task 3, 4, 7)
2. Organisasi dengan AI mati → beranda customer tanpa kotak Sala, hanya tombol "Buat tiket". (Task 4)
3. Tiket internal tidak ikut di beranda customer, daftar customer, maupun hitungan chip. (Task 3, 7)
4. Staf tanpa tim / tanpa tiket → beranda staf "Paling mendesak" kosong dengan pesan, bukan 500. (Task 5)
5. Judul tiket panjang dan lebar HP (±400px) → baris membungkus, jalur status turun ke bawah, tidak ada gulir samping. (Task 2, 14)

---

### Task 1: Tema portal + kerangka (H1)

**Files:**
- Create: `apps/client/src/lib/fonts.ts`
- Modify: `apps/client/src/app/globals.css` (blok `.portal-theme`)
- Modify: `apps/client/src/components/portal/PortalShell.tsx`
- Test: `apps/client/src/components/portal/PortalShell.test.tsx` (buat bila belum ada)

**Interfaces:**
- Produces: kelas `portal-theme` (+ `onest.variable`) pada akar `PortalShell`; token CSS `--k-petrol, --k-petrol-2, --k-ink, --k-muted, --k-line, --k-paper, --k-marigold, --k-marigold-2, --k-signal, --k-violet, --k-violet-2` di `.portal-theme`; skala `--color-teal-50..900` ditimpa ke skala petrol di dalam `.portal-theme`.

- [ ] **Step 1: Test gagal** — `PortalShell` (customer) menampilkan menu "Beranda", "Tiket saya", "Buat tiket", "Pengetahuan", "Profil"; (staf) "Tiket Saya" dengan lencana angka bila ada tiket dipegang; akar memiliki kelas `portal-theme`.
- [ ] **Step 2:** jalankan test web file itu → FAIL.
- [ ] **Step 3:** `lib/fonts.ts`: `export const onest = Onest({ subsets: ["latin"], weight: ["400","500","600","700","800"], variable: "--font-onest", display: "swap" })`. `globals.css`: blok `.portal-theme{font-family:var(--font-onest),system-ui,sans-serif; --k-*: …; --color-teal-50:#eef5f5; --color-teal-100:#e3eeee; --color-teal-200:#c4dadb; --color-teal-300:#9cc0c2; --color-teal-400:#5f9599; --color-teal-500:#2f6f74; --color-teal-600:#0e4a4f; --color-teal-700:#0b3d41; --color-teal-800:#093236; --color-teal-900:#06262a; background:var(--k-paper)}`. `PortalShell`: label Indonesia sesuai SPEC §6.1 (customer "Tickets"→"Tiket saya", staf "Tickets"→"Tiket"), sidebar putih 220px, item aktif `bg-[var(--k-petrol-2)] text-[var(--k-petrol)]`, lencana marigold untuk Tiket Saya (jumlah `held` dari `getMyTickets`) dan Distribusi (dari `awaiting_distribution.count`), kartu pengguna di bawah. Aturan tampil menu tidak berubah.
- [ ] **Step 4:** test file PASS, lalu suite web + tsc hijau.
- [ ] **Step 5:** commit `feat(web): tema portal Onest/petrol + kerangka sidebar berbahasa Indonesia`.

### Task 2: `ticketStage` + `TicketTrack`

**Files:**
- Create: `apps/client/src/lib/ticket-stage.ts`, `apps/client/src/components/portal/TicketTrack.tsx`
- Test: `apps/client/src/lib/ticket-stage.test.ts`, `apps/client/src/components/portal/TicketTrack.test.tsx`

**Interfaces:**
- Produces: `type TicketStage = "diterima" | "dikerjakan" | "selesai"`; `ticketStage(t: { status: string; closed_at?: string | null; assigned_to?: number | null; has_staff_reply?: boolean }): TicketStage`; `STAGE_LABEL: Record<TicketStage,string>`.
- Produces: `<TicketTrack stage={TicketStage} tone?: "petrol" | "late" | "violet" size?: "sm" | "lg" captions?: (string | null)[] />` — `role="img"`, `aria-label="Status: <label>"`.

- [ ] **Step 1: Test gagal** — `ticketStage({status:"closed"})==="selesai"`, `{status:"open",closed_at:"2026-12-01"}`→selesai, `{status:"resolved"}`→selesai, `{status:"open",assigned_to:5}`→dikerjakan, `{status:"open",has_staff_reply:true}`→dikerjakan, `{status:"open"}`→diterima. `TicketTrack stage="dikerjakan"` merender 3 label, tahap 1 `data-state="done"`, tahap 2 `data-state="now"`, tahap 3 `data-state="todo"`; `captions` tampil di bawah label; `tone="late"` memberi `data-tone="late"`.
- [ ] **Step 2:** FAIL.
- [ ] **Step 3:** implementasi; jalur memakai flex, membungkus di lebar sempit (`min-w-0`).
- [ ] **Step 4:** PASS + suite web + tsc.
- [ ] **Step 5:** commit `feat(web): ticketStage + komponen TicketTrack 3 tahap`.

### Task 3: API beranda customer

**Files:**
- Create: `kosalla-api/app/Support/TicketStage.php`, `kosalla-api/app/Http/Controllers/Api/PortalHomeController.php`
- Modify: `kosalla-api/routes/api.php` (grup portal ber-auth)
- Test: `kosalla-api/tests/Feature/Portal/PortalHomeCustomerTest.php`

**Interfaces:**
- Produces: `TicketStage::of(string $status, ?string $closedAt, ?int $assignedTo, bool $hasStaffReply): string` (nilai sama dengan Task 2).
- Produces: `GET /api/portal/home/customer` (custstaff) → `{first_name, running:[{id,ticket_number,subject,stage,last_actor_name,last_actor_side:'viriya'|'customer'|null,last_activity_at}], running_count, done_this_month, avg_first_response_minutes:int|null, articles:[{id,title,slug}]}`; `running` maks 5, urut `last_activity_at` terbaru; tiket organisasi customer, **tanpa** tiket internal (global scope); `articles` = 3 judul KB terbit produk organisasi (`AiKbSearch::suggestions` + id/slug, atau query setara).

- [ ] **Step 1: Test gagal** — org dengan 2 tiket berjalan (1 ber-PIC, 1 belum) + 1 closed bulan ini + 1 tiket internal Viriya: `running_count=2`, stage `dikerjakan`/`diterima`, `done_this_month=1`, tidak ada nomor `INT-`; balasan staf 30 menit setelah dibuat → `avg_first_response_minutes=30`; org tanpa tiket → `running=[]`, `avg_first_response_minutes=null`; staf memanggil endpoint → 403.
- [ ] **Step 2:** FAIL.
- [ ] **Step 3:** implementasi.
- [ ] **Step 4:** PASS + suite API.
- [ ] **Step 5:** commit `feat(api): ringkasan beranda customer`.

### Task 4: Beranda customer (H2)

**Files:**
- Create: `apps/client/src/lib/portal-home.ts`, `apps/client/src/components/portal/home/CustomerHome.tsx`
- Modify: `apps/client/src/app/portal/page.tsx` (customer → `CustomerHome`)
- Test: `apps/client/src/components/portal/home/CustomerHome.test.tsx`

**Interfaces:**
- Consumes: Task 2 `TicketTrack`, Task 3 endpoint, `getAiCapabilities()`.
- Produces: `getCustomerHome(): Promise<CustomerHome>`, `activityNote(row, now): string` (mis. "Andi membalas 25 menit lalu", "Dibuat 12 menit lalu, menunggu engineer").

- [ ] **Step 1: Test gagal** — sapaan "Halo, Budi."; 2 baris dengan `TicketTrack` dan tombol "Detail tiket" ke `/portal/tickets/<id>`; AI nyala → teks "Ada kendala apa hari ini?" + tombol "Tanya Sala" yang memanggil pembuka panel Sala; AI mati → tanpa kotak Sala, ada "Buat tiket"; `running=[]` → "Belum ada tiket yang berjalan."; rata-rata `90` → "1j 30m"; `null` → "–"; tidak ada teks "SLA" maupun "Menunggu Anda".
- [ ] **Step 2:** FAIL.
- [ ] **Step 3:** implementasi; pembuka panel Sala lewat event `window.dispatchEvent(new CustomEvent("kosalla:open-sala"))` yang didengar `FloatingAssistant` (tambahkan listener + test di `FloatingAssistant.test.tsx`).
- [ ] **Step 4:** PASS + suite web + tsc.
- [ ] **Step 5:** commit `feat(web): beranda customer gaya Lacak tiket`.

### Task 5: API SLA per tiket + beranda staf

**Files:**
- Modify: `kosalla-api/app/Services/Sla/SlaReportService.php` (method baru), `kosalla-api/app/Http/Controllers/Api/PortalMyTicketsController.php`, `kosalla-api/app/Http/Controllers/Api/PortalHomeController.php`, `routes/api.php`
- Test: `kosalla-api/tests/Feature/Sla/SlaRunningTurnTest.php`, `kosalla-api/tests/Feature/Portal/PortalHomeStaffTest.php`, tambah kasus di `tests/Feature/Penugasan/MyTicketsTest.php`

**Interfaces:**
- Produces: `SlaReportService::runningTurns(Collection $tickets, ?Carbon $now = null): array<int,array{side:string,minutes_left:?int,late:bool}>` — giliran terakhir yang `running`; `minutes_left = target_minutes - minutes` (null bila tak bertarget / `work`).
- Produces: baris `my-tickets` mendapat `sla` (null untuk `is_internal`).
- Produces: `GET /api/portal/home/staff` (viriyastaff/superadmin) → `{first_name, urgent:[{id,ticket_number,subject,organization,stage,last_actor_name,last_actor_side,last_activity_at,sla}], waiting_count, late_count, open_count, closed_this_week, avg_first_response_minutes, target_minutes}`; cakupan tiket = query daftar Tickets staf; urut: `late` → `minutes_left` naik (giliran viriya) → lainnya; maks 6.

- [ ] **Step 1: Test gagal** — tiket dibuat 5 jam kerja lalu tanpa balasan, target 4 jam → `{side:'viriya', late:true, minutes_left:-60}`; setelah balasan staf → `side:'customer'`; kabar sementara → `side:'work', minutes_left:null`; my-tickets tiket internal → `sla:null`; beranda staf mengurutkan tiket late di atas; staf tanpa tim → `urgent=[]` (200); customer → 403.
- [ ] **Step 2:** FAIL.
- [ ] **Step 3:** implementasi (pakai ulang `messages()` dan `SlaTurnService::turns`).
- [ ] **Step 4:** PASS + suite API.
- [ ] **Step 5:** commit `feat(api): giliran SLA berjalan per tiket + ringkasan beranda staf`.

### Task 6: Beranda staf (H3)

**Files:**
- Create: `apps/client/src/components/portal/home/StaffHome.tsx`, `apps/client/src/lib/sla-label.ts`
- Modify: `apps/client/src/lib/portal-home.ts`, `apps/client/src/app/portal/page.tsx`
- Test: `apps/client/src/components/portal/home/StaffHome.test.tsx`, `apps/client/src/lib/sla-label.test.ts`

**Interfaces:**
- Produces: `slaLabel(sla: {side;minutes_left;late} | null): { text: string; tone: "late" | "soon" | "muted" | "work" }` — late → "Lewat 35 mnt"; viriya ≤ 60 mnt → "12 mnt lagi" (soon); viriya lebih → "3j 05m lagi" (muted); customer → "Giliran customer"; work → "Dikerjakan Viriya"; null → "Tanpa SLA".
- Produces: `getStaffHome()`.

- [ ] **Step 1: Test gagal** — `slaLabel` untuk keenam kasus di atas; `StaffHome` menampilkan sapaan sesuai jam (pagi/siang/sore/malam dengan `now` disuntik), bagian "Paling mendesak", baris late memakai `TicketTrack tone="late"`, angka ringkas, dan `TopTopicsCard`; `urgent=[]` → "Tidak ada tiket yang menunggu tim Anda."
- [ ] **Step 2:** FAIL.
- [ ] **Step 3:** implementasi.
- [ ] **Step 4:** PASS + suite web + tsc.
- [ ] **Step 5:** commit `feat(web): beranda staf gaya Lacak tiket`.

### Task 7: Tiket saya customer (H4)

**Files:**
- Modify: `kosalla-api/app/Http/Controllers/Api/PortalTicketController.php` (index), `apps/client/src/app/portal/tickets/page.tsx`
- Test: tambah di `kosalla-api/tests/Feature/Portal/PortalTicketControllerTest.php`; `apps/client/src/app/portal/tickets/page.test.tsx` (buat)

**Interfaces:**
- Produces: `GET /api/portal/tickets?stage=berjalan|selesai` + respons `stage_counts:{berjalan,selesai,semua}` dan tiap baris `stage`, `last_actor_name`, `last_actor_side`, `last_activity_at`, `project:{id,name}|null`. Parameter `q` mencari nomor/judul (bila sudah ada, pakai yang ada).

- [ ] **Step 1: Test gagal** — API: 3 berjalan + 2 selesai → `stage_counts={berjalan:3,selesai:2,semua:5}`, `stage=selesai` hanya 2 baris; tiket internal tidak terhitung. Web (customer): chip "Berjalan 3", "Selesai 2", "Semua 5"; klik chip memanggil API dengan `stage`; baris punya `TicketTrack` + "Detail tiket" + tag proyek; tanpa tiket → "Belum ada tiket.". Tampilan staf halaman ini tidak berubah perilakunya.
- [ ] **Step 2:** FAIL.
- [ ] **Step 3:** implementasi.
- [ ] **Step 4:** PASS + suite API & web + tsc.
- [ ] **Step 5:** commit `feat: Tiket saya customer dengan chip tahap dan jalur status`.

### Task 8: Detail tiket customer (H5)

**Files:**
- Create: `apps/client/src/components/portal/ticket/CustomerTicketAside.tsx`
- Modify: `apps/client/src/app/portal/tickets/[id]/page.tsx` (cabang customer)
- Test: `apps/client/src/components/portal/ticket/CustomerTicketAside.test.tsx`

- [ ] **Step 1: Test gagal** — `CustomerTicketAside` menampilkan "Tentang tiket ini" dengan Produk, Proyek (bila ada), Ditangani, Prioritas, Balasan pertama; "Artikel terkait" dari artikel yang disisipkan di percakapan (tanpa duplikat; tidak tampil bila kosong); tidak ada kata "SLA".
- [ ] **Step 2:** FAIL.
- [ ] **Step 3:** implementasi; halaman customer: remah roti "Tiket saya / <nomor>", judul, `TicketTrack size="lg"` dengan `captions` (waktu dibuat; "oleh <PIC>"; waktu ditutup/"belum"), dua kolom percakapan + aside. Fungsi yang ada tetap.
- [ ] **Step 4:** PASS + suite web + tsc.
- [ ] **Step 5:** commit `feat(web): detail tiket customer gaya Lacak tiket`.

### Task 9: Buat tiket (H6)

**Files:**
- Modify: `apps/client/src/app/portal/tickets/new/page.tsx`, `apps/client/src/components/assistant/CreateTicketAssistant.tsx`
- Test: `apps/client/src/app/portal/tickets/new/page.test.tsx` (buat) atau perluasan test yang ada

- [ ] **Step 1: Test gagal** — penanda langkah "Tanya Sala dulu", "Isi formulir", "Engineer menangani" (langkah 2 aktif setelah formulir dibuka); prioritas tampil sebagai 3 tombol (Rendah/Normal/Tinggi) dengan `aria-pressed`; proyek terkunci menampilkan ikon gembok berlabel "Proyek terkunci" dan keterangan yang ada; alur "lanjut buat tiket" tetap mengisi formulir (test lama tetap hijau).
- [ ] **Step 2:** FAIL.
- [ ] **Step 3:** implementasi tata letak 2 kolom; nilai prioritas yang dikirim tidak berubah (`low|normal|high`).
- [ ] **Step 4:** PASS + suite web + tsc.
- [ ] **Step 5:** commit `feat(web): buat tiket gaya baru dengan langkah Tanya Sala`.

### Task 10: Tiket Saya staf (H7)

**Files:**
- Modify: `apps/client/src/components/portal/MyTicketsTable.tsx`, `apps/client/src/app/portal/my-tickets/page.tsx`, `apps/client/src/lib/my-tickets.ts` (`sla` di tipe)
- Test: `apps/client/src/components/portal/MyTicketsTable.test.tsx`

**Interfaces:** Consumes Task 5 `sla`, Task 6 `slaLabel`.

- [ ] **Step 1: Test gagal** — kolom prioritas berupa lencana; kolom "Giliran" memakai `slaLabel` ("Lewat 10 mnt" bertanda `data-tone="late"`); tiket internal: label "Internal" + "Tanpa SLA"; tab "Dipegang"/"Disebut di tiket" dengan jumlah. Test lama disesuaikan bila teks berubah.
- [ ] **Step 2:** FAIL.
- [ ] **Step 3:** implementasi + kolom kanan angka ringkas (dipegang, lewat SLA, prioritas tinggi, disebut).
- [ ] **Step 4:** PASS + suite web + tsc.
- [ ] **Step 5:** commit `feat(web): Tiket Saya staf dengan giliran SLA`.

### Task 11: Detail tiket staf (H8)

**Files:** Modify `apps/client/src/app/portal/tickets/[id]/page.tsx` (cabang staf); Test: perluasan test halaman/komponen yang ada.

- [ ] **Step 1: Test gagal** — staf: kolom kanan berurutan Penugasan → SLA → Riwayat (`data-testid="staff-aside"` dengan urutan judul); kartu Ringkasan AI di atas tab; tombol aksi (Unduh PDF, Tutup tiket) di samping judul. Semua test detail tiket lama tetap hijau.
- [ ] **Step 2:** FAIL.
- [ ] **Step 3:** tata ulang JSX tanpa mengubah handler.
- [ ] **Step 4:** PASS + suite web + tsc.
- [ ] **Step 5:** commit `feat(web): detail tiket staf ditata ulang`.

### Task 12: Distribusi Tiket (H9)

**Files:** Modify `apps/client/src/components/portal/DistributionBoard.tsx`; Test `DistributionBoard.test.tsx`.

- [ ] **Step 1: Test gagal** — tiap tiket kartu dengan lencana prioritas + "menunggu <durasi>"; bila ada `product_team` di luar divisi proyek tampil kalimat "Produk <produk> ditangani <tim>, yang bukan divisi proyek ini."; opsi "Sesuai produk" tetap; bagian "Sudah didistribusikan hari ini · N".
- [ ] **Step 2:** FAIL.
- [ ] **Step 3:** implementasi.
- [ ] **Step 4:** PASS + suite web + tsc.
- [ ] **Step 5:** commit `feat(web): Distribusi Tiket gaya kartu`.

### Task 13: Tiket Internal (H10)

**Files:** Modify `apps/client/src/app/portal/internal-tickets/page.tsx`; Test `page.test.tsx` yang ada.

- [ ] **Step 1: Test gagal** — baris memakai `TicketTrack tone="violet"` dengan tahap dari status/PIC; tanda pelapor "PELAPOR · <divisi>" bila `reporter_team` ada (tambah `reporter_team` ke `InternalTicketRow` + respons index API, test API di `InternalTicketApiTest`); tombol "Buat tiket ke <tim>" ungu.
- [ ] **Step 2:** FAIL.
- [ ] **Step 3:** implementasi (API: divisi aktif pelapor seperti `PortalTicketController::show`).
- [ ] **Step 4:** PASS + suite API & web + tsc.
- [ ] **Step 5:** commit `feat: Tiket Internal gaya ungu dengan tanda pelapor`.

### Task 14: Uji browser + penutupan

- [ ] **Step 1:** nyalakan server lokal (API :8000, web :3000, queue worker) dari worktree; buka tiap halaman H1–H10 sebagai customer/staf/PM/RND via Claude in Chrome; cek lebar desktop dan ±400px (Review Focus 5) dan kasus Review Focus 1–4.
- [ ] **Step 2:** catat temuan T/F/B di ledger; perbaiki yang Critical/Important dengan TDD.
- [ ] **Step 3:** suite API + web + tsc hijau; merge ff ke `uji/gabungan` setelah user setuju.
