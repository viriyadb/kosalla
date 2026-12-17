<?php

namespace App\Models\Scopes;

use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Scope;

/**
 * Tiket internal (ke RND) tidak pernah ikut daftar, angka, laporan, atau
 * email yang membaca tiket lewat Eloquent biasa. Modul Tiket Internal
 * membaca lewat Ticket::internal(); detail {ticket} lewat route binding.
 */
class ExcludeInternalTickets implements Scope
{
    public function apply(Builder $builder, Model $model): void
    {
        $builder->where($model->qualifyColumn('is_internal'), false);
    }
}
