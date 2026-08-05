<?php

namespace Database\Factories;

use Illuminate\Database\Eloquent\Factories\Factory;

/**
 * @extends \Illuminate\Database\Eloquent\Factories\Factory<\App\Models\Ticket>
 */
class TicketFactory extends Factory
{
    protected $model = \App\Models\Ticket::class;

    /**
     * Define the model's default state.
     *
     * @return array<string, mixed>
     */
    public function definition(): array
    {
        return [
            'organization_id' => \App\Models\Organization::factory(),
            'created_by' => \App\Models\User::factory(),
            'subject' => $this->faker->sentence(),
            'ticket_number' => 'TKT-' . $this->faker->unique()->numerify('#####'),
            'status' => 'open',
            'priority' => 'medium',
        ];
    }
}
