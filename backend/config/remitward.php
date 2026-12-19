<?php

declare(strict_types=1);

return [
    'frontend_url' => env('FRONTEND_URL', 'http://localhost:5173'),
    'ai' => [
        // Supported: 'template' (deterministic local/CI fallback) | 'gemini' (live Gemini REST API)
        'driver' => env('REMITWARD_AI_DRIVER', 'template'),
        'gemini_api_key' => env('GEMINI_API_KEY'),
        'gemini_model' => env('GEMINI_MODEL', 'gemini-3.5-flash-lite'),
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

    'billing' => [
        // Supported: 'manual' (local/sandbox instant plan switching) | 'paddle' | 'lemonsqueezy'
        'driver' => env('REMITWARD_BILLING_DRIVER', 'manual'),
        'grace_period_days' => (int) env('REMITWARD_BILLING_GRACE_DAYS', 5),
        'paddle' => [
            'api_key' => env('PADDLE_API_KEY'),
            'webhook_secret' => env('PADDLE_WEBHOOK_SECRET'),
            'environment' => env('PADDLE_ENVIRONMENT', 'sandbox'),
            'price_ids' => [
                'growth' => env('PADDLE_PRICE_GROWTH'),
                'pro' => env('PADDLE_PRICE_PRO'),
                'managed' => env('PADDLE_PRICE_MANAGED'),
            ],
        ],
        'lemonsqueezy' => [
            'api_key' => env('LEMONSQUEEZY_API_KEY'),
            'store_id' => env('LEMONSQUEEZY_STORE_ID'),
            'webhook_secret' => env('LEMONSQUEEZY_WEBHOOK_SECRET'),
            'variant_ids' => [
                'growth' => env('LEMONSQUEEZY_VARIANT_GROWTH'),
                'pro' => env('LEMONSQUEEZY_VARIANT_PRO'),
                'managed' => env('LEMONSQUEEZY_VARIANT_MANAGED'),
            ],
        ],
    ],
];
