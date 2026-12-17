<?php

namespace App\Services\Ai;

use App\Models\AiTopic;
use App\Models\Organization;
use App\Services\Ai\Contracts\ChatClient;
use Carbon\CarbonInterface;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;
use Throwable;

/**
 * Rekap topik masalah harian (G4 fitur 25): tiket 7 hari terakhir per organisasi ×
 * produk dikelompokkan AI menjadi ≤ 5 topik. AI hanya melihat nomor urut tiket
 * (bukan id) dan teks yang sudah disensor; label dibersihkan dari nama organisasi
 * dan nama pelapor. Rekap ulang di hari yang sama mengganti baris sebelumnya.
 */
class TopicRecapService
{
    public const DAYS = 7;

    public const MAX_TICKETS = 80;

    public const MAX_TOPICS = 5;

    public const MIN_TICKETS = 2;

    public const LABEL_CHARS = 80;

    public const DESCRIPTION_CHARS = 300;

    public function __construct(
        private ChatClient $chat,
        private AiGate $gate,
        private AiSlots $slots,
        private AiUsage $usage,
    ) {}

    public function recap(?CarbonInterface $today = null): int
    {
        if (!$this->gate->featureOn('topics')) {
            return 0;
        }

        $today = $today ?? now('Asia/Jakarta');
        $since = $today->copy()->subDays(self::DAYS);
        $written = 0;

        foreach (Organization::query()->where('ai_enabled', true)->get(['id', 'name']) as $org) {
            $tickets = DB::table('tickets as t')
                ->leftJoin('inventory_items as i', 'i.id', '=', 't.inventory_item_id')
                ->leftJoin('users as u', 'u.id', '=', 't.created_by')
                ->where('t.organization_id', $org->id)
                ->where('t.created_at', '>=', $since)
                ->orderByDesc('t.created_at')->orderByDesc('t.id')
                ->get(['t.id', 't.subject', 't.description_html', 'i.master_product_id', 'u.name as reporter']);

            foreach ($tickets->groupBy(fn ($t) => (string) ($t->master_product_id ?? '')) as $productKey => $group) {
                if ($group->count() < self::MIN_TICKETS) {
                    continue;
                }
                try {
                    $written += $this->recapGroup($today->toDateString(), $org, $productKey === '' ? null : (int) $productKey, $group);
                } catch (Throwable $e) {
                    Log::warning('Rekap topik gagal untuk satu kelompok', [
                        'organization_id' => $org->id, 'master_product_id' => $productKey, 'error' => $e->getMessage(),
                    ]);
                }
            }
        }

        return $written;
    }

    private function recapGroup(string $date, Organization $org, ?int $productId, Collection $group): int
    {
        $tickets = $group->take(self::MAX_TICKETS)->values();
        $lines = $tickets->map(fn ($t, $i) => ($i + 1) . '. ' . self::plain((string) $t->subject)
            . ' — ' . mb_substr(self::plain((string) $t->description_html), 0, self::DESCRIPTION_CHARS));

        $raw = $this->slots->run(fn () => $this->chat->complete([
            ['role' => 'system', 'content' => AssistantPrompts::TOPICS],
            ['role' => 'user', 'content' => "<tiket>\n" . $lines->implode("\n") . "\n</tiket>"],
        ], ['json' => self::schema()]), (int) config('ai.slot_wait_seconds', 10));

        $data = json_decode($raw, true);
        if (!is_array($data) || !is_array($data['topics'] ?? null)) {
            throw new AiUnavailable('Rekap topik AI tidak terbaca.');
        }
        $this->usage->record($org->id, 'topics');

        $names = array_filter([$org->name, ...$tickets->pluck('reporter')->unique()->all()]);
        $used = [];
        $rows = [];
        foreach (array_slice($data['topics'], 0, self::MAX_TOPICS) as $topic) {
            $label = self::cleanLabel((string) ($topic['label'] ?? ''), $names);
            $ids = [];
            foreach ((array) ($topic['nomor'] ?? []) as $n) {
                $n = (int) $n;
                if ($n >= 1 && $n <= $tickets->count() && !isset($used[$n])) {
                    $used[$n] = true;
                    $ids[] = (int) $tickets[$n - 1]->id;
                }
            }
            if ($label === '' || $ids === []) {
                continue;
            }
            $rows[] = [
                'recap_date' => $date,
                'organization_id' => $org->id,
                'master_product_id' => $productId,
                'label' => $label,
                'approx_count' => count($ids),
                'ticket_ids' => $ids,
            ];
        }

        DB::transaction(function () use ($date, $org, $productId, $rows) {
            AiTopic::query()
                ->whereDate('recap_date', $date)
                ->where('organization_id', $org->id)
                ->when($productId === null, fn ($q) => $q->whereNull('master_product_id'), fn ($q) => $q->where('master_product_id', $productId))
                ->delete();
            foreach ($rows as $row) {
                AiTopic::create($row);
            }
        });

        return count($rows);
    }

    /** Buang nama organisasi/pelapor (tanpa beda huruf), rapikan, maks 80 karakter. */
    private static function cleanLabel(string $label, array $names): string
    {
        foreach ($names as $name) {
            $label = str_ireplace((string) $name, ' ', $label);
        }
        $label = trim(preg_replace('/\s+/u', ' ', $label), " \t\n-–—,:;.");

        return mb_substr($label, 0, self::LABEL_CHARS);
    }

    private static function plain(string $html): string
    {
        $text = html_entity_decode(preg_replace('/<[^>]+>/', ' ', $html), ENT_QUOTES | ENT_HTML5, 'UTF-8');

        return Redactor::redact(AssistantContext::inert(trim(preg_replace('/\s+/u', ' ', $text))));
    }

    private static function schema(): array
    {
        return [
            'type' => 'object',
            'properties' => [
                'topics' => ['type' => 'array', 'items' => [
                    'type' => 'object',
                    'properties' => [
                        'label' => ['type' => 'string'],
                        'nomor' => ['type' => 'array', 'items' => ['type' => 'integer']],
                    ],
                    'required' => ['label', 'nomor'],
                ]],
            ],
            'required' => ['topics'],
        ];
    }
}
