<?php

namespace Database\Seeders;

use App\Models\MasterRole;
use Illuminate\Database\Seeder;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;

/**
 * Data contoh uji gabungan G1+G2+G3 (branch uji/gabungan saja, bukan untuk produksi).
 * Menjalankan UjiGelombang1Seeder dulu, lalu menambah:
 *
 * Akun baru (password semua: Uji12345!):
 *   andi@uji.test   viriyastaff  engineer "Tim Support Uji"
 *   dina@uji.test   viriyastaff  engineer "Tim Database Uji"
 *   rina@uji.test   viriyastaff  tanpa tim, PM proyek "Migrasi Data Gudang"
 *   ceo@uji.test    viriyastaff  CEO (lihat dan balas semua tiket)
 *   staf@uji.test   jadi Team Lead "Tim Support Uji"
 *
 * Data: proyek ber-PM, 2 organisasi dengan kontrak habis / segera habis, dan
 * 14 tiket lama (30 hari terakhir) beserta balasan untuk Statistik dan SLA.
 *
 * Aman diulang: php artisan db:seed --class=UjiGabunganSeeder
 */
class UjiGabunganSeeder extends Seeder
{
    public function run(): void
    {
        $this->call(UjiGelombang1Seeder::class);
        $role = fn (string $name) => (int) MasterRole::where('name', $name)->value('id');

        DB::transaction(function () use ($role) {
            $now = now();
            $pw = Hash::make(UjiGelombang1Seeder::PASSWORD);
            $id = fn (string $table, array $where) => (int) DB::table($table)->where($where)->value('id');

            $viriya = $id('organizations', ['slug' => 'viriya-uji']);
            $cust = $id('organizations', ['slug' => 'pt-uji-gelombang']);
            $locViriya = $id('locations', ['organization_id' => $viriya, 'code' => 'VRY-JKT']);
            $support = $id('team_groups', ['code' => 'UJI-SUP']);
            $staf = $id('users', ['email' => 'staf@uji.test']);
            $customer = $id('users', ['email' => 'customer@uji.test']);
            $product = $id('master_products', ['name' => 'Oracle Database']);
            $item = $id('inventory_items', ['organization_id' => $cust, 'name' => 'Oracle Database']);

            // Divisi kedua, juga di-attach ke PT Uji (untuk Distribusi Tiket oleh PM).
            $dbTeam = $this->upsert('team_groups', ['code' => 'UJI-DB'], ['name' => 'Tim Database Uji', 'is_active' => true]);
            $this->upsert('organization_team_groups', ['organization_id' => $cust, 'team_group_id' => $dbTeam], []);

            $user = fn (string $email, string $name, array $extra = []) => $this->upsert('users', ['email' => $email], $extra + [
                'name' => $name, 'password' => $pw, 'master_role_id' => $role('viriyastaff'),
                'organization_id' => $viriya, 'location_id' => $locViriya, 'email_verified_at' => $now,
            ]);
            $andi = $user('andi@uji.test', 'Andi Engineer');
            $dina = $user('dina@uji.test', 'Dina DBA');
            $rina = $user('rina@uji.test', 'Rina PM');
            $user('ceo@uji.test', 'Bambang CEO', ['is_ceo' => true]);

            $member = function (int $team, int $userId, string $r) use ($now) {
                DB::table('team_group_user')->updateOrInsert(
                    ['team_group_id' => $team, 'user_id' => $userId],
                    ['role' => $r, 'is_lead' => $r === 'team-lead', 'is_active' => true, 'joined_at' => $now, 'created_at' => $now, 'updated_at' => $now],
                );
            };
            $member($support, $staf, 'team-lead');
            $member($support, $andi, 'engineer-staff');
            $member($dbTeam, $dina, 'team-lead');

            $project = $this->upsert('projects', ['organization_id' => $cust, 'name' => 'Migrasi Data Gudang'], ['pm_user_id' => $rina, 'is_active' => true]);
            foreach ([$support, $dbTeam] as $t) {
                DB::table('project_team_groups')->insertOrIgnore(['project_id' => $project, 'team_group_id' => $t]);
            }

            // Pengingat kontrak: satu sudah habis, satu habis 20 hari lagi.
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
