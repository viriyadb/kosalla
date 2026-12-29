<?php

namespace App\Support;

/** Pola LIKE/ILIKE dari ketikan pemakai: % dan _ dicari sebagai huruf biasa. */
class Like
{
    public static function contains(string $text): string
    {
        return '%' . str_replace(['\\', '%', '_'], ['\\\\', '\\%', '\\_'], $text) . '%';
    }
}
