<?php

declare(strict_types=1);

return [
    'frontend_url' => env('FRONTEND_URL', 'http://localhost:5173'),
    'ai' => [
        // Supported: 'template' (deterministic local/CI fallback) | 'gemini' (live Gemini REST API)
        'driver' => env('REMITWARD_AI_DRIVER', 'template'),
        'gemini_api_key' => env('GEMINI_API_KEY'),
        'gemini_model' => env('GEMINI_MODEL', 'gemini-2.5-flash'),
        'timeout_seconds' => (int) env('REMITWARD_AI_TIMEOUT', 20),
    ],

    'mail' => [
        // Supported: 'log' (local/CI simulated send) | 'resend' (live Resend REST API)
        'driver' => env('REMITWARD_MAIL_DRIVER', 'log'),
        'resend_api_key' => env('RESEND_API_KEY'),
        'resend_webhook_secret' => env('RESEND_WEBHOOK_SECRET'),
        'default_from_email' => env('REMITWARD_FROM_EMAIL', 'billing@remitward.com'),
        'default_from_name' => env('REMITWARD_FROM_NAME', 'RemitWard Billing'),
        'support_email' => env('REMITWARD_SUPPORT_EMAIL', 'hello@remitward.com'),
        'require_verified_email_for_dispatch' => filter_var(
            env('REMITWARD_REQUIRE_VERIFIED_EMAIL', false),
            FILTER_VALIDATE_BOOLEAN
        ),
    ],
];
