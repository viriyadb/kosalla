<?php

namespace Database\Factories;

use App\Models\MasterRole;
use Illuminate\Database\Eloquent\Factories\Factory;

class MasterRoleFactory extends Factory
{
    protected $model = MasterRole::class;

    public function definition(): array
    {
        return [
            'name' => $this->faker->unique()->word(),
        ];
    }
}
