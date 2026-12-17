<?php

namespace App\Services;

use App\Models\Organization;
use App\Models\Ticket;
use App\Models\User;
use Illuminate\Support\Collection;

/**
 * Tentukan penerima notifikasi tiket berdasarkan arsitektur
 * organisation_attach_teams: penerima = member aktif dari semua tim yang
 * di-attach ke organisasi tiket. Bila organisasi belum meng-attach tim apa pun
 * (atau timnya tanpa member aktif), fallback ke seluruh viriyastaff.
 *
 * KEAMANAN MULTI-TENANT: anggota team bisa lintas-organisasi (team di-attach ke
 * banyak org). Maka penerima difilter di application layer — seorang user sah
 * menerima HANYA jika internal vendor (master_role 1/2) ATAU org-nya sama dengan
 * org tiket. Mencegah custstaff org lain menerima tiket org berbeda.
 *
 * Dipakai oleh titik dispatch create/close/comment agar tak ada duplikasi.
 */
class NotificationRecipientService
{
    /**
     * Apakah $user sah menerima notifikasi tiket milik $organizationId?
     * Internal vendor (superadmin/viriyastaff = role 1/2) selalu sah;
     * selain itu hanya bila organisasi user sama dengan organisasi tiket.
     */
    public function mayReceive(User $user, int $organizationId): bool
    {
        // Nonaktifkan akun (fitur 17): akun nonaktif tidak pernah menerima.
        if (!$user->isActive()) {
            return false;
        }

        $role = (int) $user->master_role_id;
        if ($role === 1 || $role === 2) {
            return true;
        }
        return (int) $user->organization_id === $organizationId;
    }

    /**
     * Penerima gabungan untuk notifikasi tiket.
     *
     * @param  bool  $includeOrganizationUsers  true (default) → SEMUA user satu
     *   organisasi dengan tiket ikut menerima (broadcast org). false → hanya
     *   internal handler/vendor dari team (dipakai untuk komentar internal).
     * @return Collection<int, User>
     */
    public function getRecipientsForTicket(Ticket $ticket, bool $includeOrganizationUsers = true): Collection
    {
        if ($ticket->is_internal) {
            // Tiket internal: penangan (PIC/Lead/tim tujuan) + pelapor; tidak ke
            // CEO atau seluruh user organisasi Viriya.
            return $this->internalRecipients($ticket)
                ->push(User::find($ticket->created_by))
                ->filter(fn ($u) => $u && !empty($u->email) && $u->isActive())
                ->unique('id')
                ->values();
        }

        $team = $this->getTeamRecipientsForTicket($ticket)->merge($this->ceos());

        if (!$includeOrganizationUsers) {
            return $team->filter(fn ($u) => $u && $u->isActive())->unique('id')->values();
        }

        // Broadcast org: semua user satu organisasi + internal handler/vendor tim.
        // Multi-tenant aman: org users sudah difilter organization_id = org tiket;
        // team users sudah lolos mayReceive() (role 1/2 lintas-org, selain itu se-org).
        return $team
            ->merge($this->getOrganizationUsers($ticket))
            ->filter(fn ($u) => $u && !empty($u->email) && $u->isActive())
            ->unique('id')
            ->values();
    }

    /**
     * Penerima email TIKET BARU (paket penugasan, fitur 9):
     * - sisi customer tidak berubah: semua user organisasi tiket + pembuat;
     * - sisi Viriya: hanya PIC; tiket menunggu PIC → Team Lead aktif divisi
     *   (divisi tanpa Team Lead aktif → perilaku lama); tiket tanpa divisi →
     *   perilaku lama (anggota tim yang di-attach ke org).
     *
     * @return Collection<int, User>
     */
    public function newTicketRecipients(Ticket $ticket, User $creator): Collection
    {
        if ($ticket->is_internal) {
            return $this->internalRecipients($ticket)->push($creator)
                ->filter(fn ($u) => $u && !empty($u->email) && $u->isActive())
                ->unique('id')
                ->values();
        }

        $pmId = $ticket->project_id && !$ticket->team_group_id && !$ticket->assigned_to
            ? \App\Models\Project::whereKey($ticket->project_id)->value('pm_user_id')
            : null;

        if ($ticket->assigned_to) {
            $staff = User::whereKey($ticket->assigned_to)->get();
        } elseif ($pmId) {
            // Routing via PM (fitur 12): tiket di antrean PM → sisi Viriya cukup PM.
            $staff = User::whereKey($pmId)->get();
        } elseif ($ticket->team_group_id) {
            $staff = $this->divisionLeads((int) $ticket->team_group_id, (int) $ticket->organization_id);
            if ($staff->isEmpty()) {
                // Divisi tanpa Team Lead aktif → perilaku lama, supaya tetap
                // ada staf yang tahu tiket ini.
                $staff = $this->getTeamRecipientsForTicket($ticket);
            }
        } else {
            $staff = $this->getTeamRecipientsForTicket($ticket);
        }

        return $staff
            ->merge($this->ceos())
            ->merge($this->getOrganizationUsers($ticket))
            ->push($creator)
            ->filter(fn ($u) => $u && !empty($u->email) && $u->isActive())
            ->unique('id')
            ->values();
    }

    /**
     * CEO (fitur 15): menerima email tiket semua organisasi seperti engineer.
     *
     * @return Collection<int, User>
     */
    /**
     * Tiket internal (ke tim tujuan / RND): sisi penanganan = PIC; tanpa PIC →
     * Team Lead aktif tim tujuan; tanpa Team Lead → anggota aktif tim tujuan.
     * TIDAK pernah ke CEO atau ke seluruh user organisasi Viriya.
     *
     * @return Collection<int, User>
     */
    public function internalRecipients(Ticket $ticket): Collection
    {
        if ($ticket->assigned_to) {
            return User::whereKey($ticket->assigned_to)->get();
        }
        $teamId = (int) $ticket->team_group_id;
        $leads = User::whereHas('teamGroups', fn ($q) => $q->where('team_groups.id', $teamId)
            ->where('team_group_user.role', 'team-lead')
            ->where('team_group_user.is_active', true))->get();
        if ($leads->isNotEmpty()) {
            return $leads;
        }

        return User::whereHas('teamGroups', fn ($q) => $q->where('team_groups.id', $teamId)
            ->where('team_group_user.is_active', true))->get();
    }

    public function ceos(): Collection
    {
        return User::where('master_role_id', 2)->where('is_ceo', true)->active()->get();
    }

    /**
     * Team Lead aktif sebuah divisi yang sah menerima notifikasi tiket org ini.
     *
     * @return Collection<int, User>
     */
    public function divisionLeads(int $teamGroupId, int $organizationId): Collection
    {
        return User::whereHas('teamGroups', function ($q) use ($teamGroupId) {
            $q->where('team_groups.id', $teamGroupId)
                ->where('team_group_user.role', 'team-lead')
                ->where('team_group_user.is_active', true);
        })
            ->get()
            ->filter(fn ($u) => $this->mayReceive($u, $organizationId))
            ->values();
    }

    /**
     * Revisi B1: label ketidaktersediaan PIC tiket saat ini ("Cuti s.d. 18 Des"),
     * atau null bila tiket tanpa PIC / PIC tersedia.
     */
    public function picAwayLabel(Ticket $ticket, ?\Carbon\CarbonInterface $at = null): ?string
    {
        if (!$ticket->assigned_to) {
            return null;
        }
        $away = app(\App\Services\Assignment\AvailabilityChecker::class)
            ->unavailable([(int) $ticket->assigned_to], $at ?? now());

        return $away[(int) $ticket->assigned_to] ?? null;
    }

    /**
     * Revisi B1: Team Lead divisi tiket yang ikut diberi tahu balasan customer
     * selama PIC tidak tersedia. Kosong bila PIC tersedia atau tiket tanpa divisi.
     *
     * @return Collection<int, User>
     */
    public function leadsWhenPicAway(Ticket $ticket, ?\Carbon\CarbonInterface $at = null): Collection
    {
        if (!$ticket->team_group_id || $this->picAwayLabel($ticket, $at) === null) {
            return collect();
        }

        return $this->divisionLeads((int) $ticket->team_group_id, (int) $ticket->organization_id);
    }

    /**
     * Penerima berbasis team (organisation_attach_teams) — perilaku lama.
     * = anggota AKTIF semua tim yang di-attach ke org tiket, difilter
     * mayReceive(). Fallback ke seluruh viriyastaff bila org tanpa tim/anggota.
     *
     * @return Collection<int, User>
     */
    public function getTeamRecipientsForTicket(Ticket $ticket): Collection
    {
        $orgId = (int) $ticket->organization_id;

        $teams = Organization::find($orgId)
            ?->teamGroups()
            ->where('team_groups.is_active', true)
            ->get();

        if ($teams && $teams->isNotEmpty()) {
            $teamIds = $teams->pluck('id')->all();

            // Satu query menggantikan flatMap per-tim (hindari N+1).
            // Penerima = user yang merupakan anggota AKTIF (pivot is_active=true)
            // dari minimal satu tim dalam set — setara hasil flatMap+unique lama.
            $recipients = User::whereHas('teamGroups', function ($q) use ($teamIds) {
                $q->whereIn('team_groups.id', $teamIds)
                    ->where('team_group_user.is_active', true);
            })
                ->get()
                // Filter keamanan multi-tenant (app-layer) — tidak diubah.
                ->filter(fn ($u) => $u && $this->mayReceive($u, $orgId))
                ->unique('id')
                ->values();

            if ($recipients->isNotEmpty()) {
                return $recipients;
            }
        }

        // Fallback: org belum attach tim → kirim ke semua viriyastaff (vendor).
        return User::where('master_role_id', 2)->active()->get();
    }

    /**
     * Semua user yang berada di organisasi tiket dan punya email valid.
     * Sumber kebenaran keanggotaan organisasi = users.organization_id
     * (BUKAN team_group_user). Menjamin BNI-ticket → hanya user BNI.
     *
     * @return Collection<int, User>
     */
    public function getOrganizationUsers(Ticket $ticket): Collection
    {
        $orgId = (int) $ticket->organization_id;

        return User::query()
            ->where('organization_id', $orgId)
            ->active()
            ->whereNotNull('email')
            ->where('email', '!=', '')
            ->get();
    }

    /**
     * Logging seragam sebelum Notification::send. Tidak memuat password/token/
     * secret atau body panjang — hanya metadata & daftar penerima.
     */
    public function logDispatch(string $notificationClass, Ticket $ticket, Collection $recipients, string $source): void
    {
        \Log::info('[TicketNotif] dispatch', [
            'notification'     => class_basename($notificationClass),
            'ticket_id'        => $ticket->id,
            'ticket_number'    => $ticket->ticket_number,
            'organization_id'  => (int) $ticket->organization_id,
            'recipient_ids'    => $recipients->pluck('id')->values()->all(),
            'recipient_emails' => $recipients->pluck('email')->values()->all(),
            'source'           => $source,
        ]);
    }
}
