<?php

use Illuminate\Support\Facades\Route;
use Illuminate\Http\Request;

use App\Http\Controllers\Api\AuthController;
use App\Http\Controllers\Api\PasswordResetController;
use App\Http\Controllers\Api\OrganizationController;
use App\Http\Controllers\Api\LocationController;
use App\Http\Controllers\Api\ContractController;
use App\Http\Controllers\Api\TeamManagementController;
use App\Http\Controllers\Api\UserRoleController;
use App\Http\Controllers\Api\TicketController;
use App\Http\Controllers\Api\OrganizationTeamController;
use App\Http\Controllers\Api\BranchController;
use App\Http\Controllers\Api\TicketStatusController;
use App\Http\Controllers\Api\TicketCommentController;
use App\Http\Controllers\Api\ProductTypeController;
use App\Http\Controllers\Api\InventoryItemController;
use App\Http\Controllers\Api\TeamGroupController;
use App\Http\Controllers\Api\TeamMemberController;
use App\Http\Controllers\Api\EngineerController;
use App\Http\Controllers\Api\AdminUserController;
use App\Http\Controllers\Api\MasterRoleController;
use App\Http\Controllers\Api\MasterProductController;
use App\Http\Controllers\Api\PortalTicketController;
use App\Http\Controllers\Api\PortalTeamLeadController;
use App\Http\Controllers\Api\PortalTicketTransferController;
use App\Http\Controllers\Api\PortalProductTeamLeadController;
use App\Http\Controllers\Api\TicketAttachmentController;
use App\Http\Controllers\Api\PendingUploadController;
use App\Http\Controllers\Api\TicketCloseController;
use App\Http\Controllers\Api\TicketWorkHoursController;
use App\Http\Controllers\Api\TicketPdfController;
use App\Http\Controllers\Api\PortalKbController;
use App\Http\Controllers\Api\PortalPopupController;

// ✅ Announcements
use App\Http\Controllers\Api\AdminAnnouncementController;
use App\Http\Controllers\Api\PortalAnnouncementController;

// ✅ User Articles
use App\Http\Controllers\Api\AdminUserArticleReviewerController;
use App\Http\Controllers\Api\PortalUserArticleController;
use App\Http\Controllers\Api\PortalUserArticleReviewController;
use App\Http\Controllers\Api\AdminUserArticleAccessController;

/**
 * ✅ CORS preflight handler (fix 405 for PUT on many shared host / proxy)
 * Must be BEFORE auth middleware.
 */
Route::options('{any}', function (Request $request) {
    return response()->noContent();
})->where('any', '.*');

/**
 * =========================
 * PUBLIC (no auth)
 * =========================
 */
Route::prefix('auth')->group(function () {
    // Captcha klik (fitur 8 fase 2): token reCAPTCHA dicek sebelum password / email reset
    Route::post('/login', [AuthController::class, 'login'])->middleware('captcha');

    // Lupa password (fitur 14 fase 2)
    Route::post('/forgot-password', [PasswordResetController::class, 'forgot'])->middleware(['throttle:password-reset', 'captcha']);
    Route::post('/reset-password', [PasswordResetController::class, 'reset'])->middleware('throttle:password-reset');
});

/**
 * =========================
 * PROTECTED (auth:sanctum)
 * =========================
 */
Route::middleware(['auth:sanctum', 'active_user'])->group(function () {

    /**
     * =========================
     * AUTH
     * =========================
     */
    Route::prefix('auth')->group(function () {
        Route::get('/me', [AuthController::class, 'me']);
        Route::put('/profile', [AuthController::class, 'updateProfile']);
        Route::post('/logout', [AuthController::class, 'logout']);
        Route::post('/change-password', [AuthController::class, 'changePassword']);
    });

    // G4: fitur AI yang tersedia untuk user yang login.
    Route::get('ai/capabilities', \App\Http\Controllers\Api\AiCapabilitiesController::class);

    /**
     * =========================
     * PORTAL ( /portal )
     * Akses: custstaff, viriyastaff, superadmin
     * =========================
     */
    // Beranda portal (redesign "Lacak tiket", SPEC 2026-12-18).
    Route::get('portal/home/customer', [\App\Http\Controllers\Api\PortalHomeController::class, 'customer'])
        ->middleware(['master_role:custstaff']);
    Route::get('portal/home/staff', [\App\Http\Controllers\Api\PortalHomeController::class, 'staff'])
        ->middleware(['master_role:viriyastaff,superadmin']);

    // Asisten AI di portal customer (G4 fitur 23): hanya customer.
    Route::prefix('portal/assistant')
        ->middleware(['master_role:custstaff'])
        ->controller(\App\Http\Controllers\Api\PortalAssistantController::class)
        ->group(function () {
            Route::post('conversations', 'start');
            Route::get('suggestions', 'suggestions');
            Route::get('conversations/{id}', 'show')->whereNumber('id');
            Route::post('conversations/{id}/messages', 'message')->whereNumber('id')->middleware('throttle:20,1');
            Route::post('conversations/{id}/resolve', 'resolve')->whereNumber('id');
            Route::post('conversations/{id}/ticket-draft', 'ticketDraft')->whereNumber('id');
            Route::post('messages/{id}/feedback', 'feedback')->whereNumber('id');
        });

    Route::prefix('portal')
        ->middleware(['master_role:custstaff,viriyastaff,superadmin'])
        ->group(function () {

            // Tickets (Portal)
            Route::get('tickets', [PortalTicketController::class, 'index']);
            Route::post('tickets', [PortalTicketController::class, 'store'])->middleware('active_contract');
            Route::get('tickets/{ticket}', [PortalTicketController::class, 'show']);

            // Paket penugasan: riwayat tiket (fitur 11)
            Route::get('tickets/{ticket}/history', [\App\Http\Controllers\Api\PortalTicketHistoryController::class, 'index']);

            // Paket penugasan: ganti PIC oleh Team Lead divisi (fitur 9; otorisasi di controller)
            Route::get('tickets/{ticket}/pic-candidates', [\App\Http\Controllers\Api\PortalTicketPicController::class, 'candidates']);
            Route::patch('tickets/{ticket}/pic', [\App\Http\Controllers\Api\PortalTicketPicController::class, 'update']);

            // Paket penugasan: pilihan proyek di tiket baru + Distribusi Tiket oleh PM (fitur 12)
            Route::get('projects', [\App\Http\Controllers\Api\PortalProjectController::class, 'index']);
            Route::get('distribution', [\App\Http\Controllers\Api\PortalDistributionController::class, 'index']);
            Route::post('tickets/{ticket}/distribute', [\App\Http\Controllers\Api\PortalDistributionController::class, 'distribute']);

            // Tiket Internal ke tim tujuan (RND): hanya staf Viriya & superadmin
            Route::middleware('master_role:viriyastaff,superadmin')->prefix('internal-tickets')->group(function () {
                Route::get('options', [\App\Http\Controllers\Api\PortalInternalTicketController::class, 'options']);
                Route::get('', [\App\Http\Controllers\Api\PortalInternalTicketController::class, 'index']);
                Route::post('', [\App\Http\Controllers\Api\PortalInternalTicketController::class, 'store']);
            });

            // Paket penugasan: Tiket Saya (fitur 13, staf Viriya)
            Route::get('my-tickets', [\App\Http\Controllers\Api\PortalMyTicketsController::class, 'index']);

            // SLA dua arah (fitur 18): otorisasi di controller (superadmin + CEO)
            Route::get('sla/settings', [\App\Http\Controllers\Api\PortalSlaController::class, 'settings']);
            Route::put('sla/settings', [\App\Http\Controllers\Api\PortalSlaController::class, 'updateSettings']);
            Route::get('sla/assessment', [\App\Http\Controllers\Api\PortalSlaController::class, 'assessment']);
            Route::get('sla/overdue', [\App\Http\Controllers\Api\PortalSlaController::class, 'overdue']);
            Route::get('tickets/{ticket}/sla', [\App\Http\Controllers\Api\PortalSlaController::class, 'ticket']);

            // Sisipkan artikel KB di balasan (fitur 21): kandidat untuk staf
            Route::get('tickets/{ticket}/kb-candidates', [\App\Http\Controllers\Api\TicketArticleController::class, 'candidates']);

            // Lonceng notifikasi (fitur 16): hanya milik sendiri
            Route::get('inbox', [\App\Http\Controllers\Api\PortalInboxController::class, 'index']);
            Route::get('inbox/count', [\App\Http\Controllers\Api\PortalInboxController::class, 'count']);
            Route::post('inbox/read-all', [\App\Http\Controllers\Api\PortalInboxController::class, 'readAll']);
            // Revisi T14: buka tiket → lonceng tiket itu terbaca.
            Route::post('inbox/ticket/{ticket}/read', [\App\Http\Controllers\Api\PortalInboxController::class, 'readTicket'])->whereNumber('ticket');
            Route::post('inbox/{id}/read', [\App\Http\Controllers\Api\PortalInboxController::class, 'read']);

            // Paket penugasan: kandidat mention rekan di catatan internal (fitur 14)
            Route::get('tickets/{ticket}/mention-candidates', [\App\Http\Controllers\Api\PortalMentionController::class, 'candidates']);

            // Paket penugasan: ketersediaan PIC (fitur 10; otorisasi Team Lead di controller)
            Route::get('availability', [\App\Http\Controllers\Api\PortalAvailabilityController::class, 'index']);
            Route::post('availability/{user}', [\App\Http\Controllers\Api\PortalAvailabilityController::class, 'store']);
            Route::delete('availability/{user}', [\App\Http\Controllers\Api\PortalAvailabilityController::class, 'destroy']);
            Route::get('teams/{team}/members/{user}/tickets', [\App\Http\Controllers\Api\PortalReassignController::class, 'tickets']);
            Route::post('teams/{team}/members/{user}/reassign', [\App\Http\Controllers\Api\PortalReassignController::class, 'reassign']);

            // Transfer/lempar tiket ke team group lain (otorisasi team-lead dicek di controller)
            Route::get('transfer-targets/{ticket}', [PortalTicketTransferController::class, 'targets']);
            Route::patch('tickets/{ticket}/transfer', [PortalTicketTransferController::class, 'transfer']);

            // Inventory items (Portal)
            Route::get('inventory-items', [\App\Http\Controllers\Api\PortalInventoryItemController::class, 'index']);

            // Team Leads untuk pilihan Handler saat create ticket (scoped ke org user)
            Route::get('team-leads', [PortalTeamLeadController::class, 'index']);

            // Handler (Team Lead) berdasarkan produk terpilih (team PIC master product)
            Route::get('product-team-lead', [PortalProductTeamLeadController::class, 'show']);

            // KB Reader
            Route::prefix('kb')->group(function () {
                Route::get('articles', [PortalKbController::class, 'index']);
                Route::get('suggest', [PortalKbController::class, 'suggest']); // saran artikel dari subject tiket (fitur 12)
                Route::get('articles/{slug}/export-pdf', [PortalKbController::class, 'exportPdf']);
                Route::get('articles/{slug}', [PortalKbController::class, 'show']);
            });

            // Master Products for Portal dropdown (viriyastaff only)
            Route::get('master-products', [MasterProductController::class, 'portalIndex'])
                ->middleware(['master_role:viriyastaff,superadmin']);

            // Announcements (Portal feed/list)
            Route::get('announcements', [PortalAnnouncementController::class, 'index']);

            /**
             * =========================
             * USER ARTICLES (Portal)
             * =========================
             */
            Route::prefix('user-articles')->group(function () {

                // Reviewer queue (HARUS sebelum route {id})
                Route::get('review/queue', [PortalUserArticleReviewController::class, 'queue']);
                Route::post('review/{id}/approve', [PortalUserArticleReviewController::class, 'approve'])->whereNumber('id');
                Route::post('review/{id}/reject', [PortalUserArticleReviewController::class, 'reject'])->whereNumber('id');

                // Author + Reader
                Route::get('', [PortalUserArticleController::class, 'index']);
                Route::post('', [PortalUserArticleController::class, 'store']);

                // ✅ Published maintenance (publisher)
                // Use match PUT+POST to survive proxies/hosting that block PUT
                Route::match(['PUT', 'POST'], '{id}/published', [PortalUserArticleController::class, 'updatePublished'])
                    ->whereNumber('id');

                Route::delete('{id}', [PortalUserArticleController::class, 'destroy'])->whereNumber('id');

                // Detail + update (draft/rejected/review)
                Route::get('{id}', [PortalUserArticleController::class, 'show'])->whereNumber('id');
                Route::put('{id}', [PortalUserArticleController::class, 'update'])->whereNumber('id');

                // Submit review
                Route::post('{id}/submit-review', [PortalUserArticleController::class, 'submitReview'])->whereNumber('id');

                // Publish
                Route::post('{id}/publish', [PortalUserArticleController::class, 'publish'])->whereNumber('id');
            });

            // POPUPS
            Route::get('popups/pending', [PortalPopupController::class, 'pending']);
            Route::post('announcements/{id}/dismiss', [PortalPopupController::class, 'dismissAnnouncement']);
            Route::post('contracts/{contractId}/dismiss', [PortalPopupController::class, 'dismissContractAlert']);
        });

    /**
     * =========================
     * ADMIN ( /admin )
     * Akses: superadmin
     * =========================
     */
    Route::prefix('admin')
        ->middleware(['master_role:superadmin'])
        ->group(function () {

            // Organizations: trash/restore/force
            Route::get('organizations/trash', [OrganizationController::class, 'trash']);
            Route::post('organizations/{id}/restore', [OrganizationController::class, 'restore']);
            Route::delete('organizations/{id}/force', [OrganizationController::class, 'forceDelete']);

            // G4 fitur 22: Pengaturan AI
            Route::get('ai-settings', [\App\Http\Controllers\Api\AdminAiSettingsController::class, 'show']);
            Route::put('ai-settings', [\App\Http\Controllers\Api\AdminAiSettingsController::class, 'update']);
            Route::put('ai-settings/organizations/{organization}', [\App\Http\Controllers\Api\AdminAiSettingsController::class, 'updateOrganization']);
            Route::get('ai-settings/status', [\App\Http\Controllers\Api\AdminAiSettingsController::class, 'status']);

            // Paket penugasan: data Proyek (fitur 12, routing via PM)
            Route::get('projects', [\App\Http\Controllers\Api\AdminProjectController::class, 'index']);
            Route::post('projects', [\App\Http\Controllers\Api\AdminProjectController::class, 'store']);
            Route::put('projects/{project}', [\App\Http\Controllers\Api\AdminProjectController::class, 'update']);

            // Organizations CRUD
            Route::apiResource('organizations', OrganizationController::class)->except('show');
            Route::apiResource('organizations.locations', LocationController::class)->shallow();

            // Branches (sub-unit organisasi) — anak-org, shallow seperti locations
            Route::apiResource('organizations.branches', BranchController::class)->shallow();

            // Products
            Route::apiResource('product-types', ProductTypeController::class);
            Route::apiResource('master-products', MasterProductController::class);

            // Inventory Items
            Route::apiResource('organizations.inventory-items', InventoryItemController::class)->shallow();

            // Team Groups
            Route::apiResource('team-groups', TeamGroupController::class);

            // Team Members by Team Group
            Route::get('team-groups/{teamGroup}/members', [TeamMemberController::class, 'index']);
            Route::post('team-groups/{teamGroup}/members', [TeamMemberController::class, 'store']);
            Route::put('team-groups/{teamGroup}/members/{user}', [TeamMemberController::class, 'update']);
            Route::delete('team-groups/{teamGroup}/members/{user}', [TeamMemberController::class, 'destroy']);
            Route::get('users/all', [TeamMemberController::class, 'users']);

            // Users CRUD
            Route::apiResource('users', AdminUserController::class);
            // Nonaktifkan akun (fitur 17)
            Route::post('users/{user}/deactivate', [AdminUserController::class, 'deactivate']);
            Route::get('users/{user}/open-tickets', [AdminUserController::class, 'openTickets']);
            Route::post('users/{user}/activate', [AdminUserController::class, 'activate']);

            // Admin: ticket overview per organisasi (dashboard SLA, cross-org)
            Route::get('organizations/{organization}/tickets', [TicketController::class, 'adminIndex']);

            // Admin: statistik tiket masuk/selesai + per produk (fitur 19 fase 2)
            Route::get('ticket-stats', [\App\Http\Controllers\Api\AdminTicketStatsController::class, 'index']);

            // Admin: export report tiket per organisasi (.xlsx, filter tanggal+status)
            Route::get('organizations/{organization}/tickets/export', [TicketController::class, 'exportReport']);

            // organisation_attach_teams: kelola tim yang di-attach ke organisasi
            Route::get('organizations/{organization}/teams', [OrganizationTeamController::class, 'index']);
            Route::post('organizations/{organization}/teams', [OrganizationTeamController::class, 'store']);
            Route::delete('organizations/{organization}/teams/{teamGroup}', [OrganizationTeamController::class, 'destroy']);

            // Admin Tickets
            Route::get('tickets', [TicketController::class, 'index']);
            Route::post('tickets', [TicketController::class, 'store']);
            Route::get('tickets/{ticket}', [TicketController::class, 'show']);
            Route::delete('tickets/{ticket}/force', [TicketController::class, 'forceDestroy']);

            // Dropdown role
            Route::get('master-roles', [MasterRoleController::class, 'index']);

            // Log Error (error server + database, 30 hari)
            Route::get('error-logs', [\App\Http\Controllers\Api\AdminErrorLogController::class, 'index']);
            Route::get('error-logs/download', [\App\Http\Controllers\Api\AdminErrorLogController::class, 'download']);
            Route::get('error-logs/raw', [\App\Http\Controllers\Api\AdminErrorLogController::class, 'raw']);
            Route::get('error-logs/{errorLog}', [\App\Http\Controllers\Api\AdminErrorLogController::class, 'show'])->whereNumber('errorLog');

            // Contracts
            Route::get('contracts/expiring-soon', [ContractController::class, 'expiringSoon']);
            // Pengingat kontrak (fitur 20 fase 2)
            Route::get('contracts/attention', [ContractController::class, 'attention']);
            Route::put('contracts/{contract}/followup', [ContractController::class, 'followup']);
            Route::apiResource('contracts', ContractController::class);

            // Engineers
            Route::get('engineers/candidates', [EngineerController::class, 'candidates']);
            Route::apiResource('engineers', EngineerController::class);

            // Internal setup
            Route::post('team-groups/assign', [TeamManagementController::class, 'assignUserToTeam']);
            Route::post('users/{user}/role', [UserRoleController::class, 'setEngineerRole']);

            // Announcements (Admin CRUD)
            Route::apiResource('announcements', AdminAnnouncementController::class);

            // User Article Reviewer Assignments (Admin)
            Route::apiResource('user-article-reviewers', AdminUserArticleReviewerController::class)
                ->only(['index', 'store', 'update', 'destroy']);

            // User Article Access (Admin)
            Route::get('user-article-access', [AdminUserArticleAccessController::class, 'index']);
            Route::post('user-article-access', [AdminUserArticleAccessController::class, 'upsert']);
        });

    /**
     * =========================
     * ENGINEER MODULE (non-admin)
     * Akses: viriyastaff, superadmin
     * =========================
     */
    Route::middleware(['master_role:viriyastaff,superadmin'])->group(function () {
        Route::patch('tickets/{ticket}/status', [TicketStatusController::class, 'update']);
        Route::patch('tickets/{ticket}/close', [TicketCloseController::class, 'close']);
        Route::put('tickets/{ticket}/work-hours', [TicketWorkHoursController::class, 'update']);
        Route::delete('tickets/{ticket}/work-hours', [TicketWorkHoursController::class, 'destroy']);

        // Export PDF (fitur 6): report daftar tiket per organisasi + satu tiket.
        // Customer tidak boleh; staf dibatasi aturan lihat (TicketVisibilityService).
        Route::get('tickets/report-pdf', [TicketPdfController::class, 'report']);
        Route::get('tickets/{ticket}/pdf', [TicketPdfController::class, 'ticket'])->whereNumber('ticket');

        // Asisten AI (G4 fitur 23): halaman staf "Percakapan Asisten".
        Route::get('assistant-conversations', [\App\Http\Controllers\Api\AssistantConversationController::class, 'index']);
        Route::get('assistant-conversations/{id}', [\App\Http\Controllers\Api\AssistantConversationController::class, 'show'])
            ->whereNumber('id');

        // Topik masalah terbanyak (G4 fitur 25): staf sesuai organisasi tim, superadmin semua.
        Route::get('ai-topics', [\App\Http\Controllers\Api\AiTopicController::class, 'index']);
        Route::post('ai-topics/{id}/article', [\App\Http\Controllers\Api\AiTopicController::class, 'article'])->whereNumber('id');

        // Draf balasan + ringkasan tiket (G4 fitur 24, 26): staf, hanya saat diklik.
        Route::get('tickets/{ticket}/ai', [\App\Http\Controllers\Api\TicketAiController::class, 'show'])->whereNumber('ticket');
        Route::post('tickets/{ticket}/ai/draft', [\App\Http\Controllers\Api\TicketAiController::class, 'draft'])->whereNumber('ticket');
        Route::post('tickets/{ticket}/ai/summary', [\App\Http\Controllers\Api\TicketAiController::class, 'summary'])->whereNumber('ticket');

        // Asisten AI (G4 fitur 23): catatan "Sebelum tiket dibuat", khusus staf.
        Route::get('tickets/{ticket}/assistant-conversation', \App\Http\Controllers\Api\TicketAssistantConversationController::class)
            ->whereNumber('ticket');

        // Dokumen sumber AI (G4 fitur 27): staf melihat dokumen timnya; superadmin +
        // Team Lead mengelola (dicek di controller lewat AiDocumentAccess).
        Route::prefix('ai-documents')->controller(\App\Http\Controllers\Api\AiDocumentController::class)->group(function () {
            Route::get('/', 'index');
            Route::get('options', 'options');
            Route::post('/', 'store');
            Route::get('{id}', 'show')->whereNumber('id');
            Route::post('{id}/versions', 'replace')->whereNumber('id');
            Route::post('{id}/retry', 'retry')->whereNumber('id');
            Route::delete('{id}', 'destroy')->whereNumber('id');
        });
    });

    /**
     * =========================
     * SHARED: Attachments + Comments
     * Akses: custstaff, viriyastaff, superadmin
     * =========================
     */
    Route::middleware(['master_role:custstaff,viriyastaff,superadmin'])->group(function () {
        Route::get('tickets/{ticket}/attachments', [TicketAttachmentController::class, 'index'])
            ->name('tickets.attachments.index');

        Route::post('tickets/{ticket}/attachments', [TicketAttachmentController::class, 'store'])
            ->name('tickets.attachments.store');

        Route::get('tickets/{ticket}/attachments/{attachment}/download', [TicketAttachmentController::class, 'download'])
            ->name('tickets.attachments.download');

        Route::get('tickets/{ticket}/comments', [TicketCommentController::class, 'index']);
        Route::post('tickets/{ticket}/comments', [TicketCommentController::class, 'store']);

        // Lampiran sementara (fitur 8 Persentase upload): diunggah saat dipilih,
        // ditautkan saat Kirim lewat upload_ids[].
        Route::post('uploads', [PendingUploadController::class, 'store'])->middleware('throttle:60,1');
        Route::delete('uploads/{id}', [PendingUploadController::class, 'destroy'])->whereNumber('id');

        // Sisipkan artikel KB (fitur 21): baca artikel yang disisipkan di tiket ini
        Route::get('tickets/{ticket}/articles/{article}', [\App\Http\Controllers\Api\TicketArticleController::class, 'show'])->whereNumber('article');
    });
});

/**
 * fallback login route name
 */
Route::get('/login', fn () => response()->json(['message' => \App\Exceptions\FriendlyApiErrors::UNAUTHENTICATED], 401))
    ->name('login');