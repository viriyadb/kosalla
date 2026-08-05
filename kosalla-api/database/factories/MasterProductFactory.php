<?php

namespace Database\Factories;

use App\Models\MasterProduct;
use Illuminate\Database\Eloquent\Factories\Factory;

class MasterProductFactory extends Factory
{
    protected $model = MasterProduct::class;

    public function definition(): array
    {
        return [
            'name' => $this->faker->words(2, true),
            'product_type' => $this->faker->word(),
            'is_active' => true,
        ];
    }
}
