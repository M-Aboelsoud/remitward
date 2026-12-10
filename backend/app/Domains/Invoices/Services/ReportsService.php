<?php

declare(strict_types=1);

namespace App\Domains\Invoices\Services;

use App\Domains\Customers\Models\Customer;
use App\Domains\Invoices\Models\Invoice;
use App\Domains\Invoices\Models\Payment;
use App\Domains\Organizations\Models\Organization;
use App\Support\Enums\InvoiceStatus;
use App\Support\Enums\PaymentEntryType;
use App\Support\Finance\MoneyMath;
use Illuminate\Support\Carbon;

final class ReportsService
{
    public function __construct(
        private readonly InvoiceStateService $stateService,
    ) {}

    /**
     * Monthly and period-total Invoiced vs. Collected performance using exact bcmath decimals.
     *
     * @return array<string, mixed>
     */
    public function monthlySummary(Organization $organization, int $months = 12): array
    {
        $this->stateService->syncOverdueStatuses($organization);

        $safeMonths = min(max($months, 3), 24);
        $nowLocal = Carbon::now($organization->timezone)->startOfMonth();
        $windowStart = $nowLocal->copy()->subMonths($safeMonths - 1)->startOfMonth();
        $windowEnd = $nowLocal->copy()->endOfMonth();

        /** @var array<string, array{month: string, label: string, invoiced: string, collected: string, invoice_count: int, payment_count: int}> $series */
        $series = [];

        for ($i = $safeMonths - 1; $i >= 0; $i--) {
            $cursor = $nowLocal->copy()->subMonths($i);
            $key = $cursor->format('Y-m');
            $series[$key] = [
                'month' => $key,
                'label' => $cursor->format('M Y'),
                'invoiced' => '0.0000',
                'collected' => '0.0000',
                'invoice_count' => 0,
                'payment_count' => 0,
            ];
        }

        $invoices = Invoice::query()
            ->where('organization_id', $organization->id)
            ->whereNotIn('status', [InvoiceStatus::Draft->value, InvoiceStatus::Cancelled->value])
            ->whereBetween('issue_date', [$windowStart->toDateString(), $windowEnd->toDateString()])
            ->get(['issue_date', 'total_amount']);

        $periodInvoiced = '0.0000';

        foreach ($invoices as $invoice) {
            $key = $invoice->issue_date->format('Y-m');
            $periodInvoiced = MoneyMath::add($periodInvoiced, $invoice->total_amount);

            if (isset($series[$key])) {
                $series[$key]['invoiced'] = MoneyMath::add($series[$key]['invoiced'], $invoice->total_amount);
                $series[$key]['invoice_count']++;
            }
        }

        $payments = Payment::query()
            ->where('organization_id', $organization->id)
            ->whereBetween('payment_date', [$windowStart->toDateString(), $windowEnd->toDateString()])
            ->get(['payment_date', 'amount', 'entry_type']);

        $periodCollected = '0.0000';

        foreach ($payments as $payment) {
            $key = $payment->payment_date->format('Y-m');
            $periodCollected = MoneyMath::add($periodCollected, $payment->amount);

            if (isset($series[$key])) {
                $series[$key]['collected'] = MoneyMath::add($series[$key]['collected'], $payment->amount);
                if ($payment->entry_type === PaymentEntryType::Payment) {
                    $series[$key]['payment_count']++;
                }
            }
        }

        $currentOutstanding = '0.0000';
        $openRows = Invoice::query()
            ->where('organization_id', $organization->id)
            ->whereIn('status', InvoiceStatus::unpaidReceivableValues())
            ->where('outstanding_amount', '>', '0.0000')
            ->get(['outstanding_amount']);

        foreach ($openRows as $row) {
            $currentOutstanding = MoneyMath::add($currentOutstanding, $row->outstanding_amount);
        }

        $rows = array_values(array_map(static function (array $item): array {
            $invFloat = (float) $item['invoiced'];
            $colFloat = (float) $item['collected'];
            $rate = $invFloat > 0 ? round(($colFloat / $invFloat) * 100, 1) : 0.0;

            return [
                'month' => $item['month'],
                'label' => $item['label'],
                'invoiced_amount' => MoneyMath::toDisplay($item['invoiced']),
                'collected_amount' => MoneyMath::toDisplay($item['collected']),
                'net_gap' => MoneyMath::toDisplay(MoneyMath::sub($item['invoiced'], $item['collected'])),
                'invoice_count' => $item['invoice_count'],
                'payment_count' => $item['payment_count'],
                'collection_rate_percent' => $rate,
            ];
        }, $series));

        $overallRate = (float) $periodInvoiced > 0
            ? round(((float) $periodCollected / (float) $periodInvoiced) * 100, 1)
            : 0.0;

        return [
            'currency' => $organization->default_currency,
            'months' => $safeMonths,
            'period_start' => $windowStart->toDateString(),
            'period_end' => $windowEnd->toDateString(),
            'totals' => [
                'invoiced_amount' => MoneyMath::toDisplay($periodInvoiced),
                'collected_amount' => MoneyMath::toDisplay($periodCollected),
                'net_gap' => MoneyMath::toDisplay(MoneyMath::sub($periodInvoiced, $periodCollected)),
                'current_outstanding' => MoneyMath::toDisplay($currentOutstanding),
                'collection_rate_percent' => $overallRate,
            ],
            'series' => $rows,
        ];
    }

    /**
     * Chronological Statement of Account for a single B2B customer with exact running balance.
     *
     * @return array<string, mixed>
     */
    public function customerStatement(
        Organization $organization,
        int $customerId,
        ?string $fromDate = null,
        ?string $toDate = null,
    ): array {
        $this->stateService->syncOverdueStatuses($organization);
        $todayLocal = Carbon::now($organization->timezone)->startOfDay();

        $customer = Customer::query()
            ->where('organization_id', $organization->id)
            ->findOrFail($customerId);

        $invoices = Invoice::query()
            ->with(['payments' => static fn ($q) => $q->orderBy('payment_date')->orderBy('id')])
            ->where('organization_id', $organization->id)
            ->where('customer_id', $customer->id)
            ->whereNotIn('status', [InvoiceStatus::Draft->value, InvoiceStatus::Cancelled->value])
            ->orderBy('issue_date')
            ->orderBy('id')
            ->get();

        $fromBound = $fromDate !== null ? Carbon::parse($fromDate)->startOfDay() : null;
        $toBound = $toDate !== null ? Carbon::parse($toDate)->startOfDay() : null;

        $openingBalance = '0.0000';
        $periodInvoiced = '0.0000';
        $periodPaid = '0.0000';

        /** @var list<array{sort_date: string, sort_order: int, sort_id: int, date: string, type: string, reference: string, description: string, debit: string, credit: string, balance_delta: string}> $events */
        $events = [];

        foreach ($invoices as $invoice) {
            $issueDay = $invoice->issue_date->copy()->startOfDay();

            if ($fromBound !== null && $issueDay->lessThan($fromBound)) {
                $openingBalance = MoneyMath::add($openingBalance, $invoice->total_amount);
            } elseif ($toBound === null || $issueDay->lessThanOrEqualTo($toBound)) {
                $periodInvoiced = MoneyMath::add($periodInvoiced, $invoice->total_amount);
                $events[] = [
                    'sort_date' => $issueDay->toDateString(),
                    'sort_order' => 1,
                    'sort_id' => $invoice->id,
                    'date' => $issueDay->toDateString(),
                    'type' => 'invoice',
                    'reference' => $invoice->invoice_number,
                    'description' => $invoice->description ?? "Invoice {$invoice->invoice_number} (Due {$invoice->due_date->toDateString()})",
                    'debit' => MoneyMath::toDisplay($invoice->total_amount),
                    'credit' => '0.00',
                    'balance_delta' => $invoice->total_amount,
                ];
            }

            foreach ($invoice->payments as $payment) {
                $payDay = $payment->payment_date->copy()->startOfDay();
                $delta = MoneyMath::negate($payment->amount);

                if ($fromBound !== null && $payDay->lessThan($fromBound)) {
                    $openingBalance = MoneyMath::add($openingBalance, $delta);

                    continue;
                }

                if ($toBound !== null && $payDay->greaterThan($toBound)) {
                    continue;
                }

                $periodPaid = MoneyMath::add($periodPaid, $payment->amount);
                $isReversal = MoneyMath::compare($payment->amount, '0') < 0;

                $events[] = [
                    'sort_date' => $payDay->toDateString(),
                    'sort_order' => 2,
                    'sort_id' => $payment->id,
                    'date' => $payDay->toDateString(),
                    'type' => $payment->entry_type->value,
                    'reference' => $payment->reference ?? "PAY-{$payment->id}",
                    'description' => $isReversal
                        ? "Payment reversal ({$invoice->invoice_number})".($payment->notes ? ": {$payment->notes}" : '')
                        : "Payment received ({$invoice->invoice_number})".($payment->notes ? " — {$payment->notes}" : ''),
                    'debit' => $isReversal ? MoneyMath::toDisplay(MoneyMath::negate($payment->amount)) : '0.00',
                    'credit' => $isReversal ? '0.00' : MoneyMath::toDisplay($payment->amount),
                    'balance_delta' => $delta,
                ];
            }
        }

        usort($events, static function (array $a, array $b): int {
            return [$a['sort_date'], $a['sort_order'], $a['sort_id']]
                <=> [$b['sort_date'], $b['sort_order'], $b['sort_id']];
        });

        $running = $openingBalance;
        $entries = [];

        foreach ($events as $event) {
            $running = MoneyMath::add($running, $event['balance_delta']);
            $entries[] = [
                'date' => $event['date'],
                'type' => $event['type'],
                'reference' => $event['reference'],
                'description' => $event['description'],
                'debit' => $event['debit'],
                'credit' => $event['credit'],
                'running_balance' => MoneyMath::toDisplay($running),
            ];
        }

        return [
            'generated_at' => $todayLocal->toDateString(),
            'period_from' => $fromBound?->toDateString(),
            'period_to' => $toBound?->toDateString(),
            'organization' => [
                'name' => $organization->name,
                'logo_url' => $organization->logo_path !== null
                    ? asset('storage/'.ltrim($organization->logo_path, '/'))
                    : null,
                'tax_id' => $organization->tax_id,
                'reply_to_email' => $organization->reply_to_email,
                'payment_instructions' => $organization->payment_instructions,
                'payment_link' => $organization->payment_link,
            ],
            'customer' => [
                'id' => $customer->id,
                'company_name' => $customer->company_name,
                'contact_name' => $customer->contact_name,
                'email' => $customer->email,
                'billing_address' => $customer->billing_address,
                'currency' => $customer->currency,
                'payment_terms_days' => $customer->payment_terms_days,
            ],
            'summary' => [
                'currency' => $customer->currency,
                'opening_balance' => MoneyMath::toDisplay($openingBalance),
                'total_invoiced' => MoneyMath::toDisplay($periodInvoiced),
                'total_paid' => MoneyMath::toDisplay($periodPaid),
                'closing_balance' => MoneyMath::toDisplay($running),
            ],
            'entries' => $entries,
        ];
    }

    /**
     * Build rows for the accountant-ready AR Aging CSV export with formula-injection neutralization.
     *
     * @return list<list<string>>
     */
    public function agingCsvRows(Organization $organization): array
    {
        $this->stateService->syncOverdueStatuses($organization);
        $todayLocal = Carbon::now($organization->timezone)->startOfDay();

        $invoices = Invoice::query()
            ->with('customer:id,company_name,email,collections_paused')
            ->where('organization_id', $organization->id)
            ->whereIn('status', InvoiceStatus::unpaidReceivableValues())
            ->where('outstanding_amount', '>', '0.0000')
            ->orderBy('due_date')
            ->orderBy('id')
            ->get();

        $rows = [[
            'Invoice Number',
            'Customer',
            'Billing Email',
            'Issue Date',
            'Due Date',
            'Days Overdue',
            'Aging Bucket',
            'Status',
            'Currency',
            'Total Amount',
            'Paid Amount',
            'Outstanding Amount',
            'Collections Paused',
        ]];

        foreach ($invoices as $invoice) {
            $days = $invoice->daysOverdue($todayLocal);
            $bucket = match (true) {
                $days <= 0 => 'Current',
                $days <= 30 => '1-30 Days',
                $days <= 60 => '31-60 Days',
                $days <= 90 => '61-90 Days',
                default => '90+ Days',
            };

            $rows[] = [
                $this->csvSafe($invoice->invoice_number),
                $this->csvSafe($invoice->customer->company_name ?? 'Unknown'),
                $this->csvSafe($invoice->customer->email ?? ''),
                $invoice->issue_date->toDateString(),
                $invoice->due_date->toDateString(),
                (string) $days,
                $bucket,
                $invoice->status->value,
                $invoice->currency,
                MoneyMath::toDisplay($invoice->total_amount),
                MoneyMath::toDisplay($invoice->paid_amount),
                MoneyMath::toDisplay($invoice->outstanding_amount),
                ($invoice->customer->collections_paused ?? false) ? 'Yes' : 'No',
            ];
        }

        return $rows;
    }

    /**
     * Neutralize spreadsheet formula triggers (=, +, -, @) on user-supplied strings.
     */
    private function csvSafe(string $value): string
    {
        if ($value !== '' && in_array($value[0], ['=', '+', '-', '@', "\t", "\r"], true)) {
            return "'".$value;
        }

        return $value;
    }
}
