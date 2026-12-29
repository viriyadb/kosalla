<?php

/*
 * Fitur AI Gelombang 4 (22–27). Server AI = vLLM (OpenAI-compatible) + docling
 * di server GPU Viriya, dipakai bersama ROSA; Kosalla memakai kunci API sendiri.
 * driver: http = server sungguhan, fake = jawaban tetap (test & uji browser lokal).
 */
return [
    'driver' => env('AI_DRIVER', 'fake'),

    // Format permintaan ke server AI: vllm = server GPU Viriya (produksi);
    // nvidia = API NVIDIA (build.nvidia.com) KHUSUS uji lokal dengan data contoh —
    // data dikirim ke cloud luar, jangan dipakai dengan data customer.
    'provider' => env('AI_PROVIDER', 'vllm'),
    // Model "berpikir" NVIDIA (mis. nemotron-3.5): matikan mode berpikir supaya cepat dan
    // jawaban satu kata penyaring tidak habis dipakai berpikir. false = jangan kirim saklarnya.
    'nvidia_disable_thinking' => (bool) env('AI_NVIDIA_DISABLE_THINKING', true),

    'base_url' => rtrim((string) env('AI_BASE_URL', ''), '/'),
    'api_key' => env('AI_API_KEY', ''),
    'chat_model' => env('AI_CHAT_MODEL', ''),

    'embed_base_url' => rtrim((string) env('AI_EMBED_BASE_URL', ''), '/'),
    'embed_model' => env('AI_EMBED_MODEL', ''),
    'embed_dim' => (int) env('AI_EMBED_DIM', 1024),

    'docling_url' => rtrim((string) env('AI_DOCLING_URL', ''), '/'),
    // docling-serve memakai kuncinya sendiri (header X-Api-Key), bukan AI_API_KEY.
    'docling_api_key' => env('AI_DOCLING_API_KEY', ''),
    // Dokumen besar (±500 hlm + OCR) jauh lebih lama dari panggilan chat.
    'docling_timeout' => (int) env('AI_DOCLING_TIMEOUT_SECONDS', 900),
    // Jeda tanya status tugas docling.
    'docling_poll_seconds' => (int) env('AI_DOCLING_POLL_SECONDS', 5),

    // Pencarian dokumen (G4 §4.6): K potongan teratas, kemiripan cosine minimal.
    'top_k' => (int) env('AI_TOP_K', 5),
    'min_similarity' => (float) env('AI_MIN_SIMILARITY', 0.35),

    'timeout' => (int) env('AI_TIMEOUT_SECONDS', 60),

    // Lama menunggu slot AI (maks 2 bersamaan) sebelum "AI sedang sibuk".
    'slot_wait_seconds' => (int) env('AI_SLOT_WAIT_SECONDS', 10),
];
