<?php

declare(strict_types=1);

namespace Database\Seeders;

use App\Domains\Billing\Models\Plan;
use Illuminate\Database\Seeder;

class PlanSeeder extends Seeder
{
    public function run(): void
    {
        $plans = [
            [
                'code' => 'starter',
                'name' => 'Starter',
                'monthly_price_cents' => 4900,
                'currency' => 'USD',
                'is_public' => true,
                'entitlements_json' => [
                    'max_active_invoices' => 50,
                    'max_team_seats' => 2,
                    'monthly_ai_credits' => 150,
                    'custom_sending_domain' => false,
                    'api_access' => false,
                ],
            ],
            [
                'code' => 'growth',
                'name' => 'Growth',
                'monthly_price_cents' => 9900,
                'currency' => 'USD',
                'is_public' => true,
                'entitlements_json' => [
                    'max_active_invoices' => 200,
                    'max_team_seats' => 5,
                    'monthly_ai_credits' => 600,
                    'custom_sending_domain' => true,
                    'api_access' => false,
                ],
            ],
            [
                'code' => 'pro',
                'name' => 'Pro',
                'monthly_price_cents' => 19900,
                'currency' => 'USD',
                'is_public' => true,
                'entitlements_json' => [
                    'max_active_invoices' => 750,
                    'max_team_seats' => 15,
                    'monthly_ai_credits' => 2500,
                    'custom_sending_domain' => true,
                    'api_access' => true,
                ],
            ],
            [
                'code' => 'managed',
                'name' => 'Managed',
                'monthly_price_cents' => 29900,
                'currency' => 'USD',
                'is_public' => true,
                'entitlements_json' => [
                    'max_active_invoices' => 1500,
                    'max_team_seats' => 25,
                    'monthly_ai_credits' => 5000,
                    'custom_sending_domain' => true,
                    'api_access' => true,
                    'dedicated_onboarding' => true,
                ],
            ],
            [
                'code' => 'custom',
                'name' => 'Custom',
                'monthly_price_cents' => 0,
                'currency' => 'USD',
                'is_public' => false,
                'entitlements_json' => [
                    'max_active_invoices' => 10000,
                    'max_team_seats' => 100,
                    'monthly_ai_credits' => 25000,
                    'custom_sending_domain' => true,
                    'api_access' => true,
                    'dedicated_onboarding' => true,
                ],
            ],
        ];

        foreach ($plans as $plan) {
            Plan::query()->updateOrCreate(
                ['code' => $plan['code']],
                $plan
            );
        }
    }
}
