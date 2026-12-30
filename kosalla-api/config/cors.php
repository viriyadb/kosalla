<?php

return [
  'paths' => ['api/*', 'sanctum/csrf-cookie'],

  'allowed_methods' => ['*'],

  // Dari env CORS_ALLOWED_ORIGINS (dipisah koma). Kosong/tidak ada -> daftar bawaan.
  'allowed_origins' => (function (): array {
    $origins = array_values(array_filter(
      array_map('trim', explode(',', (string) env('CORS_ALLOWED_ORIGINS', ''))),
      static fn (string $origin): bool => $origin !== '',
    ));

    return $origins !== [] ? $origins : [
      'http://localhost:3000',
      'http://127.0.0.1:3000',
      'https://kosalla.viriyadb.com',
    ];
  })(),

  'allowed_origins_patterns' => [],

  'allowed_headers' => ['*'],

  'exposed_headers' => ['Content-Disposition'], // nama file unduhan PDF (fitur 6)

  // Detik; batas Chrome. Hanya berlaku untuk fetch yang tidak memakai cache: "no-store" (Chrome melewati ingatan preflight untuk itu).
  'max_age' => 7200,

  'supports_credentials' => true,
];
