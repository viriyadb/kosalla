<?php

namespace Tests\Feature\Ticket;

use App\Models\Organization;
use App\Models\Ticket;
use App\Models\TicketAttachment;
use App\Models\TicketComment;
use App\Models\User;
use Tests\Feature\ApiTestCase;

/**
 * Karakterisasi data yang dipakai kartu ringkasan tiket (fitur 1 fase 2).
 * Kartu dihitung di FE dari detail tiket + daftar balasan, jadi jaminan di
 * bawah ini (catatan internal tidak sampai ke customer, ukuran lampiran ada)
 * tidak boleh hilang diam-diam.
 */
class TicketSummaryDataTest extends ApiTestCase
{
    /** @return array{0: Ticket, 1: User, 2: User} */
    private function ticketWithConversation(Organization $org): array
    {
        $customer = $this->userWithRole('custstaff', ['organization_id' => $org->id, 'name' => 'Hendra Gunawan']);
        $staff = $this->userWithRole('viriyastaff', ['name' => 'Andi Pratama']);
        // Paket penugasan G2: staf melihat tiket org yang timnya di-attach.
        $team = \App\Models\TeamGroup::factory()->create(['is_active' => true]);
        $org->teamGroups()->attach($team->id);
        $team->users()->attach($staff->id, ['role' => 'engineer-staff', 'is_active' => true]);

        $ticket = Ticket::factory()->create([
            'organization_id' => $org->id,
            'created_by'      => $customer->id,
        ]);

        $public = TicketComment::factory()->create([
            'ticket_id'   => $ticket->id,
            'user_id'     => $staff->id,
            'body'        => 'Mohon kirim log.',
            'is_internal' => false,
        ]);
        $internal = TicketComment::factory()->create([
            'ticket_id'   => $ticket->id,
            'user_id'     => $staff->id,
            'body'        => 'Cek firewall dulu.',
            'is_internal' => true,
        ]);

        TicketAttachment::factory()->create([
            'ticket_id' => $ticket->id, 'ticket_comment_id' => $public->id,
            'uploaded_by' => $staff->id, 'original_name' => 'panduan.pdf', 'size' => 655360,
        ]);
        TicketAttachment::factory()->create([
            'ticket_id' => $ticket->id, 'ticket_comment_id' => $internal->id,
            'uploaded_by' => $staff->id, 'original_name' => 'rahasia.txt', 'size' => 2048,
        ]);

        return [$ticket, $customer, $staff];
    }

    public function test_custstaff_comments_exclude_internal_notes_and_their_attachments(): void
    {
        $org = Organization::factory()->create();
        [$ticket, $customer] = $this->ticketWithConversation($org);
        \Laravel\Sanctum\Sanctum::actingAs($customer);

        $res = $this->getJson("/api/tickets/{$ticket->id}/comments")->assertOk();

        $comments = $res->json('comments');
        $this->assertCount(1, $comments);
        $this->assertFalse($comments[0]['is_internal']);
        $this->assertSame(['panduan.pdf'], array_column($comments[0]['attachments'], 'original_name'));
        $this->assertStringNotContainsString('rahasia.txt', $res->getContent());
        $this->assertStringNotContainsString('Cek firewall', $res->getContent());
    }

    public function test_staff_comments_include_internal_flag_and_attachment_size(): void
    {
        $org = Organization::factory()->create();
        [$ticket, , $staff] = $this->ticketWithConversation($org);
        \Laravel\Sanctum\Sanctum::actingAs($staff);

        $comments = collect($this->getJson("/api/tickets/{$ticket->id}/comments")->assertOk()->json('comments'));

        $this->assertCount(2, $comments);
        $internal = $comments->firstWhere('is_internal', true);
        $public = $comments->firstWhere('is_internal', false);
        $this->assertNotNull($internal);
        $this->assertSame(2, $internal['user']['master_role_id']);
        $this->assertSame(655360, $public['attachments'][0]['size']);
        $this->assertSame(2048, $internal['attachments'][0]['size']);
    }

    public function test_show_returns_ticket_attachment_sizes_and_creator_name(): void
    {
        $org = Organization::factory()->create();
        [$ticket, $customer] = $this->ticketWithConversation($org);
        TicketAttachment::factory()->create([
            'ticket_id' => $ticket->id, 'ticket_comment_id' => null,
            'uploaded_by' => $customer->id, 'original_name' => 'log-aplikasi.zip', 'size' => 8808038,
        ]);
        \Laravel\Sanctum\Sanctum::actingAs($customer);

        $res = $this->getJson("/api/portal/tickets/{$ticket->id}")->assertOk();

        // Hanya lampiran tiket (bukan lampiran balasan) yang ada di detail tiket.
        $res->assertJsonCount(1, 'data.attachments')
            ->assertJsonPath('data.attachments.0.size', 8808038)
            ->assertJsonPath('data.creator.name', 'Hendra Gunawan');
    }
}
