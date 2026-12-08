<?php

namespace Tests\Feature\Admin;

use App\Models\ErrorLog;
use App\Models\Organization;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\File;
use Illuminate\Support\Facades\Route;
use Tests\Feature\ApiTestCase;

/** Admin → Log Error: error server + database disimpan 30 hari, dicari per kode, diunduh .txt. */
class ErrorLogTest extends ApiTestCase
{
    protected function setUp(): void
    {
        parent::setUp();
        config(['app.debug' => false]);

        Route::middleware('api')->prefix('api/_uji')->group(function () {
            Route::post('meledak', fn () => throw new \RuntimeException('detail internal'));
            Route::get('duplikat', fn () => DB::transaction(function () {
                Organization::factory()->create(['slug' => 'kembar']);
                Organization::factory()->create(['slug' => 'kembar']);
            }));
            Route::get('hilang', fn () => abort(404));
        });
    }

    public function test_server_and_database_errors_are_recorded_but_not_4xx(): void
    {
        $user = $this->actingAsRole('custstaff');

        $ref = $this->postJson('/api/_uji/meledak', ['subject' => 'x', 'password' => 'rahasia'])->assertStatus(500)->json('ref');
        $this->getJson('/api/_uji/duplikat')->assertStatus(422);
        $this->getJson('/api/_uji/hilang')->assertStatus(404);
        $this->postJson('/api/admin/contracts', [])->assertStatus(403);

        $this->assertSame(2, ErrorLog::count());
        $log = ErrorLog::where('ref', $ref)->firstOrFail();
        $this->assertSame('server', $log->kind);
        $this->assertSame('RuntimeException', $log->class);
        $this->assertStringStartsWith('tests/Feature/Admin/ErrorLogTest.php:', $log->location);
        $this->assertSame('POST /api/_uji/meledak', $log->page);
        $this->assertSame("#{$user->id} {$user->email}", $log->user_label);
        $this->assertSame(['subject', 'password'], $log->fields);
        $this->assertStringNotContainsString('rahasia', json_encode($log->toArray()));
        $this->assertStringContainsString('ErrorLogTest.php', $log->trace);
        $this->assertSame('database', ErrorLog::where('ref', '!=', $ref)->value('kind'));
    }

    public function test_only_superadmin_can_open_the_log(): void
    {
        $this->actingAsRole('viriyastaff');
        $this->getJson('/api/admin/error-logs')->assertForbidden();
    }

    public function test_list_search_by_code_with_stats_and_detail(): void
    {
        Carbon::setTestNow(Carbon::parse('2026-12-08 03:00:00'));
        $a = $this->entry(['ref' => 'K7F2Q9', 'kind' => 'database', 'location' => 'app/Http/Controllers/Api/ContractController.php:36']);
        $this->entry(['ref' => 'Q3WM8D', 'location' => 'app/Services/Bell/BellService.php:81', 'created_at' => now()->subDays(3)]);
        $this->entry(['ref' => 'OLD111', 'location' => 'app/Services/Bell/BellService.php:81', 'created_at' => now()->subDays(20)]);

        $this->actingAsRole('superadmin');
        $res = $this->getJson('/api/admin/error-logs?days=7')->assertOk()
            ->assertJsonPath('stats.today', 1)
            ->assertJsonPath('stats.week', 2)
            ->assertJsonPath('stats.retention_days', 30)
            ->assertJsonPath('meta.total', 2);
        $this->assertSame(['K7F2Q9', 'Q3WM8D'], array_column($res->json('data'), 'ref'));
        $this->assertArrayNotHasKey('trace', $res->json('data.0'));

        $this->getJson('/api/admin/error-logs?days=30&q=k7f2')->assertJsonPath('meta.total', 1)->assertJsonPath('data.0.ref', 'K7F2Q9');
        $this->getJson('/api/admin/error-logs?days=30&kind=server')->assertJsonPath('meta.total', 2);
        $this->getJson('/api/admin/error-logs?days=30')->assertJsonPath('stats.top_file.file', 'BellService.php')->assertJsonPath('stats.top_file.count', 2);

        $this->getJson("/api/admin/error-logs/{$a->id}")->assertOk()
            ->assertJsonPath('data.ref', 'K7F2Q9')
            ->assertJsonPath('data.trace', "#0 app/Http/Controllers/Api/ContractController.php(36)\n#1 vendor/...");
    }

    public function test_download_txt_and_downloads_are_recorded(): void
    {
        $this->entry(['ref' => 'K7F2Q9', 'kind' => 'database', 'location' => 'app/Http/Controllers/Api/ContractController.php:36']);
        $this->entry(['ref' => 'Q3WM8D']);
        $admin = $this->actingAsRole('superadmin');

        $res = $this->get('/api/admin/error-logs/download?days=7&q=K7F2Q9')->assertOk();
        $this->assertStringStartsWith('text/plain', $res->headers->get('content-type'));
        $this->assertStringContainsString('attachment; filename=log-error-', $res->headers->get('content-disposition'));
        $body = $res->streamedContent();
        $this->assertStringContainsString('[K7F2Q9] QueryException di app/Http/Controllers/Api/ContractController.php:36', $body);
        $this->assertStringContainsString("#0 app/Http/Controllers/Api/ContractController.php(36)", $body);
        $this->assertStringNotContainsString('Q3WM8D', $body);

        $this->getJson('/api/admin/error-logs?days=7')
            ->assertJsonPath('downloads.0.user', $admin->name)
            ->assertJsonPath('downloads.0.file', 'log-error-K7F2Q9.txt');
    }

    public function test_raw_log_for_one_date(): void
    {
        $dir = storage_path('framework/testing/logs-' . uniqid());
        File::ensureDirectoryExists($dir);
        File::put("{$dir}/laravel.log", implode("\n", [
            '[2026-12-07 23:59:00] production.ERROR: kemarin',
            '#0 jejak kemarin',
            '[2026-12-08 07:58:32] production.ERROR: [K7F2Q9] QueryException di app/x.php:36',
            '#0 jejak hari ini',
            '[2026-12-09 00:00:01] production.ERROR: besok',
        ]) . "\n");
        config(['logging.channels.single.path' => "{$dir}/laravel.log"]);
        $this->actingAsRole('superadmin');

        $body = $this->get('/api/admin/error-logs/raw?date=2026-12-08')->assertOk()->streamedContent();

        $this->assertSame("[2026-12-08 07:58:32] production.ERROR: [K7F2Q9] QueryException di app/x.php:36\n#0 jejak hari ini\n", $body);
        $this->getJson('/api/admin/error-logs/raw?date=kemarin')->assertStatus(422);
        File::deleteDirectory($dir);
    }

    public function test_entries_older_than_30_days_are_pruned(): void
    {
        $this->entry(['ref' => 'BARU01', 'created_at' => now()->subDays(29)]);
        $this->entry(['ref' => 'LAMA01', 'created_at' => now()->subDays(31)]);

        $this->artisan('errorlog:prune')->assertSuccessful();

        $this->assertSame(['BARU01'], ErrorLog::pluck('ref')->all());
    }

    private function entry(array $attrs): ErrorLog
    {
        $location = $attrs['location'] ?? 'app/Services/Bell/BellService.php:81';
        [$file, $line] = explode(':', $location);

        return ErrorLog::create($attrs + [
            'kind' => 'server',
            'class' => ($attrs['kind'] ?? 'server') === 'database' ? 'QueryException' : 'TypeError',
            'message' => 'pesan teknis',
            'location' => $location,
            'page' => 'POST /api/admin/contracts',
            'user_label' => '#1 admin@uji.test',
            'fields' => ['organization_id'],
            'trace' => "#0 {$file}({$line})\n#1 vendor/...",
            'created_at' => now(),
        ]);
    }
}
