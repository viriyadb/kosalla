<?php

return [
  'paths' => ['api/*', 'sanctum/csrf-cookie'],

  'allowed_methods' => ['*'],

  'allowed_origins' => [
    'http://localhost:3000',
    'http://127.0.0.1:3000',
    'https://kosalla.viriyadb.com',
  ],

  'allowed_origins_patterns' => [],

  'allowed_headers' => ['*'],

  'exposed_headers' => ['Content-Disposition'], // nama file unduhan PDF (fitur 6)

  'max_age' => 0,

  'supports_credentials' => true,
];
