<?php

namespace Tests\Feature\Ai;

use App\Services\Ai\AiBusy;
use App\Services\Ai\AiSlots;
use Illuminate\Support\Facades\Cache;
use RuntimeException;
use Tests\TestCase;

/** G4 tahap 1 Task 3: paling banyak 2 permintaan AI bersamaan dari Kosalla. */
class AiSlotsTest extends TestCase
{
    public function test_runs_callback_and_releases_slot(): void
    {
        $slots = app(AiSlots::class);

        $this->assertSame(1, $slots->run(fn () => 1, 0));
        $this->assertSame(2, $slots->run(fn () => 2, 0));
        $this->assertTrue(Cache::lock('ai-slot-0', 10)->get(), 'slot 0 harus bebas setelah run');
    }

    public function test_second_concurrent_request_takes_the_other_slot(): void
    {
        $held = Cache::lock('ai-slot-0', 60);
        $held->get();

        $this->assertSame('ok', app(AiSlots::class)->run(fn () => 'ok', 0));
        $held->release();
    }

    public function test_throws_busy_when_both_slots_taken(): void
    {
        Cache::lock('ai-slot-0', 60)->get();
        Cache::lock('ai-slot-1', 60)->get();

        $this->expectException(AiBusy::class);
        app(AiSlots::class)->run(fn () => 1, 0);
    }

    public function test_releases_slot_when_callback_throws(): void
    {
        $slots = app(AiSlots::class);
        try {
            $slots->run(fn () => throw new RuntimeException('gagal'), 0);
            $this->fail('harus melempar');
        } catch (RuntimeException $e) {
            $this->assertSame('gagal', $e->getMessage());
        }

        $this->assertTrue(Cache::lock('ai-slot-0', 10)->get(), 'slot harus dilepas walau callback gagal');
    }
}
