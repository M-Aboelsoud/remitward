<?php

declare(strict_types=1);

namespace App\Domains\Ai\Services;

use App\Domains\Ai\Models\AiEvent;
use App\Domains\Billing\Services\EntitlementService;
use App\Domains\Organizations\Models\Organization;
use DomainException;
use Illuminate\Support\Carbon;

final class AiCreditService
{
    public function __construct(
        private readonly EntitlementService $entitlements,
    ) {}

    /**
     * Compute monthly AI credit consumption for the organization's local calendar month.
     *
     * @return array{used: int, limit: int, remaining: int, period_start: string, ai_driver: string, mail_driver: string}
     */
    public function usage(Organization $organization): array
    {
        $limit = max(0, (int) $this->entitlements->get($organization, 'monthly_ai_credits', 150));
        $monthStartUtc = Carbon::now($organization->timezone)->startOfMonth()->utc();

        $used = (int) AiEvent::query()
            ->where('organization_id', $organization->id)
            ->where('created_at', '>=', $monthStartUtc)
            ->sum('credits_used');

        return [
            'used' => $used,
            'limit' => $limit,
            'remaining' => max(0, $limit - $used),
            'period_start' => Carbon::now($organization->timezone)->startOfMonth()->toDateString(),
            'ai_driver' => (string) config('remitward.ai.driver', 'template'),
            'mail_driver' => (string) config('remitward.mail.driver', 'log'),
        ];
    }

    public function assertHasCredits(Organization $organization, int $needed = 1): void
    {
        $stats = $this->usage($organization);

        if ($stats['remaining'] < $needed) {
            throw new DomainException(
                "Monthly AI credit limit ({$stats['limit']}) reached for your current plan. Upgrade or request a credit override."
            );
        }
    }
}
