<?php

namespace App\Services\Ai;

use App\Models\AiTopic;
use App\Models\User;
use App\Services\TicketVisibilityService;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Support\Collection;

/**
 * Topik masalah yang boleh dilihat user (G4 §4.4): rekap terakhir, hanya organisasi
 * yang terlihat (§3.2) dan yang AI-nya masih nyala. Baris per organisasi dengan
 * produk + label sama digabung, jumlahnya ditambah.
 */
class TopicQuery
{
    public function __construct(private TicketVisibilityService $visibility) {}

    /** @return array{recap_date:?string, topics:list<array<string,mixed>>} */
    public function visible(User $user, int $limit = 50): array
    {
        $date = $this->base($user)->max('recap_date');
        if ($date === null) {
            return ['recap_date' => null, 'topics' => []];
        }
        $date = substr((string) $date, 0, 10);

        $groups = $this->base($user)->whereDate('recap_date', $date)
            ->with('product:id,name')
            ->orderBy('id')
            ->get()
            ->groupBy(fn (AiTopic $t) => self::key($t));

        $topics = $groups->map(function (Collection $rows) use ($user) {
            $first = $rows->first();
            $articleId = $rows->pluck('user_article_id')->filter()->first();

            return [
                'id' => $first->id,
                'label' => $first->label,
                'product' => $first->product ? ['id' => $first->product->id, 'name' => $first->product->name] : null,
                'approx_count' => (int) $rows->sum('approx_count'),
                'user_article_id' => $articleId,
                'can_create_article' => (bool) $user->can_create && $first->master_product_id !== null && $articleId === null,
            ];
        })
            ->sort(fn ($a, $b) => [$b['approx_count'], $a['label']] <=> [$a['approx_count'], $b['label']])
            ->take(max(1, min(50, $limit)))
            ->values()
            ->all();

        return ['recap_date' => $date, 'topics' => $topics];
    }

    /**
     * Baris-baris yang digabung dengan topik $topicId dan terlihat user (kosong = tidak ada / tidak boleh).
     *
     * @return Collection<int,AiTopic>
     */
    public function groupRows(User $user, int $topicId): Collection
    {
        $topic = $this->base($user)->find($topicId);
        if ($topic === null) {
            return collect();
        }

        return $this->base($user)
            ->whereDate('recap_date', $topic->recap_date->toDateString())
            ->when($topic->master_product_id === null,
                fn (Builder $q) => $q->whereNull('master_product_id'),
                fn (Builder $q) => $q->where('master_product_id', $topic->master_product_id))
            ->orderBy('id')
            ->get()
            ->filter(fn (AiTopic $t) => self::key($t) === self::key($topic))
            ->values();
    }

    /** @return Builder<AiTopic> */
    private function base(User $user): Builder
    {
        $orgIds = $this->visibility->visibleOrganizationIds($user);

        return AiTopic::query()
            ->whereHas('organization', fn (Builder $q) => $q->where('ai_enabled', true))
            ->when($orgIds !== null, fn (Builder $q) => $q->whereIn('organization_id', $orgIds->all()));
    }

    private static function key(AiTopic $t): string
    {
        return ($t->master_product_id ?? '') . '|' . mb_strtolower(trim($t->label));
    }
}
