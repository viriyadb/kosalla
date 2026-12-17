<?php

namespace App\Services\Ai\Fake;

use App\Services\Ai\AiUnavailable;
use App\Services\Ai\Contracts\DocumentReader;

/** Pembaca dokumen palsu: mengembalikan $pages yang disetel test. */
class FakeDocumentReader implements DocumentReader
{
    /** @var list<array{page:int,text:string}> */
    public array $pages = [['page' => 1, 'text' => 'Isi contoh dokumen dari pembaca palsu.']];

    public bool $fail = false;

    public function read(string $absolutePath, string $originalName): array
    {
        if ($this->fail) {
            throw new AiUnavailable('Pembaca dokumen palsu disetel gagal.');
        }

        return $this->pages;
    }
}
