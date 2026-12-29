<?php

namespace App\Http\Requests\Ticket;

use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

class StoreTicketRequest extends FormRequest
{
    public function authorize(): bool
    {
        return true; // auth dicek via middleware
    }

    public function rules(): array
    {
        return [
            'subject' => ['required', 'string', 'max:200'],

            // ✅ mindmap: description-only (WYSIWYG)
            'description_html' => ['required', 'string'],

            // ✅ sesuai migration alter
            // Hanya produk milik organisasi pelapor.
            'inventory_item_id' => ['nullable', 'integer', Rule::exists('inventory_items', 'id')
                ->where('organization_id', $this->user()?->organization_id)],
            'category' => ['nullable', 'string', 'max:200'],
            'tagging_word' => ['nullable', 'string', 'max:100'],

            'priority' => ['nullable', 'in:low,normal,high'],

            // Handler (Team Lead) — reuse kolom tickets.assigned_to.
            // Sengaja TANPA rule `exists:` (no FK / no query-validate); integritas
            // dijaga di application layer pada PortalTicketController::store.
            'assigned_to' => ['nullable', 'integer'],

            // optional
            'action_number' => ['nullable', 'string', 'max:80'],
            'requested_resolution_date' => ['nullable', 'date'],
            'expected_date' => ['nullable', 'date'],

            'version' => ['nullable', 'string', 'max:100'],
            'build_no' => ['nullable', 'string', 'max:100'],
            'patch_no' => ['nullable', 'string', 'max:100'],
            'module' => ['nullable', 'string', 'max:150'],
            'error_code' => ['nullable', 'string', 'max:100'],

            'severity' => ['nullable', 'string', 'max:50'],
            'project' => ['nullable', 'string', 'max:150'],
            // Routing via PM (fitur 12): proyek aktif organisasi pelapor (dicek di controller).
            'project_id' => ['nullable', 'integer'],
            'customer' => ['nullable', 'string', 'max:150'],

            'complete_ps' => ['nullable', 'boolean'],
            'schedule_comment' => ['nullable', 'string', 'max:255'],

            // Lampiran yang sudah terunggah lebih dulu (fitur 8 Persentase upload).
            // Maks 5 = batas lampiran tiket di TicketAttachmentController.
            // Asisten AI (G4): percakapan sebelum tiket; kepemilikan dicek di controller.
            'assistant_conversation_id' => ['nullable', 'integer'],

            'upload_ids' => ['nullable', 'array', 'max:5'],
            'upload_ids.*' => ['integer', 'distinct'],
        ];
    }

    public function messages(): array
    {
        return [
            'inventory_item_id.exists' => 'Produk tidak ditemukan di organisasi Anda.',
        ];
    }
}
