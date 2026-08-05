<?php

namespace Database\Factories;

use App\Models\TeamGroup;
use Illuminate\Database\Eloquent\Factories\Factory;

class TeamGroupFactory extends Factory
{
    protected $model = TeamGroup::class;

    public function definition(): array
    {
        return [
            'name' => $this->faker->words(2, true),
            'code' => $this->faker->unique()->bothify('TG-####'),
            'is_active' => true,
        ];
    }
}
