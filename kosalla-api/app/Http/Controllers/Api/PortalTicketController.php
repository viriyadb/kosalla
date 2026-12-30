<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Http\Requests\Ticket\StoreTicketRequest;
use App\Models\Contract;
use App\Models\Ticket;
use App\Models\TicketComment;
use App\Models\User;
use App\Notifications\TicketCreatedNotification;
use Carbon\CarbonImmutable;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Notification;
use App\Services\NotificationRecipientService;
use App\Services\PendingUploadService;
use App\Services\Sla\SlaReportService;

use App\Services\Assignment\TicketAssignmentService;
use App\Services\TicketAccessService;
use App\Services\TicketActivityService;
use App\Services\TicketWorkHoursService;

class PortalTicketController extends Controller
{
    private const TZ = 'Asia/Jakarta';

    // GET /api/portal/tickets
    public function index(Request $request)
    {
        $user = $request->user();

        if (!$user?->organization_id) {
            return response()->json(['message' => 'Akun Anda belum terhubung ke organisasi. Hubungi admin Viriya.'], 422);
        }

        $year = null;
        if ($request->filled('year')) {
            $year = filter_var($request->query('year'), FILTER_VALIDATE_INT, ['options' => ['min_range' => 2000, 'max_range' => 2100]]);
            if ($year === false) {
                return response()->json(['message' => 'Tahun tidak dikenali.'], 422);
            }
        }

        $days = null;
        if ($request->filled('days')) {
            $days = filter_var($request->query('days'), FILTER_VALIDATE_INT, ['options' => ['min_range' => 1, 'max_range' => 366]]);
            if ($days === false) {
                return response()->json(['message' => 'Rentang hari tidak dikenali.'], 422);
            }
        }

        $perPage = (int) $request->query('per_page', 20);
        if ($perPage < 1) $perPage = 20;
        if ($perPage > 100) $perPage = 100;

        $roleId = (int) $user->master_role_id;

        // Tentukan organization yang dipakai
        $orgId = $user->organization_id;
        $allOrgs = false;

        // role 2 (viriyastaff) boleh memilih org (org_id query).
        // org_id KOSONG = "All Organizations" → tampilkan tiket SEMUA org.
        if ($roleId === 2) {
            $reqOrg = $request->query('org_id');
            if ($reqOrg) {
                $orgId = (int) $reqOrg;
            } else {
                $allOrgs = true;
            }
        }

        $q = Ticket::query()
            ->when(!$allOrgs, fn ($qq) => $qq->where('organization_id', $orgId))
            ->with([
                'location:id,name,organization_id,branch_id',
                'location.branch:id,name',
                'creator:id,name,email',
                'inventoryItem:id,name',
                'organization:id,name',
            ])
            ->withCount([
                'attachments as attachments_count' => function ($qq) {
                    $qq->whereNull('ticket_comment_id');
                }
            ])
            ->orderByDesc('id');

        // STEP 6 — Scoped ticket list (organisation_attach_teams):
        // viriyastaff (role 2) hanya melihat tiket dari ORGANISASI yang
        // timnya di-attach. Tanpa tim aktif → TIDAK ada tiket (paket penugasan,
        // ACC 2026-11-25 (b)). Superadmin (1) & custstaff (3) memakai behaviour
        // org existing (tidak dibatasi di sini).
        $staffOrgIds = app(TicketAccessService::class)->staffOrgIds($user);
        if ($staffOrgIds !== null) {
            if (empty($staffOrgIds)) {
                $q->whereRaw('1 = 0');
            } else {
                $q->whereIn('organization_id', $staffOrgIds);
            }
        }

        // Pilihan tahun: dari cakupan pemakai saja, sebelum filter lain.
        $years = $this->ticketYears($q);

        // optional filter sederhana
        if ($request->filled('status')) {
            $q->where('status', (string) $request->input('status'));
        }
        if ($request->filled('priority')) {
            $q->where('priority', (string) $request->input('priority'));
        }
        if ($request->filled('category')) {
            $q->where('category', (string) $request->input('category'));
        }
        if ($request->filled('q')) {
            $keyword = (string) $request->input('q');
            $q->where(function ($w) use ($keyword) {
                $w->where('ticket_number', 'ilike', \App\Support\Like::contains($keyword))
                  ->orWhere('subject', 'ilike', \App\Support\Like::contains($keyword));
            });
        }

        if ($year !== null) {
            // created_at tersimpan UTC; batas tahun menurut waktu Jakarta.
            $yearStart = CarbonImmutable::create($year, 1, 1, 0, 0, 0, self::TZ);
            $q->where('created_at', '>=', $yearStart->utc())
              ->where('created_at', '<', $yearStart->addYear()->utc());
        }

        if ($days !== null) {
            $q->where('created_at', '>=', now()->subDays($days));
        }

        // Chip tahap (redesign §6.4): hitungan sebelum filter tahap, setelah filter lain.
        $stageCounts = [
            'berjalan' => TicketActivityService::whereStage(clone $q, 'berjalan')->toBase()->getCountForPagination(),
            'selesai'  => TicketActivityService::whereStage(clone $q, 'selesai')->toBase()->getCountForPagination(),
        ];
        $stageCounts['semua'] = $stageCounts['berjalan'] + $stageCounts['selesai'];
        TicketActivityService::whereStage($q, $request->query('stage'));

        $tickets = $q->paginate($perPage);

        // Kolom turunan `first_response_at` / `first_response_by` = balasan staff
        // pertama (ticket_comments.is_internal=false & bukan dari pembuat tiket).
        // Dipakai dashboard portal untuk menghitung "Avg. Response".
        $items = collect($tickets->items());
        $ids = $items->pluck('id')->all();
        $createdByMap = $items->pluck('created_by', 'id');

        $firstByTicket = [];
        if (!empty($ids)) {
            $comments = TicketComment::query()
                ->whereIn('ticket_id', $ids)
                ->where('is_internal', false)
                ->orderBy('created_at')
                ->with('user:id,name')
                ->get(['id', 'ticket_id', 'user_id', 'created_at']);

            foreach ($comments as $c) {
                if (isset($firstByTicket[$c->ticket_id])) continue;
                if ((int) $c->user_id === (int) ($createdByMap[$c->ticket_id] ?? 0)) continue;
                $firstByTicket[$c->ticket_id] = $c;
            }
        }

        $activity = app(TicketActivityService::class)->describe($items);
        $projects = DB::table('projects')->whereIn('id', $items->pluck('project_id')->filter()->unique())->pluck('name', 'id');

        $isStaffList = in_array((int) $roleId, [1, 2], true);
        // Sisa SLA dan nama PIC hanya untuk staf; customer tidak menerima kuncinya sama sekali.
        $turns = $isStaffList ? app(SlaReportService::class)->runningTurns($items) : [];
        $picNames = $isStaffList
            ? User::query()->whereIn('id', $items->pluck('assigned_to')->filter()->unique())->pluck('name', 'id')
            : collect();
        $tickets->getCollection()->transform(function ($t) use ($firstByTicket, $isStaffList, $activity, $projects, $turns, $picNames) {
            if ($isStaffList) {
                $t->setAttribute('sla', $turns[$t->id] ?? null);
                $t->setAttribute('pic_name', $picNames[$t->assigned_to] ?? null);
            } else {
                // Kolom penugasan internal tidak untuk customer.
                $t->makeHidden(['team_group_id', 'assigned_at', 'assignment_waiting_since']);
            }
            $c = $firstByTicket[$t->id] ?? null;
            $responder = $c
                ? ($c->user?->name ?: ($c->user_id ? "User #{$c->user_id}" : null))
                : null;
            $t->setAttribute('first_response_at', $c?->created_at);
            $t->setAttribute('first_response_by', $responder);
            foreach ($activity[$t->id] as $key => $value) {
                $t->setAttribute($key, $value);
            }
            // Kolom lama `project` (teks bebas) dibiarkan; tag proyek memakai project_id.
            $t->setAttribute('project_info', $t->project_id && isset($projects[$t->project_id])
                ? ['id' => (int) $t->project_id, 'name' => $projects[$t->project_id]]
                : null);
            return $t;
        });

        // Daftar organisasi hanya untuk role 2 (viriyastaff), sesuai cakupan tiketnya.
        $orgOptions = [];
        if ($roleId === 2) {
            $orgOptions = \App\Models\Organization::select('id', 'name')
                ->when($staffOrgIds !== null, fn ($qq) => $qq->whereIn('id', $staffOrgIds))
                ->orderBy('name')
                ->get();
        }

        // Saat "All Organizations" (lintas-org), tidak ada org aktif tunggal.
        $activeOrg = $allOrgs ? null : \App\Models\Organization::select('id', 'name')->find($orgId);

        return response()->json([
            'data' => $tickets->items(),
            'current_page' => $tickets->currentPage(),
            'last_page' => $tickets->lastPage(),
            'per_page' => $tickets->perPage(),
            'total' => $tickets->total(),
            'organization' => $activeOrg,
            'organizations' => $orgOptions,
            'stage_counts' => $stageCounts,
            'years' => $years,
        ]);
    }

    /** Tahun (WIB) dari tiket tertua dalam cakupan sampai tahun berjalan, menurun. */
    private function ticketYears(Builder $scope): array
    {
        $current = CarbonImmutable::now(self::TZ)->year;
        $oldest = (clone $scope)->toBase()->min('created_at');
        $first = $oldest ? CarbonImmutable::parse($oldest, 'UTC')->setTimezone(self::TZ)->year : $current;

        return range($current, min($first, $current));
    }

    // POST /api/portal/tickets
    public function store(StoreTicketRequest $request)
    {
        // ✅ sekali saja
        $payload = $request->validated();

        // ✅ LOG (debug only): RAW input + setelah validated()
        if (config('app.debug')) {
            \Log::info("TICKET_DESC_HTML_IN", [
                "len_raw" => strlen((string) $request->input("description_html")),
                "has_img_raw" => str_contains((string) $request->input("description_html"), "<img"),
                "has_style_raw" => str_contains((string) $request->input("description_html"), "style="),
                "head_raw" => substr((string) $request->input("description_html"), 0, 300),
            ]);
            \Log::info("TICKET_DESC_HTML_VALIDATED", [
                "len_val" => strlen((string) ($payload["description_html"] ?? "")),
                "has_img_val" => str_contains((string) ($payload["description_html"] ?? ""), "<img"),
                "has_style_val" => str_contains((string) ($payload["description_html"] ?? ""), "style="),
                "head_val" => substr((string) ($payload["description_html"] ?? ""), 0, 300),
            ]);
        }

        $user = $request->user();

        if (!$user?->organization_id) {
            return response()->json(['message' => 'Akun Anda belum terhubung ke organisasi. Hubungi admin Viriya.'], 422);
        }
        if (!$user?->location_id) {
            return response()->json(['message' => 'Akun Anda belum punya lokasi. Hubungi admin Viriya.'], 422);
        }

        // Pastikan kontrak organisasi masih aktif
        $now = now();
        $hasActiveContract = Contract::query()
            ->where('organization_id', $user->organization_id)
            ->where('status', 'active')
            ->where('start_date', '<=', $now)
            ->where('end_date', '>=', $now)
            ->exists();

        if (!$hasActiveContract) {
            return response()->json([
                'message' => 'Kontrak organisasi sudah expired atau tidak ada. Hubungi admin untuk perpanjang.',
            ], 403);
        }

        // Routing via PM (fitur 12) + proyek wajib (fitur A): proyek harus aktif
        // dan milik organisasi pelapor; organisasi yang punya proyek aktif wajib memakainya.
        $project = app(\App\Services\TicketProjectResolver::class)->resolve(
            (int) $user->organization_id,
            !empty($payload['project_id']) ? (int) $payload['project_id'] : null,
        );

        // PIC dipilih sistem (paket penugasan, fitur 9). Field assigned_to dari
        // klien lama tetap diterima validasi tapi DIABAIKAN.
        $assignment = app(TicketAssignmentService::class);

        $ticket = DB::transaction(function () use ($user, $payload, $assignment, $project) {
            // ticket_number unik per organisasi: TCK-{ORGID}-{YYYYMMDD}-{NNNN}
            $date = now()->format('Ymd');
            $prefix = "TCK-{$user->organization_id}-{$date}-";

            $last = Ticket::where('organization_id', $user->organization_id)
                ->where('ticket_number', 'like', $prefix . '%')
                ->lockForUpdate()
                ->orderByDesc('id')
                ->value('ticket_number');

            $nextSeq = 1;
            if ($last) {
                $lastSeq = (int) substr($last, strlen($prefix));
                $nextSeq = $lastSeq + 1;
            }

            $ticketNumber = $prefix . str_pad((string) $nextSeq, 4, '0', STR_PAD_LEFT);

            $sanitized = $this->sanitizeHtml($payload['description_html'] ?? null);

            $ticket = Ticket::create([
                'organization_id' => $user->organization_id,
                'location_id' => $user->location_id,
                'created_by' => $user->id,
                'ticket_number' => $ticketNumber,

                'subject' => $payload['subject'],
                'category' => $payload['category'] ?? null,
                'inventory_item_id' => $payload['inventory_item_id'] ?? null,
                'tagging_word' => $payload['tagging_word'] ?? null,

                // mindmap: description-only (HTML)
                'description_html' => $sanitized,

                'priority' => $payload['priority'] ?? 'normal',
                'status' => 'open',

                'action_number' => $payload['action_number'] ?? null,
                'requested_resolution_date' => $payload['requested_resolution_date'] ?? null,
                'expected_date' => $payload['expected_date'] ?? null,

                // fields tambahan
                'version' => $payload['version'] ?? null,
                'build_no' => $payload['build_no'] ?? null,
                'patch_no' => $payload['patch_no'] ?? null,
                'module' => $payload['module'] ?? null,
                'error_code' => $payload['error_code'] ?? null,
                'severity' => $payload['severity'] ?? null,
                'project' => $project?->name ?? ($payload['project'] ?? null),
                'project_id' => $project?->id,
                'customer' => $payload['customer'] ?? null,
                'complete_ps' => $payload['complete_ps'] ?? null,
                'schedule_comment' => $payload['schedule_comment'] ?? null,
            ]);

            // Lampiran sementara milik user ini -> lampiran tiket (422 + rollback kalau tidak valid)
            app(PendingUploadService::class)->attach($user, $payload['upload_ids'] ?? [], $ticket);

            // Riwayat "dibuat" + divisi dari produk + PIC otomatis (satu transaksi).
            $assignment->assignOnCreate($ticket, $user);

            // Asisten AI (G4 §4.2): percakapan sebelum tiket ikut tersimpan di tiket.
            // Bukan milik user / sudah bertiket → diabaikan diam-diam, tiket tetap dibuat.
            if (!empty($payload['assistant_conversation_id'])) {
                app(\App\Services\Ai\AssistantService::class)
                    ->linkTicket((int) $payload['assistant_conversation_id'], $user, $ticket);
            }

            return $ticket;
        });

        // ✅ LOG (debug only): hasil tersimpan — di LUAR transaksi agar tak memperpanjang lock.
        if (config('app.debug')) {
            \Log::info("TICKET_DESC_HTML_SAVED", [
                "ticket_id" => $ticket->id,
                "len_saved" => strlen((string) ($ticket->description_html ?? "")),
                "has_img_saved" => str_contains((string) ($ticket->description_html ?? ""), "<img"),
                "has_style_saved" => str_contains((string) ($ticket->description_html ?? ""), "style="),
                "head_saved" => substr((string) ($ticket->description_html ?? ""), 0, 300),
            ]);
        }

        // EMAIL NOTIF: sisi Viriya cukup PIC (menunggu → Team Lead divisi; tanpa
        // divisi → tim yang di-attach, perilaku lama); sisi customer tetap
        // semua user organisasi + pembuat.
        $service = app(NotificationRecipientService::class);
        $recipients = $service->newTicketRecipients($ticket, $user);

        $ticket->loadMissing([
            'location:id,name,organization_id,branch_id',
            'location.branch:id,name',
            'creator:id,name,email',
            'inventoryItem:id,name',
            'organization:id,name',
        ]);

        $service->logDispatch(TicketCreatedNotification::class, $ticket, $recipients, 'portal.ticket.create');
        Notification::send($recipients, new TicketCreatedNotification($ticket));

        return response()->json([
            'message' => 'Ticket created',
            'data' => $ticket->load([
                'location:id,name,organization_id,branch_id',
                'location.branch:id,name',
                'creator:id,name,email',
                'assignee:id,name,email',
                'inventoryItem:id,name',
                'organization:id,name',
            ])->loadCount([
                'attachments as attachments_count' => function ($qq) {
                    $qq->whereNull('ticket_comment_id');
                }
            ]),
        ], 201);
    }

    // GET /api/portal/tickets/{ticket}
    public function show(Request $request, Ticket $ticket)
    {
        $user = $request->user();

        // Penjaga akses bersama (detail, riwayat, kandidat PIC).
        $access = app(TicketAccessService::class);
        if (!$access->canView($user, $ticket)) {
            return response()->json(['message' => 'Anda tidak punya akses untuk tindakan ini.'], 403);
        }
        $isInternal = $access->isStaff($user);

        $ticket->load([
            'location:id,name,organization_id,branch_id',
            'location.branch:id,name',
            'creator:id,name,email',
            'assignee:id,name,email',
            'inventoryItem:id,name',
            'organization:id,name',
            'attachments' => function ($q) {
                $q->whereNull('ticket_comment_id')
                  ->with('uploader:id,name,email')
                  ->latest();
            },
        ]);

        $ticket->loadCount([
            'attachments as attachments_count' => function ($q) {
                $q->whereNull('ticket_comment_id');
            }
        ]);

        $attachments = $ticket->attachments->map(function ($a) use ($ticket) {
            return [
                'id' => $a->id,
                'original_name' => $a->original_name,
                'mime_type' => $a->mime_type,
                'size' => (int) $a->size,
                'uploaded_by' => $a->uploaded_by,
                'uploader' => $a->uploader ? [
                    'id' => $a->uploader->id,
                    'name' => $a->uploader->name,
                    'email' => $a->uploader->email,
                ] : null,
                'created_at' => $a->created_at,
                'download_url' => route('tickets.attachments.download', [
                    'ticket' => $ticket->id,
                    'attachment' => $a->id,
                ]),
            ];
        });

        // Nama penutup → field eksplisit (relasi closedBy bentrok dgn kolom integer
        // closed_by saat serialisasi; pola sama dgn TicketController). Untuk baris ringkasan tiket.
        $ticket->setAttribute('closed_by_name', $ticket->closedBy?->name);
        $ticket->unsetRelation('closedBy');

        $data = $ticket->toArray();
        $data['attachments'] = $attachments;
        $projectName = $ticket->project_id ? DB::table('projects')->where('id', $ticket->project_id)->value('name') : null;
        $data['project_info'] = $projectName ? ['id' => (int) $ticket->project_id, 'name' => $projectName] : null;

        // Flag untuk FE: user login berwenang melempar tiket ini DAN ada tim tujuannya.
        $transfer = app(\App\Services\TicketTransferService::class);
        $data['can_transfer'] = $transfer->canTransfer($user, $ticket) && $transfer->targetsFor($ticket) !== [];

        // Paket penugasan: info PIC + izin. Divisi, alasan, dan kandidat hanya
        // untuk staf Viriya; customer tetap hanya melihat nama assignee.
        $data['team_group'] = null;
        $data['assignment'] = null;
        $data['can_change_pic'] = false;
        $data['can_close'] = false;
        if ($isInternal) {
            $assignment = app(TicketAssignmentService::class);
            $summary = $assignment->summary($ticket);
            $data['team_group'] = $summary['team'];
            $data['assignment'] = $summary;
            $data['can_change_pic'] = $assignment->canChangePic($user, $ticket);
            $data['can_close'] = $assignment->canClose($user, $ticket);
            // Jam pengerjaan: customer tidak menerima kedua kunci ini sama sekali.
            $workHours = app(TicketWorkHoursService::class);
            $data['work'] = $workHours->payload($ticket);
            $data['can_set_work_hours'] = $workHours->canSet($user, $ticket);
            // Revisi B4: balasan user ini otomatis "Masih kami kerjakan".
            $data['reply_counts_as_hold'] = $assignment->replyCountsAsHold($user, $ticket);
            // Tiket internal: divisi aktif pelapor, untuk tanda "Pelapor · <divisi>".
            if ($ticket->is_internal && $ticket->created_by) {
                $data['reporter_team'] = \App\Support\ReporterTeams::forUsers([(int) $ticket->created_by])[(int) $ticket->created_by] ?? null;
            }
        } else {
            // Kolom penugasan internal tidak untuk customer.
            unset($data['team_group_id'], $data['assigned_at'], $data['assignment_waiting_since']);
        }

        return response()->json(['data' => $data]);
    }

    /**
     * Cek apakah $userId adalah Team Lead aktif di salah satu team yang
     * ter-attach ke $organizationId. Dipakai sebagai guard server-side
     * untuk assigned_to (Handler) — pengganti rule `exists`/FK.
     */
    private function isValidHandler(int $userId, int $organizationId): bool
    {
        $teamIds = DB::table('organization_team_groups')
            ->join('team_groups', 'team_groups.id', '=', 'organization_team_groups.team_group_id')
            ->where('organization_team_groups.organization_id', $organizationId)
            ->where('team_groups.is_active', true)
            ->pluck('team_groups.id');

        if ($teamIds->isEmpty()) {
            return false;
        }

        return DB::table('team_group_user')
            ->whereIn('team_group_id', $teamIds)
            ->where('user_id', $userId)
            ->where('role', 'team-lead')
            ->where('is_active', true)
            ->exists();
    }

    /**
     * Sanitize HTML untuk description_html.
     * - Allow span + style (dibatasi properti aman)
     * - Allow img src (https/http) dan data:image/(png|jpg|jpeg|gif|webp);base64
     * - Block javascript: pada href
     */
    private function sanitizeHtml(?string $html): ?string
    {
        if ($html === null) return null;

        // Allow tags (penting: span + img untuk tiptap color/font/image)
        $allowed = '<p><br><b><strong><i><em><u><s><ul><ol><li><blockquote><code><pre><a><span><div><img>';
        $clean = strip_tags($html, $allowed);

        // Hapus attribute event handler: onclick=, onerror=, dll
        $clean = preg_replace('/\son\w+\s*=\s*(".*?"|\'.*?\'|[^\s>]+)/i', '', $clean);

        // Sanitize href javascript:
        $clean = preg_replace('/href\s*=\s*["\']\s*(javascript:|data:|vbscript:)[^"\']*["\']/i', 'href="#"', $clean);

        // Sanitize style: hanya allow properti tertentu
        $clean = preg_replace_callback('/style\s*=\s*("|\')(.*?)\1/i', function ($m) {
            $quote = $m[1];
            $style = $m[2];

            // blok yang mencurigakan
            $lower = strtolower($style);
            if (str_contains($lower, 'expression') || str_contains($lower, 'javascript:') || str_contains($lower, 'url(')) {
                return ''; // buang style
            }

            $allowedProps = [
                'color',
                'background-color',
                'text-align',
                'font-family',
                'font-size',
                'font-weight',
                'text-decoration',
                'line-height',
            ];

            $out = [];
            foreach (explode(';', $style) as $decl) {
                $decl = trim($decl);
                if ($decl === '' || !str_contains($decl, ':')) continue;

                [$prop, $val] = array_map('trim', explode(':', $decl, 2));
                $propLower = strtolower($prop);

                if (!in_array($propLower, $allowedProps, true)) continue;

                $valLower = strtolower($val);
                if (str_contains($valLower, 'expression') || str_contains($valLower, 'javascript:') || str_contains($valLower, 'url(')) {
                    continue;
                }

                $out[] = $propLower . ': ' . $val;
            }

            if (count($out) === 0) return '';
            return 'style=' . $quote . implode('; ', $out) . $quote;
        }, $clean);

        // Sanitize img src: allow http(s) atau data:image/(...);base64
        $clean = preg_replace_callback('/<img\b[^>]*>/i', function ($m) {
            $tag = $m[0];

            if (!preg_match('/src\s*=\s*("|\')(.*?)\1/i', $tag, $sm)) {
                return ''; // tanpa src, buang
            }

            $src = $sm[2];

            $okHttp = preg_match('#^https?://#i', $src) === 1;

            $okData = preg_match('#^data:image/(png|jpe?g|gif|webp);base64,#i', $src) === 1;

            if (!$okHttp && !$okData) {
                return ''; // buang img yang aneh
            }

            // buang event handler di img juga (onerror dll) sudah dihapus sebelumnya,
            // tapi aman kalau dibersihin lagi.
            $tag = preg_replace('/\son\w+\s*=\s*(".*?"|\'.*?\'|[^\s>]+)/i', '', $tag);

            return $tag;
        }, $clean);

        return $clean;
    }
}
