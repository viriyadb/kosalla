<?php

namespace Tests\Unit;

use App\Services\TicketPdfService as S;
use Carbon\Carbon;
use PHPUnit\Framework\TestCase;

/**
 * Format murni untuk PDF tiket: waktu WIB, durasi, ukuran file, label, nama file.
 */
class TicketPdfServiceFormatTest extends TestCase
{
    public function test_wib_formats_convert_from_utc(): void
    {
        // 02.14 UTC = 09.14 WIB
        $t = Carbon::parse('2026-11-21 02:14:00', 'UTC');

        $this->assertSame('21/11/2026 09.14', S::wibDateTime($t));
        $this->assertSame('21/11/26 09.14', S::wibShort($t));
        $this->assertSame('21 Nov 2026', S::wibDate($t));
        $this->assertSame('—', S::wibDateTime(null));
        $this->assertSame('—', S::wibShort(null));
    }

    public function test_wib_date_crosses_midnight(): void
    {
        // 17.30 UTC 6 Des = 00.30 WIB 7 Des
        $t = Carbon::parse('2026-12-06 17:30:00', 'UTC');

        $this->assertSame('7 Des 2026', S::wibDate($t));
        $this->assertSame('7 Des 2026 00.30 WIB', S::printedAt($t));
    }

    public function test_duration(): void
    {
        $this->assertSame('—', S::duration(null));
        $this->assertSame('0 mnt', S::duration(10));
        $this->assertSame('45 mnt', S::duration(45 * 60));
        $this->assertSame('3 jam 10 mnt', S::duration(3 * 3600 + 10 * 60));
        $this->assertSame('2 hari 3 jam', S::duration(2 * 86400 + 3 * 3600 + 59));
        $this->assertSame('—', S::duration(-5));
    }

    public function test_file_size(): void
    {
        $this->assertSame('512 B', S::fileSize(512));
        $this->assertSame('310 KB', S::fileSize(310 * 1024));
        $this->assertSame('2,4 MB', S::fileSize((int) round(2.4 * 1024 * 1024)));
        $this->assertSame('1,0 GB', S::fileSize(1024 * 1024 * 1024));
        $this->assertSame('0 B', S::fileSize(0));
    }

    public function test_status_and_priority_labels(): void
    {
        $this->assertSame('Open', S::statusLabel('open'));
        $this->assertSame('In Progress', S::statusLabel('in_progress'));
        $this->assertSame('Resolved', S::statusLabel('resolved'));
        $this->assertSame('Closed', S::statusLabel('closed'));
        $this->assertSame('Closed', S::statusLabel('close'));
        $this->assertSame('Semua', S::statusLabel(null));
        $this->assertSame('Pending', S::statusLabel('pending'));

        $this->assertTrue(S::isClosedStatus('closed'));
        $this->assertTrue(S::isClosedStatus('CLOSE'));
        $this->assertFalse(S::isClosedStatus('resolved'));
        $this->assertFalse(S::isClosedStatus(null));

        $this->assertSame('High', S::priorityLabel('high'));
        $this->assertSame('Normal', S::priorityLabel('normal'));
        $this->assertSame('—', S::priorityLabel(null));
    }

    public function test_range_label(): void
    {
        $this->assertSame('Semua tanggal', S::rangeLabel(null, null));
        $this->assertSame('1 Nov 2026 – 30 Nov 2026', S::rangeLabel('2026-11-01', '2026-11-30'));
        $this->assertSame('Sejak 1 Nov 2026', S::rangeLabel('2026-11-01', null));
        $this->assertSame('Sampai 30 Nov 2026', S::rangeLabel(null, '2026-11-30'));
    }

    public function test_report_filename(): void
    {
        $this->assertSame('report-tiket-pt-sinar-logistik-20261101-20261130.pdf', S::reportFilename('PT Sinar Logistik', 12, '2026-11-01', '2026-11-30'));
        $this->assertSame('report-tiket-pt-sinar-logistik-semua.pdf', S::reportFilename('PT Sinar Logistik', 12, null, null));
        $this->assertSame('report-tiket-pt-sinar-logistik-awal-20261130.pdf', S::reportFilename('PT Sinar Logistik', 12, null, '2026-11-30'));
        $this->assertSame('report-tiket-pt-sinar-logistik-20261101-kini.pdf', S::reportFilename('PT Sinar Logistik', 12, '2026-11-01', null));
        $this->assertSame('report-tiket-org-12-semua.pdf', S::reportFilename('***', 12, null, null));
    }

    public function test_ticket_filename(): void
    {
        $this->assertSame('TCK-7-20261121-0012.pdf', S::ticketFilename('TCK-7-20261121-0012', false));
        $this->assertSame('TCK-7-20261121-0012-internal.pdf', S::ticketFilename('TCK-7-20261121-0012', true));
        $this->assertSame('TCK-7-a-b.pdf', S::ticketFilename('TCK-7/a"b', false));
    }

    public function test_limit_message(): void
    {
        $this->assertSame(500, S::REPORT_LIMIT);
        $this->assertSame(
            'Ada 640 tiket, lewat batas PDF 500 tiket per file. Persempit rentang tanggal.',
            S::limitMessage(640, false)
        );
        $this->assertSame(
            'Ada 1.234 tiket, lewat batas PDF 500 tiket per file. Persempit rentang tanggal, atau unduh Excel.',
            S::limitMessage(1234, true)
        );
    }
}
