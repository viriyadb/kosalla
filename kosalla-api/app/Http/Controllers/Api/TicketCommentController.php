<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Ticket;
use App\Models\TicketAttachment;
use App\Models\TicketComment;
use App\Models\TicketMention;
use App\Models\User;
use App\Notifications\TicketChatNotification;
use App\Notifications\TicketMentionNotification;
use App\Services\NotificationRecipientService;
use App\Services\PendingUploadService;

use App\Services\Mention\MentionService;
use App\Services\TicketAccessService;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Notification;
use Illuminate\Support\Facades\Schema;

class TicketCommentController extends Controller
{
    private const MAX_FILES_PER_MESSAGE = 5;
    private const MAX_FILE_SIZE_KB = 10240; // 10MB

    private function roleName($user): ?string
    {
        return $user?->masterRole?->name;
    }

    private function isInternalStaffById($user): bool
    {
        $roleId = (int)($user?->master_role_id ?? 0);
        return in_array($roleId, [1, 2], true); // 1=superadmin, 2=viriyastaff
    }

    private function isInternalStaffByName(?string $role): bool
    {
        return in_array($role, ['viriyastaff', 'superadmin'], true);
    }

    /**
     * Tenant guard:
     * - superadmin/viriyastaff: aturan yang sama dengan daftar/detail tiket
     *   (TicketAccessService::canView; viriyastaff hanya org yang timnya di-attach)
     * - custstaff wajib 1 org
     */
    private function guardTenant(Request $request, Ticket $ticket)
    {
        $user = $request->user();
        if (!$user) {
            return response()->json(['message' => 'Sesi Anda sudah berakhir. Silakan masuk lagi.'], 401);
        }

        $role = $this->roleName($user);
        $isInternal = $this->isInternalStaffById($user) || $this->isInternalStaffByName($role);

        if ($isInternal) {
            return app(TicketAccessService::class)->canView($user, $ticket)
                ? null
                : response()->json(['message' => 'Anda tidak punya akses untuk tindakan ini.'], 403);
        }

        // Tiket internal (ke RND) tidak pernah boleh dibuka customer.
        if ($ticket->is_internal) {
            return response()->json(['message' => 'Anda tidak punya akses untuk tindakan ini.'], 403);
        }

        // non-internal wajib match org
        if (!$user?->organization_id) {
            return response()->json(['message' => 'Akun Anda belum terhubung ke organisasi. Hubungi admin Viriya.'], 422);
        }
        if ((int)$ticket->organization_id !== (int)$user->organization_id) {
            return response()->json(['message' => 'Anda tidak punya akses untuk tindakan ini.'], 403);
        }
        return null;
    }

    private function downloadUrl(Ticket $ticket, TicketAttachment $a): string
    {
        return url("/api/tickets/{$ticket->id}/attachments/{$a->id}/download");
    }

    /**
     * ✅ Minimal sanitizer (anti XSS):
     * - buang <script>, <style>, <iframe>, <object>, <embed>
     * - buang attribute on* (onclick/onerror/etc)
     * - blok javascript: di href/src
     */
    private function sanitizeRichText(string $html): string
    {
        $html = (string) $html;

        // remove dangerous tags (paired)
        $html = preg_replace('/<script\b[^>]*>.*?<\/script>/is', '', $html);
        $html = preg_replace('/<style\b[^>]*>.*?<\/style>/is', '', $html);
        $html = preg_replace('/<(iframe|object|embed)\b[^>]*>.*?<\/\1>/is', '', $html);

        // also remove self-closing variants (rare but safe)
        $html = preg_replace('/<(iframe|object|embed)\b[^>]*\/>/is', '', $html);

        // remove inline event handlers (onclick, onerror, onload, etc)
        $html = preg_replace('/\son\w+\s*=\s*"[^"]*"/i', '', $html);
        $html = preg_replace("/\son\w+\s*=\s*'[^']*'/i", '', $html);
        $html = preg_replace('/\son\w+\s*=\s*[^\s>]+/i', '', $html);

        // block javascript: in href/src
        $html = preg_replace('/\b(href|src)\s*=\s*("|\')\s*javascript:[^"\']*\2/i', '$1="#"', $html);

        return trim($html);
    }

    private function formatAttachment(Ticket $ticket, TicketAttachment $a): array
    {
        $a->loadMissing('uploader:id,name,email');

        return [
            'id' => $a->id,
            'original_name' => $a->original_name,
            'size' => (int) $a->size,
            'mime_type' => $a->mime_type,
            'created_at' => $a->created_at?->toISOString(),
            'download_url' => $this->downloadUrl($ticket, $a),
            'uploader' => $a->uploader ? [
                'id' => $a->uploader->id,
                'name' => $a->uploader->name,
                'email' => $a->uploader->email,
            ] : null,
        ];
    }

    private function formatComment(Ticket $ticket, TicketComment $c): array
    {
        $c->loadMissing([
            'user:id,name,email,master_role_id,organization_id',
            'user.masterRole:id,name',
            'user.organization:id,name',
            'attachments.uploader:id,name,email',
            'mentions.user:id,name',
            'articles.product:id,name',
        ]);

        return [
            'id' => $c->id,
            'ticket_id' => $c->ticket_id,
            'user_id' => $c->user_id,
            'is_internal' => (bool) $c->is_internal,
            'sla_hold' => (bool) $c->sla_hold,
            'body' => $c->body,
            'created_at' => $c->created_at?->toISOString(),
            'user' => $c->user ? [
                'id' => $c->user->id,
                'name' => $c->user->name,
                'email' => $c->user->email,
                'master_role_id' => $c->user->master_role_id,
                'master_role' => $c->user->masterRole?->name,
                'organization_id' => $c->user->organization_id,
                'organization' => $c->user->organization?->name,
            ] : null,
            'attachments' => ($c->attachments ?? collect())
                ->sortBy('created_at')
                ->values()
                ->map(fn ($a) => $this->formatAttachment($ticket, $a))
                ->all(),
            // Mention rekan (fitur 14): hanya ada di catatan internal.
            'mentions' => ($c->mentions ?? collect())
                ->filter(fn ($m) => $m->user)
                ->map(fn ($m) => ['id' => (int) $m->user->id, 'name' => $m->user->name])
                ->values()
                ->all(),
            // Kartu artikel KB (fitur 21): hanya di balasan publik staf.
            'articles' => ($c->articles ?? collect())
                ->map(fn ($a) => ['id' => (int) $a->id, 'title' => $a->title, 'slug' => $a->slug, 'product_name' => $a->product?->name])
                ->values()
                ->all(),
        ];
    }

    /**
     * GET /api/tickets/{ticket}/comments
     */
    public function index(Request $request, Ticket $ticket)
    {
        if ($resp = $this->guardTenant($request, $ticket)) return $resp;

        $user = $request->user();
        $role = $this->roleName($user);

        $q = TicketComment::query()
            ->where('ticket_id', $ticket->id)
            ->with([
                'user:id,name,email,master_role_id,organization_id',
                'user.masterRole:id,name',
                'user.organization:id,name',
                'attachments' => fn ($qq) => $qq->orderBy('created_at', 'asc'),
                'attachments.uploader:id,name,email',
                'mentions.user:id,name',
                'articles.product:id,name',
            ])
            ->orderByDesc('created_at');

        // custstaff hanya non-internal
        if ($role === 'custstaff' || (int)$user->master_role_id === 3) {
            $q->where('is_internal', false);
        }

        $comments = $q->get();

        return response()->json([
            'comments' => $comments->map(fn ($c) => $this->formatComment($ticket, $c))->values()->all(),
        ]);
    }

    private function isBlankHtml(?string $html): bool
    {
        $text = html_entity_decode(strip_tags((string) $html, '<img>'), ENT_QUOTES | ENT_HTML5, 'UTF-8');

        return preg_replace('/[\s\x{00A0}\x{200B}\x{FEFF}]+/u', '', $text) === '';
    }

    /**
     * POST /api/tickets/{ticket}/comments
     */
    public function store(Request $request, Ticket $ticket)
    {
        if ($resp = $this->guardTenant($request, $ticket)) return $resp;

        $user = $request->user();
        $role = $this->roleName($user);

        // block custstaff saat ticket closed
        $status = strtolower((string) $ticket->status);
        $isClosed = in_array($status, ['closed', 'close'], true);
        if ($isClosed && !$this->isInternalStaffById($user) && !$this->isInternalStaffByName($role)) {
            return response()->json(['message' => 'Tiket ini sudah ditutup.'], 403);
        }

        $validated = $request->validate([
            'body' => ['required', 'string'],
            'is_internal' => ['nullable', 'boolean'],
            'files' => ['nullable', 'array', 'max:' . self::MAX_FILES_PER_MESSAGE],
            'files.*' => ['file', 'max:' . self::MAX_FILE_SIZE_KB, 'mimes:pdf,png,jpg,jpeg,doc,docx,xls,xlsx,txt,zip'],
            // Lampiran yang sudah terunggah lebih dulu (fitur 8 Persentase upload)
            'upload_ids' => ['nullable', 'array', 'max:' . self::MAX_FILES_PER_MESSAGE],
            'upload_ids.*' => ['integer', 'distinct'],

            'mention_ids' => ['nullable', 'array', 'max:' . TicketMention::MAX_PER_NOTE],
            'mention_ids.*' => ['integer'],
            'sla_hold' => ['nullable', 'boolean'],
            'kb_article_ids' => ['nullable', 'array', 'max:' . \App\Services\Kb\KbInsertService::MAX_PER_REPLY],
            'kb_article_ids.*' => ['integer'],
            // Draf AI (G4 fitur 24): hanya staf; disimpan internal, tidak dikirim ke customer.
            'ai_assisted' => ['nullable', 'boolean'],
        ]);

        // is_internal hanya internal staff
        $isInternal = false;
        if ($this->isInternalStaffById($user) || $this->isInternalStaffByName($role)) {
            $isInternal = (bool)($validated['is_internal'] ?? false);
        }

        $files = $request->file('files', []);
        if (!is_array($files)) $files = [];

        $uploadIds = $validated['upload_ids'] ?? [];
        if (count($files) + count($uploadIds) > self::MAX_FILES_PER_MESSAGE) {
            return response()->json(['message' => 'Maksimal 5 file per pesan.'], 422);
        }

        // ✅ sanitize body before save
        $cleanBody = $this->sanitizeRichText($validated['body']);

        // Balasan tanpa isi ditolak; gambar, lampiran, atau artikel saja tetap boleh.
        if ($this->isBlankHtml($cleanBody) && !$files && !$uploadIds && empty($validated['kb_article_ids'])) {
            throw \Illuminate\Validation\ValidationException::withMessages(['body' => 'Tulis balasan dulu.']);
        }

        // Mention rekan (fitur 14): hanya catatan internal dari staf.
        $mentionIds = $isInternal ? ($validated['mention_ids'] ?? []) : [];

        // SLA dua arah (fitur 18): "masih kami kerjakan" hanya untuk balasan publik staf.
        $isStaffSender = $this->isInternalStaffById($user) || $this->isInternalStaffByName($role);
        // Revisi B4: selain PIC / Team Lead divisi, balasan otomatis "masih kami kerjakan".
        $slaHold = $isStaffSender && !$isInternal && (
            (bool) ($validated['sla_hold'] ?? false)
            || app(\App\Services\Assignment\TicketAssignmentService::class)->replyCountsAsHold($user, $ticket)
        );

        // Sisipkan artikel KB (fitur 21): hanya balasan publik staf, artikel sah untuk org tiket.
        $kb = app(\App\Services\Kb\KbInsertService::class);
        $articleIds = $isStaffSender && !$isInternal ? $kb->validIds($ticket, $validated['kb_article_ids'] ?? []) : [];
        $mentioned = collect();

        // ✅ create comment + attachments in transaction
        $aiAssisted = $isStaffSender && (bool) ($validated['ai_assisted'] ?? false);

        $comment = DB::transaction(function () use ($ticket, $user, $cleanBody, $isInternal, $files, $uploadIds, $mentionIds, $slaHold, $aiAssisted, $kb, $articleIds, &$mentioned) {
            $comment = TicketComment::create([
                'ticket_id' => $ticket->id,
                'user_id' => $user->id,
                'is_internal' => $isInternal,
                'body' => $cleanBody,
                'sla_hold' => $slaHold,
                'ai_assisted' => $aiAssisted,
            ]);

            // chat attachments (files[])
            foreach ($files as $file) {
                $path = $file->store("tickets/{$ticket->id}/comments/{$comment->id}", TicketAttachment::DISK);

                TicketAttachment::create([
                    'ticket_id' => $ticket->id,
                    'ticket_comment_id' => $comment->id,
                    'uploaded_by' => $user->id,
                    'original_name' => $file->getClientOriginalName(),
                    'path' => $path,
                    'mime_type' => $file->getClientMimeType(),
                    'size' => $file->getSize(),
                ]);
            }

            // Lampiran sementara milik user ini -> lampiran balasan (422 + rollback kalau tidak valid)
            app(PendingUploadService::class)->attach($user, $uploadIds, $ticket, $comment);

            if (Schema::hasColumn('tickets', 'last_activity_at')) {
                $ticket->update(['last_activity_at' => now()]);
            }

            if (!empty($mentionIds)) {
                $mentioned = app(MentionService::class)->record($ticket, $comment, $user, $mentionIds);
            }

            if (!empty($articleIds)) {
                $kb->attach($ticket, $comment, $articleIds);
            }

            return $comment;
        });

        $comment->load(['user:id,name,email', 'attachments.uploader:id,name,email', 'mentions.user:id,name', 'articles.product:id,name']);

        // Lonceng (fitur 16): pihak seberang untuk balasan publik, yang disebut untuk catatan internal.
        app(\App\Services\Bell\BellService::class)->fromComment($ticket->fresh(), $comment, $user, $mentioned);

        // ===========================
        // EMAIL NOTIFICATION (CHAT)
        // Rules:
        // - customer chat -> semua viriyastaff (master_role_id=2)
        // - viriyastaff/superadmin reply:
        //      - kalau public (is_internal=false): reporter + semua viriyastaff
        //      - kalau internal (is_internal=true): imply hanya viriyastaff (customer tidak)
        // ===========================
        try {
            // Penerima dasar: member tim yang di-attach ke org tiket
            // (organisation_attach_teams). Sender dikecualikan default; ditambah
            // lagi di bawah bila sender staff internal.
            $service = app(NotificationRecipientService::class);

            // Komentar publik → broadcast semua user se-organisasi + team.
            // Komentar internal (is_internal=true) → catatan internal.
            $isInternalComment = (bool) $comment->is_internal;

            $recipients = $service
                ->getRecipientsForTicket($ticket, !$isInternalComment)
                ->filter(fn ($u) => $u && !empty($u->email))
                ->where('id', '!=', $user->id) // exclude sender (default)
                ->unique('id')
                ->values();

            $isSenderInternal = $this->isInternalStaffById($user) || $this->isInternalStaffByName($role);

            // ✅ if sender is internal staff, include sender too (so they receive notification)
            if ($isSenderInternal && !empty($user->email)) {
                $recipients = $recipients->push($user)->unique('id')->values();
            }

            // notify reporter ONLY if internal sender AND comment is PUBLIC
            if ($isSenderInternal && !$isInternalComment) {
                $ticket->loadMissing('creator:id,name,email');
                $reporter = $ticket->creator;

                if ($reporter && $reporter->email && (int)$reporter->id !== (int)$user->id) {
                    $recipients = $recipients->push($reporter)->unique('id')->values();
                }
            }

            // assigned_to selalu ikut bila punya email (handler wajib tahu update).
            // master_role_id ikut di-load agar filter internal di bawah akurat.
            $ticket->loadMissing('assignee:id,name,email,master_role_id');
            $assignee = $ticket->assignee;
            if ($assignee && !empty($assignee->email) && (int) $assignee->id !== (int) $user->id) {
                $recipients = $recipients->push($assignee)->unique('id')->values();
            }

            // Revisi B1: customer membalas saat PIC tidak tersedia → Team Lead divisi ikut.
            if (!$isSenderInternal && !$isInternalComment) {
                $recipients = $recipients
                    ->merge($service->leadsWhenPicAway($ticket)->filter(fn ($u) => !empty($u->email)))
                    ->unique('id')
                    ->values();
            }

            // KOMENTAR INTERNAL: kunci penerima HANYA internal role (1/2).
            // Custstaff — walau anggota team_group_user atau assignee — TIDAK
            // boleh menerima catatan internal. Filter di akhir menjaga semua jalur.
            if ($isInternalComment) {
                $recipients = $recipients
                    ->filter(fn ($u) => in_array((int) $u->master_role_id, [1, 2], true))
                    ->values();
            }

            // Yang disebut mendapat email mention, bukan email catatan biasa.
            $mentionedIds = $mentioned->pluck('id')->map(fn ($id) => (int) $id)->all();
            if (!empty($mentionedIds)) {
                $recipients = $recipients
                    ->reject(fn ($u) => in_array((int) $u->id, $mentionedIds, true))
                    ->values();
            }

            if ($recipients->isNotEmpty()) {
                $service->logDispatch(
                    TicketChatNotification::class,
                    $ticket,
                    $recipients,
                    $isInternalComment ? 'ticket.comment.internal' : 'ticket.comment.public'
                );
                Notification::send(
                    $recipients,
                    new TicketChatNotification($ticket, $comment, (string) $user->name)
                );
            }

            $mentionRecipients = $mentioned->filter(fn ($u) => !empty($u->email))->values();
            if ($mentionRecipients->isNotEmpty()) {
                $service->logDispatch(TicketMentionNotification::class, $ticket, $mentionRecipients, 'ticket.comment.mention');
                Notification::send(
                    $mentionRecipients,
                    new TicketMentionNotification($ticket, $comment, (string) $user->name)
                );
            }
        } catch (\Throwable $e) {
            \Log::error('[TicketChatNotification] failed', [
                'ticket_id' => $ticket->id,
                'comment_id' => $comment->id,
                'err' => $e->getMessage(),
            ]);
        }

        return response()->json(
            $this->formatComment($ticket, $comment),
            201
        );
    }
}
