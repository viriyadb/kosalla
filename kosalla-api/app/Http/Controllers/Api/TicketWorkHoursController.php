<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Ticket;
use App\Services\TicketWorkHoursService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Carbon;

/** Jam pengerjaan tiket (role dijaga middleware master_role:viriyastaff,superadmin). */
class TicketWorkHoursController extends Controller
{
    private const TZ = 'Asia/Jakarta';

    public function __construct(private TicketWorkHoursService $workHours) {}

    // PUT /api/tickets/{ticket}/work-hours
    public function update(Request $request, Ticket $ticket): JsonResponse
    {
        // Izin dulu, baru isian: yang tidak berhak tidak perlu tahu isiannya salah.
        if ($blocked = $this->workHours->blockedReason($request->user(), $ticket)) {
            return response()->json(['message' => $blocked['message']], $blocked['status']);
        }

        $today = Carbon::now(self::TZ)->toDateString();
        $max = TicketWorkHoursService::MAX_MINUTES;
        $data = $request->validate([
            // "integer" bawaan menerima true dan "1.0"; di sini hanya bilangan bulat sungguhan.
            'minutes'   => ['bail', 'required', function (string $attribute, mixed $value, \Closure $fail) {
                if (!is_int($value) && !(is_string($value) && ctype_digit($value))) {
                    $fail('Lama pengerjaan harus berupa angka menit.');
                }
            }, 'integer', 'min:1', "max:{$max}"],
            'work_date' => ['nullable', 'date_format:Y-m-d', "before_or_equal:{$today}"],
            'note'      => ['nullable', 'string', 'max:500'],
        ], [
            'minutes.required'          => 'Isi lama pengerjaan.',
            'minutes.integer'           => 'Lama pengerjaan harus berupa angka menit.',
            'minutes.min'               => 'Lama pengerjaan paling sedikit 1 menit.',
            'minutes.max'               => 'Lama pengerjaan paling banyak ' . TicketWorkHoursService::label($max) . '.',
            'work_date.date_format'     => 'Format tanggal tidak dikenal.',
            'work_date.before_or_equal' => 'Tanggal dikerjakan tidak boleh setelah hari ini.',
            'note.max'                  => 'Catatan paling banyak 500 huruf.',
        ]);

        return $this->respond('Jam pengerjaan disimpan.', fn () => $this->workHours->set(
            $ticket,
            $request->user(),
            (int) $data['minutes'],
            $data['work_date'] ?? null,
            $data['note'] ?? null,
        ));
    }

    // DELETE /api/tickets/{ticket}/work-hours
    public function destroy(Request $request, Ticket $ticket): JsonResponse
    {
        return $this->respond('Jam pengerjaan dihapus.', fn () => $this->workHours->clear($ticket, $request->user()));
    }

    /** @param  callable():Ticket  $action */
    private function respond(string $message, callable $action): JsonResponse
    {
        try {
            $ticket = $action();
        } catch (\DomainException $e) {
            return response()->json(['message' => $e->getMessage()], $e->getCode());
        }

        return response()->json([
            'ok'      => true,
            'message' => $message,
            'data'    => ['work' => $this->workHours->payload($ticket)],
        ]);
    }
}
