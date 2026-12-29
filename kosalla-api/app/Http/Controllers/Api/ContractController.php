<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Contract;
use Illuminate\Http\Request;

class ContractController extends Controller
{
    public function index()
    {
        return response()->json([
            'data' => Contract::with('organization')
                ->latest()
                ->paginate(50),
        ]);
    }

    /** Pesan form kontrak yang mudah dimengerti Admin (bukan error database). */
    private const MESSAGES = [
        'organization_id.required' => 'Organisasi wajib dipilih.',
        'organization_id.exists' => 'Organisasi tidak ditemukan.',
        'contract_number.required' => 'Nomor kontrak wajib diisi.',
        'contract_number.max' => 'Nomor kontrak maksimal 120 karakter.',
        'contract_number.unique' => 'Nomor kontrak :input sudah dipakai di organisasi ini. Pakai nomor lain.',
        'start_date.required' => 'Tanggal mulai wajib diisi.',
        'start_date.date' => 'Tanggal mulai tidak valid.',
        'start_date.before_or_equal' => 'Tanggal mulai tidak boleh setelah tanggal akhir.',
        'end_date.required' => 'Tanggal akhir wajib diisi.',
        'end_date.date' => 'Tanggal akhir tidak valid.',
        'end_date.after_or_equal' => 'Tanggal akhir tidak boleh sebelum tanggal mulai.',
        'status.in' => 'Status kontrak tidak dikenal.',
        'reminder_days_before_end.integer' => 'Hari pengingat harus berupa angka.',
        'reminder_days_before_end.min' => 'Hari pengingat tidak boleh negatif.',
        'reminder_days_before_end.max' => 'Hari pengingat maksimal 3650 hari.',
    ];

    /** Nomor kontrak unik per organisasi (sesuai indeks unik di database). */
    private function uniqueNumber(int|string|null $orgId, ?Contract $ignore = null)
    {
        $rule = \Illuminate\Validation\Rule::unique('contracts', 'contract_number')->where('organization_id', $orgId);

        return $ignore ? $rule->ignore($ignore->id) : $rule;
    }

    public function store(Request $request)
    {
        $data = $request->validate([
            'organization_id' => ['required', 'exists:organizations,id'],
            'contract_number' => ['required', 'string', 'max:120', $this->uniqueNumber($request->input('organization_id'))],
            'start_date' => ['required', 'date'],
            'end_date' => ['required', 'date', 'after_or_equal:start_date'],
            'status' => ['nullable', 'in:active,expired,terminated'],
            'reminder_days_before_end' => ['nullable', 'integer', 'min:0', 'max:3650'],
            'notes' => ['nullable', 'string'],
        ], self::MESSAGES);

        // default
        $data['status'] = $data['status'] ?? 'active';
        $data['reminder_days_before_end'] = $data['reminder_days_before_end'] ?? 90;

        $contract = Contract::create($data);

        return response()->json([
            'data' => $contract->load('organization'),
        ], 201);
    }

    public function show(Contract $contract)
    {
        return response()->json([
            'data' => $contract->load('organization'),
        ]);
    }

    public function update(Request $request, Contract $contract)
    {
        // Hanya satu tanggal dikirim: bandingkan dengan tanggal lain yang tersimpan.
        $startRules = ['sometimes', 'date'];
        if (! $request->has('end_date')) {
            $startRules[] = 'before_or_equal:'.$contract->end_date->toDateString();
        }
        $endAfter = $request->has('start_date') ? 'start_date' : $contract->start_date->toDateString();

        $data = $request->validate([
            'organization_id' => ['sometimes', 'exists:organizations,id'],
            'contract_number' => ['sometimes', 'string', 'max:120', $this->uniqueNumber($request->input('organization_id', $contract->organization_id), $contract)],
            'start_date' => $startRules,
            'end_date' => ['sometimes', 'date', 'after_or_equal:'.$endAfter],
            'status' => ['sometimes', 'in:active,expired,terminated'],
            'reminder_days_before_end' => ['sometimes', 'integer', 'min:0', 'max:3650'],
            'notes' => ['sometimes', 'nullable', 'string'],
        ], self::MESSAGES);

        $contract->update($data);

        return response()->json([
            'data' => $contract->load('organization'),
        ]);
    }

    public function destroy(Contract $contract)
    {
        $contract->delete();

        return response()->json([
            'message' => 'Contract deleted',
        ]);
    }

    /**
     * GET /api/admin/contracts/attention (fitur 20): kontrak perlu ditindaklanjuti.
     */
    public function attention(\App\Services\ContractAttentionService $svc)
    {
        $rows = $svc->rows();

        return response()->json(['data' => $rows, 'counts' => $svc->counts($rows)]);
    }

    /**
     * PUT /api/admin/contracts/{contract}/followup { status, note? } (fitur 20).
     */
    public function followup(Request $request, Contract $contract)
    {
        $data = $request->validate([
            'status' => ['required', \Illuminate\Validation\Rule::in(array_keys(\App\Services\ContractAttentionService::FOLLOWUPS))],
            'note'   => ['nullable', 'string', 'max:1000', 'required_if:status,other'],
        ], [
            'status.required'  => 'Pilih tindak lanjut.',
            'status.in'        => 'Pilihan tindak lanjut tidak dikenal.',
            'note.required_if' => 'Catatan wajib diisi untuk pilihan Lainnya.',
        ]);

        $contract->forceFill([
            'followup_status' => $data['status'],
            'followup_note'   => isset($data['note']) ? trim($data['note']) : null,
            'followup_at'     => now(),
            'followup_by'     => $request->user()->id,
        ])->save();

        return response()->json(['data' => $contract->fresh()->load('followupBy:id,name')]);
    }

    public function expiringSoon(Request $request)
    {
        $days = (int)($request->query('days', 90));

        $list = Contract::with('organization')
            ->where('status', 'active')
            ->whereDate('end_date', '<=', now()->addDays($days))
            ->orderBy('end_date')
            ->get();

        return response()->json([
            'data' => $list,
        ]);
    }
}
