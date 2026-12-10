<?php

declare(strict_types=1);

namespace App\Domains\Invoices\Services;

use App\Domains\Ai\Models\AiEvent;
use App\Domains\Audit\Models\AuditLog;
use App\Domains\Collections\Models\CollectionTask;
use App\Domains\Collections\Models\PaymentPromise;
use App\Domains\Customers\Models\Customer;
use App\Domains\Invoices\Models\Invoice;
use App\Domains\Invoices\Models\Payment;
use App\Domains\Organizations\Models\Organization;
use App\Support\Enums\CollectionTaskStatus;
use App\Support\Enums\InvoiceStatus;
use App\Support\Enums\PaymentPromiseStatus;
use App\Support\Finance\MoneyMath;
use Illuminate\Support\Carbon;

/**
 * Deterministic AR dashboard KPI, aging distribution, and priority feed calculator.
 */
final class ReceivablesAnalyticsService
{
    public function __construct(
        private readonly InvoiceStateService $stateService,
    ) {}

    /**
     * @return array<string, mixed>
     */
    public function summary(Organization $organization): array
    {
        $this->stateService->syncOverdueStatuses($organization);

        $todayLocal = Carbon::now($organization->timezone)->startOfDay();
        $monthStart = $todayLocal->copy()->startOfMonth()->toDateString();
        $monthEnd = $todayLocal->copy()->endOfMonth()->toDateString();

        $unpaidInvoices = Invoice::query()
            ->with('customer:id,company_name,collections_paused')
            ->where('organization_id', $organization->id)
            ->whereIn('status', InvoiceStatus::unpaidReceivableValues())
            ->where('outstanding_amount', '>', '0.0000')
            ->get();

        $totalOutstanding = '0.0000';
        $totalOverdue = '0.0000';
        $overdueCount = 0;
        $disputedCount = 0;

        /** @var array<string, array{key: string, label: string, count: int, amount: string}> $buckets */
        $buckets = [
            'current' => ['key' => 'current', 'label' => 'Current (Not Due)', 'count' => 0, 'amount' => '0.0000'],
            'days_1_30' => ['key' => 'days_1_30', 'label' => '1–30 Days Overdue', 'count' => 0, 'amount' => '0.0000'],
            'days_31_60' => ['key' => 'days_31_60', 'label' => '31–60 Days Overdue', 'count' => 0, 'amount' => '0.0000'],
            'days_61_90' => ['key' => 'days_61_90', 'label' => '61–90 Days Overdue', 'count' => 0, 'amount' => '0.0000'],
            'days_90_plus' => ['key' => 'days_90_plus', 'label' => '90+ Days Overdue', 'count' => 0, 'amount' => '0.0000'],
        ];

        /** @var array<string, string> $byCurrency */
        $byCurrency = [];

        /** @var list<array<string, mixed>> $overdueItems */
        $overdueItems = [];

        foreach ($unpaidInvoices as $invoice) {
            $amount = $invoice->outstanding_amount;
            $daysOverdue = $invoice->daysOverdue($todayLocal);

            $totalOutstanding = MoneyMath::add($totalOutstanding, $amount);
            $byCurrency[$invoice->currency] = MoneyMath::add($byCurrency[$invoice->currency] ?? '0.0000', $amount);

            if ($invoice->status === InvoiceStatus::Disputed) {
                $disputedCount++;
            }

            if ($daysOverdue > 0) {
                $totalOverdue = MoneyMath::add($totalOverdue, $amount);
                $overdueCount++;

                $overdueItems[] = [
                    'id' => $invoice->id,
                    'invoice_number' => $invoice->invoice_number,
                    'customer_id' => $invoice->customer_id,
                    'customer_name' => $invoice->customer->company_name ?? 'Unknown',
                    'collections_paused' => $invoice->customer->collections_paused ?? false,
                    'currency' => $invoice->currency,
                    'outstanding_amount' => MoneyMath::toDisplay($amount),
                    'due_date' => $invoice->due_date->toDateString(),
                    'days_overdue' => $daysOverdue,
                    'status' => $invoice->status->value,
                ];
            }

            $bucketKey = match (true) {
                $daysOverdue <= 0 => 'current',
                $daysOverdue <= 30 => 'days_1_30',
                $daysOverdue <= 60 => 'days_31_60',
                $daysOverdue <= 90 => 'days_61_90',
                default => 'days_90_plus',
            };

            $buckets[$bucketKey]['count']++;
            $buckets[$bucketKey]['amount'] = MoneyMath::add($buckets[$bucketKey]['amount'], $amount);
        }

        usort($overdueItems, static function (array $a, array $b): int {
            $cmp = MoneyMath::compare((string) $b['outstanding_amount'], (string) $a['outstanding_amount']);

            return $cmp !== 0 ? $cmp : ((int) $b['days_overdue'] <=> (int) $a['days_overdue']);
        });

        $collectedThisMonth = '0.0000';
        $monthPayments = Payment::query()
            ->where('organization_id', $organization->id)
            ->whereBetween('payment_date', [$monthStart, $monthEnd])
            ->get(['amount']);

        foreach ($monthPayments as $payment) {
            $collectedThisMonth = MoneyMath::add($collectedThisMonth, $payment->amount);
        }

        $totalOutstandingFloat = (float) $totalOutstanding;
        $agingDistribution = array_values(array_map(
            static function (array $bucket) use ($totalOutstandingFloat): array {
                $share = $totalOutstandingFloat > 0
                    ? round(((float) $bucket['amount'] / $totalOutstandingFloat) * 100, 1)
                    : 0.0;

                return [
                    'key' => $bucket['key'],
                    'label' => $bucket['label'],
                    'count' => $bucket['count'],
                    'amount' => MoneyMath::toDisplay($bucket['amount']),
                    'share_percent' => $share,
                ];
            },
            $buckets
        ));

        $activeCustomersCount = Customer::query()
            ->where('organization_id', $organization->id)
            ->count();

        $recentActivity = AuditLog::query()
            ->with('user:id,name')
            ->where('organization_id', $organization->id)
            ->orderByDesc('id')
            ->limit(8)
            ->get()
            ->map(static fn (AuditLog $log): array => [
                'id' => $log->id,
                'action' => $log->action,
                'entity_type' => $log->entity_type,
                'entity_id' => $log->entity_id,
                'actor_name' => $log->user->name ?? ucfirst($log->actor_type->value),
                'created_at' => $log->created_at->toIso8601String(),
            ])
            ->all();

        $currencyBreakdown = [];

        foreach ($byCurrency as $code => $sum) {
            $currencyBreakdown[] = [
                'currency' => $code,
                'outstanding_amount' => MoneyMath::toDisplay($sum),
            ];
        }

        $activePromises = PaymentPromise::query()
            ->where('organization_id', $organization->id)
            ->where('status', PaymentPromiseStatus::Active->value)
            ->get(['promised_amount']);

        $activePromisesAmount = '0.0000';
        foreach ($activePromises as $promise) {
            $activePromisesAmount = MoneyMath::add($activePromisesAmount, $promise->promised_amount);
        }

        $brokenPromisesCount = PaymentPromise::query()
            ->where('organization_id', $organization->id)
            ->where('status', PaymentPromiseStatus::Broken->value)
            ->count();

        $pendingCollectionTasksCount = CollectionTask::query()
            ->where('organization_id', $organization->id)
            ->whereIn('status', [
                CollectionTaskStatus::PendingDraft->value,
                CollectionTaskStatus::PendingApproval->value,
            ])
            ->count();

        $hasInvoices = Invoice::query()
            ->where('organization_id', $organization->id)
            ->exists();

        $hasGeneratedDraft = AiEvent::query()
            ->where('organization_id', $organization->id)
            ->exists();

        $hasRecordedPayment = Payment::query()
            ->where('organization_id', $organization->id)
            ->exists();

        $hasPaymentInstructions = trim((string) ($organization->payment_instructions ?? '')) !== ''
            || trim((string) ($organization->payment_link ?? '')) !== '';

        return [
            'currency' => $organization->default_currency,
            'timezone' => $organization->timezone,
            'as_of_date' => $todayLocal->toDateString(),
            'kpis' => [
                'total_outstanding' => MoneyMath::toDisplay($totalOutstanding),
                'total_overdue' => MoneyMath::toDisplay($totalOverdue),
                'collected_this_month' => MoneyMath::toDisplay($collectedThisMonth),
                'open_invoice_count' => $unpaidInvoices->count(),
                'overdue_invoice_count' => $overdueCount,
                'disputed_invoice_count' => $disputedCount,
                'active_customer_count' => $activeCustomersCount,
                'active_promises_count' => $activePromises->count(),
                'active_promises_amount' => MoneyMath::toDisplay($activePromisesAmount),
                'broken_promises_count' => $brokenPromisesCount,
                'pending_collection_tasks_count' => $pendingCollectionTasksCount,
            ],
            'currency_breakdown' => $currencyBreakdown,
            'aging_buckets' => $agingDistribution,
            'top_overdue_invoices' => array_slice($overdueItems, 0, 8),
            'recent_activity' => $recentActivity,
            'quickstart' => [
                'has_invoices' => $hasInvoices,
                'has_generated_draft' => $hasGeneratedDraft,
                'has_recorded_payment' => $hasRecordedPayment,
                'has_payment_instructions' => $hasPaymentInstructions,
                'has_sample_data' => $organization->has_sample_data,
            ],
        ];
    }
}
