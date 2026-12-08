<?php

namespace Database\Seeders;

use App\Models\MasterRole;
use Illuminate\Database\Seeder;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;

/**
 * Data contoh uji gabungan G1+G2+G3 (branch uji/gabungan saja, bukan untuk produksi).
 * Berdiri sendiri (tidak memanggil UjiGelombang1Seeder), akun bernomor urut.
 *
 * Akun (password semua: Uji12345!):
 *   uji1@uji.test  superadmin                         Admin Viriya
 *   uji2@uji.test  viriyastaff, Team Lead Tim Support  Budi (Team Lead)
 *   uji3@uji.test  viriyastaff, engineer Tim Support   Andi (Engineer)
 *   uji4@uji.test  viriyastaff, Team Lead Tim Database Dina (Team Lead DB)
 *   uji5@uji.test  viriyastaff tanpa tim, PM proyek    Rina (PM)
 *   uji6@uji.test  viriyastaff CEO                     Bambang (CEO)
 *   uji7@uji.test  custstaff PT Uji Gelombang          Hendra (Customer)
 *   uji8@uji.test  custstaff PT Uji Gelombang          Sinta (Customer 2)
 *
 * Data: produk Oracle Database + 3 artikel KB, proyek "Migrasi Data Gudang"
 * (PM uji5, 2 divisi), 2 organisasi kontrak habis / segera habis, 14 tiket lama
 * TCK-UJI-* (30 hari terakhir) beserta balasan untuk Statistik dan SLA.
 *
 * Aman diulang: php artisan db:seed --class=UjiGabunganSeeder
 */
class UjiGabunganSeeder extends Seeder
{
    public const PASSWORD = 'Uji12345!';

    public function run(): void
    {
        $this->call(MasterRoleSeeder::class);
        $role = fn (string $name) => (int) MasterRole::where('name', $name)->value('id');

        DB::transaction(function () use ($role) {
            $now = now();
            $pw = Hash::make(self::PASSWORD);

            // Organisasi, lokasi, kontrak
            $viriya = $this->upsert('organizations', ['slug' => 'viriya-uji'], ['name' => 'Viriya (uji)', 'is_active' => true]);
            $cust = $this->upsert('organizations', ['slug' => 'pt-uji-gelombang'], [
                'name' => 'PT Uji Gelombang', 'is_active' => true, 'contact_email' => 'uji7@uji.test',
            ]);
            $locViriya = $this->upsert('locations', ['organization_id' => $viriya, 'code' => 'VRY-JKT'], ['name' => 'Kantor Viriya Jakarta']);
            $locCust = $this->upsert('locations', ['organization_id' => $cust, 'code' => 'UJI-JKT'], ['name' => 'Kantor Pusat PT Uji']);
            $this->upsert('contracts', ['organization_id' => $cust, 'contract_number' => 'UJI-001'], [
                'start_date' => $now->copy()->subMonth()->toDateString(),
                'end_date' => $now->copy()->addYear()->toDateString(),
                'status' => 'active',
            ]);

            // Divisi (keduanya di-attach ke PT Uji) dan produk
            $support = $this->upsert('team_groups', ['code' => 'UJI-SUP'], ['name' => 'Tim Support Uji', 'is_active' => true]);
            $dbTeam = $this->upsert('team_groups', ['code' => 'UJI-DB'], ['name' => 'Tim Database Uji', 'is_active' => true]);
            foreach ([$support, $dbTeam] as $t) {
                $this->upsert('organization_team_groups', ['organization_id' => $cust, 'team_group_id' => $t], []);
            }
            $product = $this->upsert('master_products', ['name' => 'Oracle Database'], ['is_active' => true, 'team_group_id' => $support]);
            $item = $this->upsert('inventory_items', ['organization_id' => $cust, 'name' => 'Oracle Database'], [
                'is_active' => true, 'master_product_id' => $product,
            ]);

            // Akun bernomor urut
            $staff = fn (array $extra = []) => $extra + [
                'password' => $pw, 'master_role_id' => $role('viriyastaff'),
                'organization_id' => $viriya, 'location_id' => $locViriya, 'email_verified_at' => $now,
            ];
            $admin = $this->upsert('users', ['email' => 'uji1@uji.test'], [
                'name' => 'Admin Viriya', 'password' => $pw, 'master_role_id' => $role('superadmin'),
                'organization_id' => $viriya, 'location_id' => $locViriya, 'email_verified_at' => $now,
                'can_create' => true, 'can_review' => true, 'can_publish' => true,
            ]);
            $lead = $this->upsert('users', ['email' => 'uji2@uji.test'], $staff(['name' => 'Budi (Team Lead)']));
            $andi = $this->upsert('users', ['email' => 'uji3@uji.test'], $staff(['name' => 'Andi (Engineer)']));
            $dina = $this->upsert('users', ['email' => 'uji4@uji.test'], $staff(['name' => 'Dina (Team Lead DB)']));
            $rina = $this->upsert('users', ['email' => 'uji5@uji.test'], $staff(['name' => 'Rina (PM)']));
            $this->upsert('users', ['email' => 'uji6@uji.test'], $staff(['name' => 'Bambang (CEO)', 'is_ceo' => true]));
            $customer = $this->upsert('users', ['email' => 'uji7@uji.test'], [
                'name' => 'Hendra (Customer)', 'password' => $pw, 'master_role_id' => $role('custstaff'),
                'organization_id' => $cust, 'location_id' => $locCust, 'email_verified_at' => $now,
            ]);
            $this->upsert('users', ['email' => 'uji8@uji.test'], [
                'name' => 'Sinta (Customer 2)', 'password' => $pw, 'master_role_id' => $role('custstaff'),
                'organization_id' => $cust, 'location_id' => $locCust, 'email_verified_at' => $now,
            ]);

            $member = function (int $team, int $userId, string $r) use ($now) {
                DB::table('team_group_user')->updateOrInsert(
                    ['team_group_id' => $team, 'user_id' => $userId],
                    ['role' => $r, 'is_lead' => $r === 'team-lead', 'is_active' => true, 'joined_at' => $now, 'created_at' => $now, 'updated_at' => $now],
                );
            };
            $member($support, $lead, 'team-lead');
            $member($support, $andi, 'engineer-staff');
            $member($dbTeam, $dina, 'team-lead');

            // Proyek ber-PM (fitur 12)
            $project = $this->upsert('projects', ['organization_id' => $cust, 'name' => 'Migrasi Data Gudang'], ['pm_user_id' => $rina, 'is_active' => true]);
            foreach ([$support, $dbTeam] as $t) {
                DB::table('project_team_groups')->insertOrIgnore(['project_id' => $project, 'team_group_id' => $t]);
            }

            // Artikel KB terbit (saran KB, sisipkan artikel)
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
                    'status' => 'published', 'published_at' => $now, 'created_by' => $admin, 'published_by' => $admin,
                ]);
            }

            // Pengingat kontrak (fitur 20): satu sudah habis, satu habis 20 hari lagi.
            foreach ([['pt-kontrak-habis', 'PT Kontrak Habis', -10], ['pt-kontrak-segera', 'PT Kontrak Segera', 20]] as [$slug, $name, $days]) {
                $org = $this->upsert('organizations', ['slug' => $slug], ['name' => $name, 'is_active' => true]);
                $this->upsert('contracts', ['organization_id' => $org, 'contract_number' => strtoupper($slug)], [
                    'start_date' => $now->copy()->subYear()->toDateString(),
                    'end_date' => $now->copy()->addDays($days)->toDateString(),
                    'status' => 'active', 'reminder_days_before_end' => 90,
                ]);
            }

            $this->historicTickets($cust, $customer, $andi, $support, $item);
        });
    }

    /** 14 tiket lama untuk Statistik dan SLA (hanya dibuat sekali, nomor TCK-UJI-*). */
    private function historicTickets(int $org, int $customer, int $engineer, int $team, int $item): void
    {
        if (DB::table('tickets')->where('ticket_number', 'like', 'TCK-UJI-%')->exists()) {
            return;
        }
        $base = Carbon::now('Asia/Jakarta')->startOfDay();

        for ($i = 0; $i < 14; $i++) {
            $created = $base->copy()->subDays(28 - 2 * $i)->setTime(9 + $i % 6, 15)->utc();
            $closed = $i % 3 !== 2 && $i < 12 ? $created->copy()->addHours(6 + 5 * $i) : null;
            $ticketId = DB::table('tickets')->insertGetId([
                'organization_id' => $org, 'created_by' => $customer,
                'subject' => ['Koneksi database terputus', 'Backup gagal semalam', 'Query laporan lambat', 'User terkunci'][$i % 4] . ' #' . ($i + 1),
                'description_html' => '<p>Data contoh uji gabungan.</p>',
                'status' => $closed ? 'closed' : 'open', 'priority' => ['high', 'normal', 'low'][$i % 3],
                'ticket_number' => sprintf('TCK-UJI-%04d', $i + 1),
                'inventory_item_id' => $i % 4 === 3 ? null : $item,
                'team_group_id' => $team, 'assigned_to' => $engineer,
                'closed_at' => $closed, 'closed_by' => $closed ? $engineer : null,
                'created_at' => $created, 'updated_at' => $closed ?? $created,
            ]);

            // Balasan staf (cepat atau lambat), lalu customer membalas.
            $reply = $created->copy()->addMinutes([20, 90, 300, 45][$i % 4]);
            $back = $reply->copy()->addHours([2, 30, 80][$i % 3]);
            foreach ([[$engineer, $reply, 'Kami cek dulu, mohon ditunggu.', $i % 4 === 1], [$customer, $back, 'Terima kasih, sudah saya coba.', false]] as [$by, $at, $body, $hold]) {
                if ($closed && $at->greaterThan($closed)) {
                    continue;
                }
                DB::table('ticket_comments')->insert([
                    'ticket_id' => $ticketId, 'user_id' => $by, 'body' => "<p>{$body}</p>",
                    'is_internal' => false, 'sla_hold' => $hold, 'created_at' => $at, 'updated_at' => $at,
                ]);
            }
        }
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
