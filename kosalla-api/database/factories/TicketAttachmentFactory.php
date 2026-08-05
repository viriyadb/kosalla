<?php

namespace Database\Factories;

use Illuminate\Database\Eloquent\Factories\Factory;

/**
 * @extends \Illuminate\Database\Eloquent\Factories\Factory<\App\Models\TicketAttachment>
 */
class TicketAttachmentFactory extends Factory
{
    protected $model = \App\Models\TicketAttachment::class;

    /**
     * Define the model's default state.
     *
     * @return array<string, mixed>
     */
    public function definition(): array
    {
        return [
            'original_name' => $this->faker->word() . '.pdf',
            'path' => $this->faker->filePath(),
            'mime_type' => 'application/pdf',
            'size' => $this->faker->numberBetween(1000, 5000000),
        ];
    }
}
