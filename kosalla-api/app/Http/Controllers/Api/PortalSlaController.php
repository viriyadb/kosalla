<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\SlaSetting;
use App\Models\Ticket;
use App\Services\Sla\SlaReportService;
use App\Services\TicketAccessService;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;

/**
 * SLA dua arah (fitur 18 fase 2).
 *  - GET  /api/portal/sla/settings      (superadmin + CEO)
 *  - PUT  /api/portal/sla/settings      (superadmin)
 *  - GET  /api/portal/sla/assessment    (superadmin + CEO) ?days=30
 *  - GET  /api/portal/sla/overdue       (superadmin + CEO)
 *  - GET  /api/portal/tickets/{id}/sla  (staf yang boleh melihat tiket)
 */
class PortalSlaController extends Controller
{
    public function __construct(private SlaReportService $report) {}

    public function settings(Request $request)
    {
        if (!$this->report->canSee($request->user())) {
            return response()->json(['message' => 'Anda tidak punya akses untuk tindakan ini.'], 403);
        }

        return response()->json(['data' => $this->settingsPayload(SlaSetting::current(), $request)]);
    }

    public function updateSettings(Request $request)
    {
        if ((int) $request->user()->master_role_id !== 1) {
            return response()->json(['message' => 'Anda tidak punya akses untuk tindakan ini.'], 403);
        }

        $data = $request->validate([
            'viriya_value'   => ['required', 'integer', 'min:1', 'max:999'],
            'viriya_unit'    => ['required', Rule::in(SlaSetting::UNITS)],
            'customer_value' => ['required', 'integer', 'min:1', 'max:999'],
            'customer_unit'  => ['required', Rule::in(SlaSetting::UNITS)],
            'business_hours' => ['required', 'boolean'],
            'work_days'      => ['sometimes', 'required', 'array', 'min:1'],
            'work_days.*'    => ['integer', 'between:0,6'],
            'work_start'     => ['sometimes', 'required', 'date_format:H:i'],
            'work_end'       => ['sometimes', 'required', 'date_format:H:i', 'after:work_start'],
            'holidays'       => ['sometimes', 'array', 'max:366'],
            'holidays.*'     => ['date_format:Y-m-d'],
            // Revisi B3: pengingat "Masih kami kerjakan" setelah N hari kerja.
            'hold_reminder_days' => ['sometimes', 'required', 'integer', 'min:1', 'max:10'],
        ], [
            'hold_reminder_days.required' => 'Batas pengingat wajib diisi.',
            'hold_reminder_days.integer' => 'Batas pengingat harus berupa angka bulat.',
            'hold_reminder_days.min' => 'Batas pengingat minimal 1 hari.',
            'hold_reminder_days.max' => 'Batas pengingat maksimal 10 hari.',
            'work_days.required' => 'Pilih minimal satu hari kerja.',
            'work_days.min' => 'Pilih minimal satu hari kerja.',
            'work_days.*.between' => 'Hari kerja tidak dikenal.',
            'work_start.required' => 'Jam mulai wajib diisi.',
            'work_start.date_format' => 'Jam mulai tidak valid (format 08:00).',
            'work_end.required' => 'Jam selesai wajib diisi.',
            'work_end.date_format' => 'Jam selesai tidak valid (format 17:00).',
            'work_end.after' => 'Jam selesai harus setelah jam mulai.',
            'holidays.max' => 'Tanggal libur maksimal 366.',
            'holidays.*.date_format' => 'Tanggal libur tidak valid.',
            'viriya_value.required' => 'Target Viriya wajib diisi.',
            'viriya_value.integer' => 'Target Viriya harus berupa angka bulat.',
            'viriya_value.min' => 'Target minimal 1.',
            'viriya_value.max' => 'Target maksimal 999.',
            'customer_value.required' => 'Target customer wajib diisi.',
            'customer_value.integer' => 'Target customer harus berupa angka bulat.',
            'customer_value.min' => 'Target minimal 1.',
            'customer_value.max' => 'Target maksimal 999.',
            'viriya_unit.in' => 'Satuan harus jam atau hari.',
            'customer_unit.in' => 'Satuan harus jam atau hari.',
        ]);

        if (isset($data['work_days'])) {
            $data['work_days'] = array_values(array_unique(array_map('intval', $data['work_days'])));
            sort($data['work_days']);
        }
        if (isset($data['holidays'])) {
            $data['holidays'] = array_values(array_unique($data['holidays']));
            sort($data['holidays']);
        }

        $set = SlaSetting::query()->orderBy('id')->first() ?? new SlaSetting();
        $before = \App\Models\SlaSettingChange::snapshot($set);
        $set->fill($data + ['updated_by' => $request->user()->id])->save();

        // Revisi B12: satu baris riwayat bila ada yang berubah.
        $changes = \App\Models\SlaSettingChange::describe($before, \App\Models\SlaSettingChange::snapshot($set->fresh()));
        if ($changes !== []) {
            \App\Models\SlaSettingChange::create(['changed_by' => $request->user()->id, 'changes' => $changes]);
        }

        return response()->json(['data' => $this->settingsPayload($set->fresh(), $request)]);
    }

    public function assessment(Request $request)
    {
        if (!$this->report->canSee($request->user())) {
            return response()->json(['message' => 'Anda tidak punya akses untuk tindakan ini.'], 403);
        }
        // days=all: tanpa batas rentang (pilihan "Semua").
        $days = $request->query('days') === 'all' ? null : max(1, min(366, (int) $request->query('days', 30)));

        return response()->json(['data' => $this->report->assessment($days), 'days' => $days]);
    }

    public function overdue(Request $request)
    {
        if (!$this->report->canSee($request->user())) {
            return response()->json(['message' => 'Anda tidak punya akses untuk tindakan ini.'], 403);
        }

        return response()->json(['data' => $this->report->overdue()]);
    }

    public function ticket(Request $request, Ticket $ticket, TicketAccessService $access)
    {
        $user = $request->user();
        if (!$access->isStaff($user) || !$access->canView($user, $ticket)) {
            return response()->json(['message' => 'Anda tidak punya akses untuk tindakan ini.'], 403);
        }
        $set = SlaSetting::current();

        return response()->json(['data' => [
            'turns'   => $this->report->ticketTurns($ticket, $set),
            'targets' => ['viriya' => $set->targetLabel('viriya'), 'customer' => $set->targetLabel('customer')],
            'target_minutes' => ['viriya' => $set->targetMinutes('viriya'), 'customer' => $set->targetMinutes('customer')],
        ]]);
    }

    private function settingsPayload(SlaSetting $set, Request $request): array
    {
        return [
            'viriya_value'   => (int) $set->viriya_value,
            'viriya_unit'    => $set->viriya_unit,
            'customer_value' => (int) $set->customer_value,
            'customer_unit'  => $set->customer_unit,
            'business_hours' => (bool) $set->business_hours,
            'work_days'      => $set->workDays(),
            'work_start'     => $set->work_start ?: '08:00',
            'work_end'       => $set->work_end ?: '17:00',
            'holidays'       => $set->holidayDates(),
            'work_hours_label' => $set->workHoursLabel(),
            'hold_reminder_days' => (int) ($set->hold_reminder_days ?: 1),
            // Revisi B12: siapa terakhir mengubah + 5 perubahan terakhir.
            'updated_by_name' => $set->updated_by ? \App\Models\User::whereKey($set->updated_by)->value('name') : null,
            'history'        => \App\Models\SlaSettingChange::with('changer:id,name')->orderByDesc('id')->limit(5)->get()
                ->map(fn ($c) => [
                    'at'      => $c->created_at?->toISOString(),
                    'by'      => $c->changer?->name,
                    'changes' => array_column($c->changes ?? [], 'label'),
                ])->values()->all(),
            'updated_at'     => $set->updated_at?->toISOString(),
            'can_edit'       => (int) $request->user()->master_role_id === 1,
        ];
    }
}
