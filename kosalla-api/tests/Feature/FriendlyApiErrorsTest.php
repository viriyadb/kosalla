<?php

namespace Tests\Feature;

use App\Exceptions\FriendlyApiErrors;
use App\Models\Organization;
use App\Models\User;
use Illuminate\Auth\Access\AuthorizationException;
use Illuminate\Http\Exceptions\ThrottleRequestsException;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Route;

/** Pesan error API yang mudah dimengerti: bukan SQL mentah, bukan teks bawaan Inggris. */
class FriendlyApiErrorsTest extends ApiTestCase
{
    protected function setUp(): void
    {
        parent::setUp();

        Route::middleware('api')->prefix('api/_uji')->group(function () {
            // Savepoint: error SQL tidak merusak transaksi test.
            Route::get('duplikat', fn () => DB::transaction(function () {
                Organization::factory()->create(['slug' => 'kembar']);
                Organization::factory()->create(['slug' => 'kembar']);
            }));
            Route::get('relasi', fn () => DB::transaction(fn () => DB::table('contracts')->insert([
                'organization_id' => 999999,
                'contract_number' => 'X-1',
                'start_date' => '2027-01-01',
                'end_date' => '2027-02-01',
            ])));
            Route::get('meledak', fn () => throw new \RuntimeException('detail internal rahasia'));
            Route::get('tolak', fn () => throw new AuthorizationException());
            Route::get('tolak-khusus', fn () => abort(403, 'Hanya Team Lead yang bisa mengganti PIC.'));
            Route::get('kebanyakan', fn () => throw new ThrottleRequestsException());
        });
    }

    public function test_duplicate_value_gets_a_plain_message_not_sql(): void
    {
        $this->getJson('/api/_uji/duplikat')
            ->assertStatus(422)
            ->assertExactJson(['message' => FriendlyApiErrors::DUPLICATE]);
    }

    public function test_foreign_key_violation_gets_a_plain_message(): void
    {
        $this->getJson('/api/_uji/relasi')
            ->assertStatus(409)
            ->assertExactJson(['message' => FriendlyApiErrors::IN_USE]);
    }

    public function test_unexpected_error_hides_details_when_debug_is_off(): void
    {
        config(['app.debug' => false]);

        $this->getJson('/api/_uji/meledak')
            ->assertStatus(500)
            ->assertExactJson(['message' => FriendlyApiErrors::SERVER]);
    }

    public function test_default_english_texts_are_replaced_but_our_own_messages_are_kept(): void
    {
        $this->getJson('/api/_uji/tolak')->assertStatus(403)->assertJsonPath('message', FriendlyApiErrors::FORBIDDEN);
        $this->getJson('/api/_uji/tolak-khusus')->assertStatus(403)->assertJsonPath('message', 'Hanya Team Lead yang bisa mengganti PIC.');
        $this->getJson('/api/_uji/kebanyakan')->assertStatus(429)->assertJsonPath('message', FriendlyApiErrors::THROTTLED);
    }

    public function test_unauthenticated_and_missing_record(): void
    {
        $this->getJson('/api/admin/contracts')->assertStatus(401)->assertJsonPath('message', FriendlyApiErrors::UNAUTHENTICATED);

        $this->actingAsRole('superadmin');
        $this->getJson('/api/admin/contracts/999999')->assertStatus(404)->assertJsonPath('message', FriendlyApiErrors::NOT_FOUND);
    }

    public function test_validation_messages_are_in_indonesian(): void
    {
        $this->actingAsRole('superadmin');

        $this->postJson('/api/admin/contracts', [])
            ->assertStatus(422)
            ->assertJsonPath('message', 'Organisasi wajib diisi. (dan 3 kesalahan lain)')
            ->assertJsonPath('errors.contract_number.0', 'Nomor kontrak wajib diisi.')
            ->assertJsonPath('errors.end_date.0', 'Tanggal akhir wajib diisi.');

        $taken = User::factory()->create();
        $this->postJson('/api/admin/users', ['email' => $taken->email])
            ->assertStatus(422)
            ->assertJsonPath('errors.email.0', 'Email ini sudah dipakai. Gunakan yang lain.');
    }

    public function test_wrong_password_message_is_in_indonesian(): void
    {
        $user = User::factory()->create();

        $this->postJson('/api/auth/login', ['email' => $user->email, 'password' => 'salah-sekali'])
            ->assertStatus(422)
            ->assertJsonPath('message', 'Email atau kata sandi salah.');
    }
}
