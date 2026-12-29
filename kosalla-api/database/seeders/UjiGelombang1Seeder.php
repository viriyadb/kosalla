<?php

namespace Database\Seeders;

use App\Models\MasterRole;
use Illuminate\Database\Seeder;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;

/**
 * Data contoh untuk uji lokal gelombang 1 (branch uji/gelombang-1 saja, bukan untuk produksi).
 * Aman dijalankan berulang: php artisan db:seed --class=UjiGelombang1Seeder
 *
 * Akun (password semua: Uji12345!):
 *   admin@uji.test     superadmin   org "Viriya (uji)"
 *   staf@uji.test      viriyastaff  org "Viriya (uji)", anggota aktif "Tim Support Uji"
 *   customer@uji.test  custstaff    org "PT Uji Gelombang" (kontrak aktif, produk Oracle Database)
 */
class UjiGelombang1Seeder extends Seeder
{
    public const PASSWORD = 'Uji12345!';

    public function run(): void
    {
        $this->call(MasterRoleSeeder::class);
        $role = fn (string $name) => (int) MasterRole::where('name', $name)->value('id');

        DB::transaction(function () use ($role) {
            $now = now();

            $viriya = $this->upsert('organizations', ['slug' => 'viriya-uji'], [
                'name' => 'Viriya (uji)', 'is_active' => true,
            ]);
            $cust = $this->upsert('organizations', ['slug' => 'pt-uji-gelombang'], [
                'name' => 'PT Uji Gelombang', 'is_active' => true, 'contact_email' => 'customer@uji.test',
            ]);

            $locViriya = $this->upsert('locations', ['organization_id' => $viriya, 'code' => 'VRY-JKT'], [
                'name' => 'Kantor Viriya Jakarta',
            ]);
            $locCust = $this->upsert('locations', ['organization_id' => $cust, 'code' => 'UJI-JKT'], [
                'name' => 'Kantor Pusat PT Uji',
            ]);

            $this->upsert('contracts', ['organization_id' => $cust, 'contract_number' => 'UJI-001'], [
                'start_date' => $now->copy()->subMonth()->toDateString(),
                'end_date' => $now->copy()->addYear()->toDateString(),
                'status' => 'active',
            ]);

            $team = $this->upsert('team_groups', ['code' => 'UJI-SUP'], [
                'name' => 'Tim Support Uji', 'is_active' => true,
            ]);
            $this->upsert('organization_team_groups', ['organization_id' => $cust, 'team_group_id' => $team], []);

            $product = $this->upsert('master_products', ['name' => 'Oracle Database'], [
                'is_active' => true, 'team_group_id' => $team,
            ]);
            $this->upsert('inventory_items', ['organization_id' => $cust, 'name' => 'Oracle Database'], [
                'is_active' => true, 'master_product_id' => $product,
            ]);

            $pw = Hash::make(self::PASSWORD);
            $admin = $this->upsert('users', ['email' => 'admin@uji.test'], [
                'name' => 'Admin Uji', 'password' => $pw, 'master_role_id' => $role('superadmin'),
                'organization_id' => $viriya, 'location_id' => $locViriya, 'email_verified_at' => $now,
                'can_create' => true, 'can_review' => true, 'can_publish' => true,
            ]);
            $staf = $this->upsert('users', ['email' => 'staf@uji.test'], [
                'name' => 'Staf Uji', 'password' => $pw, 'master_role_id' => $role('viriyastaff'),
                'organization_id' => $viriya, 'location_id' => $locViriya, 'email_verified_at' => $now,
            ]);
            $this->upsert('users', ['email' => 'customer@uji.test'], [
                'name' => 'Customer Uji', 'password' => $pw, 'master_role_id' => $role('custstaff'),
                'organization_id' => $cust, 'location_id' => $locCust, 'email_verified_at' => $now,
            ]);

            DB::table('team_group_user')->updateOrInsert(
                ['team_group_id' => $team, 'user_id' => $staf],
                ['is_lead' => true, 'is_active' => true, 'joined_at' => $now, 'created_at' => $now, 'updated_at' => $now],
            );

            $articles = [
                ['oracle-koneksi-terputus', 'Koneksi database Oracle terputus setelah update',
                    '<p>Kalau koneksi ke database terputus setelah update aplikasi, cek listener dan firewall lalu restart service.</p>'],
                ['oracle-backup-gagal', 'Backup Oracle gagal karena disk penuh',
                    '<p>Bersihkan archive log lama, lalu jalankan backup ulang.</p>'],
                ['oracle-reset-password-user', 'Reset password user database',
                    '<p>Gunakan ALTER USER untuk mengganti password user database yang terkunci.</p>'],
            ];
            foreach ($articles as [$slug, $title, $body]) {
                $this->upsert('kb_articles', ['slug' => $slug], [
                    'product_id' => $product, 'title' => $title, 'body_html' => $body,
                    'status' => 'published', 'published_at' => $now,
                    'created_by' => $admin, 'published_by' => $admin,
                ]);
            }
        });
    }

    /** updateOrInsert + kembalikan id baris. */
    private function upsert(string $table, array $keys, array $values): int
    {
        $now = now();
        $exists = DB::table($table)->where($keys)->exists();
        DB::table($table)->updateOrInsert($keys, $values + ['updated_at' => $now] + ($exists ? [] : ['created_at' => $now]));

        return (int) DB::table($table)->where($keys)->value('id');
    }
}
