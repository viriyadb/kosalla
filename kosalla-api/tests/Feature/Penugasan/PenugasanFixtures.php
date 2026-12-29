<?php

namespace Tests\Feature\Penugasan;

use App\Models\Contract;
use App\Models\InventoryItem;
use App\Models\Location;
use App\Models\MasterProduct;
use App\Models\Organization;
use App\Models\TeamGroup;
use App\Models\Ticket;
use App\Models\User;

/**
 * Data uji bersama paket penugasan: organisasi berkontrak, divisi (team group)
 * yang di-attach ke organisasi, anggota divisi, dan produk yang dipegang divisi.
 *
 * Dipakai bersama ApiTestCase (butuh userWithRole()).
 */
trait PenugasanFixtures
{
    /** Organisasi dengan kontrak aktif + satu lokasi. */
    protected function orgWithContract(): array
    {
        $org = Organization::factory()->create();
        $location = Location::factory()->create(['organization_id' => $org->id]);
        Contract::factory()->create([
            'organization_id' => $org->id,
            'status'          => 'active',
            'start_date'      => now()->subDay(),
            'end_date'        => now()->addYear(),
        ]);

        return [$org, $location];
    }

    /** Divisi aktif yang di-attach ke organisasi. */
    protected function division(Organization $org, string $name = 'Divisi Database'): TeamGroup
    {
        $team = TeamGroup::factory()->create(['name' => $name, 'is_active' => true]);
        $org->teamGroups()->attach($team->id);

        return $team;
    }

    /** Anggota divisi (staf Viriya). */
    protected function member(TeamGroup $team, string $role = 'engineer-staff', array $attrs = [], bool $active = true): User
    {
        $user = $this->userWithRole('viriyastaff', $attrs);
        $team->users()->attach($user->id, ['role' => $role, 'is_active' => $active]);

        return $user;
    }

    /** Item inventory milik org yang produknya dipegang $team. */
    protected function productFor(Organization $org, ?TeamGroup $team, string $productName = 'PostgreSQL Enterprise'): InventoryItem
    {
        $product = MasterProduct::factory()->create([
            'name'          => $productName,
            'team_group_id' => $team?->id,
        ]);

        return InventoryItem::factory()->create([
            'organization_id'   => $org->id,
            'master_product_id' => $product->id,
        ]);
    }

    /** Customer (custstaff) org dengan lokasi. */
    protected function customer(Organization $org, Location $location): User
    {
        return $this->userWithRole('custstaff', [
            'organization_id' => $org->id,
            'location_id'     => $location->id,
        ]);
    }

    /** Tiket aktif yang dipegang $user (untuk membentuk beban). */
    protected function activeTicketFor(User $user, array $attrs = []): Ticket
    {
        return Ticket::factory()->create(array_merge([
            'assigned_to' => $user->id,
            'status'      => 'open',
        ], $attrs));
    }

    protected function ticketPayload(InventoryItem $item, array $extra = []): array
    {
        return array_merge([
            'subject'           => 'Query laporan stok lambat',
            'description_html'  => '<p>Lambat setelah migrasi.</p>',
            'inventory_item_id' => $item->id,
            'priority'          => 'high',
        ], $extra);
    }
}
