<?php

namespace App\Http\Requests\Ticket;

use App\Services\Assignment\TicketAssignmentService;
use Illuminate\Foundation\Http\FormRequest;

class ChangeTicketPicRequest extends FormRequest
{
    public function authorize(): bool
    {
        return true; // otorisasi Team Lead dicek di controller (application layer)
    }

    public function rules(): array
    {
        // Sengaja TANPA rule `exists:` — keanggotaan divisi dicek di service.
        return [
            'user_id' => ['required', 'integer'],
            'reason'  => ['required', 'string', 'in:' . implode(',', TicketAssignmentService::CHANGE_REASONS)],
            'note'    => ['nullable', 'string', 'max:1000', 'required_if:reason,Lainnya'],
        ];
    }

    public function messages(): array
    {
        return [
            'user_id.required' => 'PIC baru wajib dipilih.',
            'reason.required'  => 'Alasan wajib dipilih.',
            'reason.in'        => 'Alasan tidak dikenal.',
            'note.required_if' => 'Catatan wajib diisi kalau alasannya Lainnya.',
            'note.max'         => 'Catatan maksimal 1000 karakter.',
        ];
    }
}
