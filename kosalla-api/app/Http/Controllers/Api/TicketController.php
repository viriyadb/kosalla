<?php

namespace App\Http\Controllers\Api;

use App\Exports\TicketReportExport;
use App\Http\Controllers\Controller;
use App\Http\Requests\Ticket\StoreTicketRequest;
use App\Models\Organization;
use App\Models\Ticket;
use App\Models\TicketAttachment;
use App\Models\TicketComment;
use App\Models\User;
use App\Notifications\TicketCreatedNotification;
use App\Services\NotificationRecipientService;
use App\Services\Assignment\TicketAssignmentService;
use App\Services\TicketPdfService;
use App\Services\TicketSlaService;
use Illuminate\Http\Request;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Notification;
use Illuminate\Support\Str;
use Maatwebsite\Excel\Facades\Excel;

class TicketController extends Controller
{
    /**
     * LIST tickets untuk 1 organisasi (custstaff bisa lihat semua ticket di org)
     * GET /tickets
     */
    public function index(Request $request)
    {
        $user = $request->user();
        if (!$user?->organization_id) {
            return response()->json(['message' => 'Akun Anda belum terhubung ke organisasi. Hubungi admin Viriya.'], 422);
        }

        $perPage = (int) $request->query('per_page', 20);
        if ($perPage < 1) $perPage = 20;
        if ($perPage > 100) $perPage = 100;

        $q = Ticket::query()
            ->where('organization_id', $user->organization_id)
            ->with([
                'creator:id,name,email',
                'location:id,name',
                'organization:id,name',
                'inventoryItem:id,name',
            ])
            ->withCount('attachments')
            ->latest();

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
                $w->where('ticket_number', 'like', \App\Support\Like::contains($keyword))
                  ->orWhere('subject', 'like', \App\Support\Like::contains($keyword));
            });
        }

        return response()->json($q->paginate($perPage));
    }

    /**
     * ADMIN: list tickets untuk 1 organisasi yang DIPILIH (cross-org, superadmin).
     * Dipakai dashboard SLA admin. Tidak bergantung pada organization_id user.
     * Menambahkan kolom turunan `first_response_at` = waktu balasan staff pertama
     * (ticket_comments.is_internal=false & bukan dari pembuat tiket).
     * GET /admin/organizations/{organization}/tickets
     */
    public function adminIndex(Request $request, Organization $organization, TicketSlaService $sla)
    {
        $perPage = (int) $request->query('per_page', 50);
        if ($perPage < 1) $perPage = 50;
        if ($perPage > 200) $perPage = 200;

        $q = Ticket::query()
            ->where('organization_id', $organization->id)
            ->with([
                'creator:id,name,email',
                'closedBy:id,name',
                'location:id,name',
                'organization:id,name',
                'inventoryItem:id,name',
            ])
            ->latest();

        if ($request->filled('status')) {
            $q->where('status', (string) $request->input('status'));
        }
        if ($request->filled('priority')) {
            $q->where('priority', (string) $request->input('priority'));
        }

        $paginator = $q->paginate($perPage);

        // Balasan pertama (bukan dari pembuat tiket) per tiket → waktu + nama responder
        $items = collect($paginator->items());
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

        // Ringkasan SLA dihitung atas page yang sama dgn yang FE terima (per_page=200).
        $now = now();
        $slaSummary = $sla->summary($paginator->getCollection(), $now);

        $paginator->getCollection()->transform(function ($t) use ($firstByTicket, $sla, $now) {
            $c = $firstByTicket[$t->id] ?? null;
            // fallback bila akun pembalas sudah dihapus: tampilkan "User #id"
            $responder = $c
                ? ($c->user?->name ?: ($c->user_id ? "User #{$c->user_id}" : null))
                : null;
            $t->setAttribute('first_response_at', $c?->created_at);
            $t->setAttribute('first_response_by', $responder);
            // nama penutup tiket → field eksplisit (hindari bentrok key snake_case
            // relasi closedBy dgn kolom integer closed_by saat serialisasi)
            $t->setAttribute('closed_by_name', $t->closedBy?->name);
            $t->unsetRelation('closedBy');

            // SLA per-baris (durasi + status) — sumber kebenaran backend
            $row = $sla->forTicket($t, $now);
            $t->setAttribute('duration_ms', $row['duration_ms']);
            $t->setAttribute('sla_status', $row['sla_status']);
            $t->setAttribute('duration_manual', $row['duration_manual']);
            return $t;
        });

        // Pertahankan bentuk paginator (FE baca .data) + tambah sla_summary.
        $payload = $paginator->toArray();
        $payload['sla_summary'] = $slaSummary;

        return response()->json($payload);
    }

    /**
     * Safety cap baris export — export berjalan sinkron, jadi batasi agar tidak
     * memuat seluruh tabel ke memori (cegah timeout/memory spike). Berlaku SELALU.
     */
    private const EXPORT_ROW_CAP = 10000;

    /**
     * Builder tiket terfilter untuk export: organisasi (binding) + created_at
     * between from/to per hari WIB (opsional) + status (opsional). Tanpa filter tanggal =
     * SEMUA tiket. Dipakai untuk hitung total maupun ambil data (dengan cap).
     */
    private function exportQuery(Organization $organization, ?string $from, ?string $to, ?string $status)
    {
        return Ticket::query()
            ->where('organization_id', $organization->id)
            ->when($from, fn ($q) => $q->where(
                'created_at',
                '>=',
                Carbon::parse($from, TicketPdfService::TZ)->startOfDay()->utc()
            ))
            ->when($to, fn ($q) => $q->where(
                'created_at',
                '<',
                Carbon::parse($to, TicketPdfService::TZ)->startOfDay()->addDay()->utc()
            ))
            ->when($status, fn ($q) => $q->whereIn(
                'status',
                $status === 'closed' ? ['closed', 'close'] : [$status]
            ));
    }

    /**
     * Tiket terfilter untuk export (TANPA paginate). Dibatasi EXPORT_ROW_CAP baris
     * sebagai pelindung karena export sinkron.
     */
    private function ticketsForExport(Organization $organization, ?string $from, ?string $to, ?string $status)
    {
        return $this->exportQuery($organization, $from, $to, $status)
            ->with(['creator:id,name', 'closedBy:id,name', 'location.branch'])
            ->orderBy('created_at')
            ->limit(self::EXPORT_ROW_CAP)
            ->get();
    }

    /**
     * GET /admin/organizations/{organization}/tickets/export
     * Export report tiket per organisasi ke .xlsx (ringkasan + data).
     */
    public function exportReport(Request $request, Organization $organization, TicketSlaService $sla)
    {
        $validated = $request->validate([
            'from'   => ['nullable', 'date'],
            'to'     => ['nullable', 'date', 'after_or_equal:from'],
            'status' => ['nullable', 'in:open,in_progress,resolved,closed'],
        ]);

        $from   = $validated['from'] ?? null;
        $to     = $validated['to'] ?? null;
        $status = $validated['status'] ?? null;

        // Tanpa filter tanggal → export SEMUA tiket (tanpa batas tanggal).
        // Filter tanggal user (bila ada) tetap dihormati. Safety cap EXPORT_ROW_CAP
        // berlaku selalu; hitung total untuk tahu apakah hasil terpotong.
        $total   = $this->exportQuery($organization, $from, $to, $status)->count();
        $tickets = $this->ticketsForExport($organization, $from, $to, $status);
        $capped  = $total > self::EXPORT_ROW_CAP;

        // Ringkasan & SLA per-tiket dari sumber yang sama dgn dashboard (Fase 1).
        // Catatan: ringkasan dihitung atas SELURUH tiket terfilter (bukan 1 halaman),
        // jadi bisa beda dari kartu dashboard bila org > 200 tiket (beda cakupan, bukan formula).
        $now = now();
        $summary = $sla->summary($tickets, $now);
        $perTicket = $tickets->mapWithKeys(fn ($t) => [$t->id => $sla->forTicket($t, $now)])->all();

        $filename = sprintf(
            'report-tiket-%s-%s.xlsx',
            Str::slug($organization->name) ?: $organization->id,
            now(TicketPdfService::TZ)->format('Ymd-His')
        );

        return Excel::download(
            new TicketReportExport($organization, $tickets, $summary, $perTicket, $from, $to, $status, $capped),
            $filename
        );
    }

    /**
     * CREATE ticket (org & location auto dari user)
     * POST /tickets
     */
    public function store(StoreTicketRequest $request)
    {
        $user = $request->user();
        if (!$user?->organization_id) {
            return response()->json(['message' => 'Akun Anda belum terhubung ke organisasi. Hubungi admin Viriya.'], 422);
        }

        // ✅ buat ticket di transaction, tapi kirim email setelah commit
        $assignment = app(TicketAssignmentService::class);

        $ticket = DB::transaction(function () use ($request, $user, $assignment) {
            $ticketNumber = $this->generateTicketNumber($user->organization_id);

            $ticket = Ticket::create([
                'organization_id' => $user->organization_id,
                'location_id' => $user->location_id,
                'created_by' => $user->id,

                'ticket_number' => $ticketNumber,
                'subject' => $request->subject,

                'inventory_item_id' => $request->inventory_item_id,
                'category' => $request->category,
                'tagging_word' => $request->tagging_word,
                'description_html' => $this->sanitizeHtml($request->description_html),

                'priority' => $request->priority,
                'action_number' => $request->action_number,
                'requested_resolution_date' => $request->requested_resolution_date,
                'expected_date' => $request->expected_date,

                'status' => 'open',
            ]);

            // Riwayat + divisi dari produk + PIC otomatis (paket penugasan).
            $assignment->assignOnCreate($ticket, $user);

            return $ticket;
        });

        // EMAIL NOTIF: sama dengan portal (PIC saja di sisi Viriya).
        $service = app(NotificationRecipientService::class);
        $recipients = $service->newTicketRecipients($ticket, $user);

        $service->logDispatch(TicketCreatedNotification::class, $ticket, $recipients, 'ticket.create');
        Notification::send($recipients, new TicketCreatedNotification($ticket));

        return response()->json(
            $ticket->load([
                'creator:id,name,email',
                'location:id,name',
                'organization:id,name',
                'inventoryItem:id,name',
            ])->loadCount('attachments'),
            201
        );
    }

    /**
     * SHOW ticket (wajib 1 org)
     * GET /tickets/{ticket}
     */
    public function show(Request $request, Ticket $ticket)
    {
        $user = $request->user();

        if (!$user?->organization_id || $ticket->organization_id !== $user->organization_id) {
            return response()->json(['message' => 'Anda tidak punya akses untuk tindakan ini.'], 403);
        }

        $ticket->load([
            'creator:id,name,email',
            'location:id,name',
            'organization:id,name',
            'inventoryItem:id,name',
            'attachments.uploader:id,name,email',
        ])->loadCount('attachments');

        $attachments = $ticket->attachments->map(function ($a) use ($ticket) {
            return [
                'id' => $a->id,
                'original_name' => $a->original_name,
                'mime_type' => $a->mime_type,
                'size' => $a->size,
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

        $data = $ticket->toArray();
        $data['attachments'] = $attachments;

        return response()->json($data);
    }

    /**
     * FORCE DELETE: hapus tiket permanen dari DB.
     * Hanya superadmin (master_role_id = 1) yang boleh.
     * DELETE /admin/tickets/{ticket}/force
     */
    public function forceDestroy(Request $request, Ticket $ticket)
    {
        // Pertahanan berlapis: route sudah di grup admin, tegakkan lagi role di sini.
        if ((int) $request->user()?->master_role_id !== 1) {
            return response()->json(['message' => 'Hanya superadmin yang boleh menghapus permanen.'], 403);
        }

        $ticketId = $ticket->id;
        $paths = TicketAttachment::where('ticket_id', $ticketId)->pluck('path');
        $ticket->forceDelete();
        // Baris lampiran ikut terhapus di database, filenya tidak: hapus setelah tiketnya benar terhapus.
        TicketAttachment::deleteFiles($paths);

        return response()->json([
            'message' => 'Tiket dihapus permanen.',
            'id' => $ticketId,
        ]);
    }

    private function generateTicketNumber(int $orgId): string
    {
        $date = now()->format('Ymd');
        $prefix = "TCK-{$orgId}-{$date}-";

        $last = Ticket::where('organization_id', $orgId)
            ->where('ticket_number', 'like', $prefix . '%')
            ->lockForUpdate()
            ->orderByDesc('id')
            ->value('ticket_number');

        $next = 1;
        if ($last) {
            $lastSeq = (int) substr($last, strlen($prefix));
            $next = $lastSeq + 1;
        }

        return $prefix . str_pad((string) $next, 4, '0', STR_PAD_LEFT);
    }

    private function sanitizeHtml(?string $html): ?string
    {
        if ($html === null) return null;

        $allowed = '<p><br><b><strong><i><em><u><ul><ol><li><blockquote><code><pre><a>';
        $clean = strip_tags($html, $allowed);

        $clean = preg_replace('/href\s*=\s*["\']\s*javascript:[^"\']*["\']/i', 'href="#"', $clean);

        return $clean;
    }
}
