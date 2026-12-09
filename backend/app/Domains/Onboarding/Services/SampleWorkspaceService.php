<?php

declare(strict_types=1);

namespace App\Domains\Onboarding\Services;

use App\Domains\Audit\Services\AuditLogger;
use App\Domains\Collections\Models\CollectionTask;
use App\Domains\Collections\Models\Dispute;
use App\Domains\Collections\Models\EmailMessage;
use App\Domains\Collections\Models\PaymentPromise;
use App\Domains\Customers\Models\Customer;
use App\Domains\Invoices\Models\Invoice;
use App\Domains\Invoices\Models\Payment;
use App\Domains\Organizations\Models\Organization;
use App\Models\User;
use App\Support\Enums\InvoiceSource;
use App\Support\Enums\InvoiceStatus;
use App\Support\Enums\OnboardingStep;
use App\Support\Enums\PaymentEntryType;
use App\Support\Enums\PaymentSource;
use App\Support\Finance\MoneyMath;
use DomainException;
use Illuminate\Http\Request;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;

/**
 * Seeds and clears an isolated realistic B2B receivables sandbox (6 clients, 12 invoices)
 * so new workspaces can experience aging, partial payments, and disputes safely in one click.
 */
final class SampleWorkspaceService
{
    public function __construct(
        private readonly AuditLogger $auditLogger,
    ) {}

    /**
     * @return array{customers_created: int, invoices_created: int, payments_created: int}
     */
    public function seed(Organization $organization, User $actor, ?Request $request = null): array
    {
        if ($organization->has_sample_data) {
            throw new DomainException('Sample workspace data is already loaded.');
        }

        $currency = $organization->default_currency;
        $today = Carbon::now($organization->timezone)->startOfDay();

        /** @var array{customers_created: int, invoices_created: int, payments_created: int} $counts */
        $counts = DB::transaction(function () use ($organization, $currency, $today, $actor, $request): array {
            $clientSpecs = [
                ['key' => 'al_noor', 'company_name' => 'Al Noor Industrial Contracting', 'contact_name' => 'Hassan Al-Mansoor', 'email' => 'ap@alnoor-sample.invalid', 'terms' => 30, 'paused' => false, 'reason' => null],
                ['key' => 'meridian', 'company_name' => 'Meridian Cloud Labs', 'contact_name' => 'Claire Bennett', 'email' => 'finance@meridian-sample.invalid', 'terms' => 15, 'paused' => false, 'reason' => null],
                ['key' => 'vertex', 'company_name' => 'Vertex Logistics Group', 'contact_name' => 'Omar Haddad', 'email' => 'accounts@vertex-sample.invalid', 'terms' => 30, 'paused' => false, 'reason' => null],
                ['key' => 'harbor', 'company_name' => 'Harbor Health Systems', 'contact_name' => 'Dr. Nadia Farid', 'email' => 'billing@harbor-sample.invalid', 'terms' => 45, 'paused' => true, 'reason' => 'Annual retainer renewal in progress'],
                ['key' => 'kestrel', 'company_name' => 'Kestrel Retail Holdings', 'contact_name' => 'James Patel', 'email' => 'payables@kestrel-sample.invalid', 'terms' => 30, 'paused' => false, 'reason' => null],
                ['key' => 'solaris', 'company_name' => 'Solaris Engineering Partners', 'contact_name' => 'Rami Khoury', 'email' => 'finance@solaris-sample.invalid', 'terms' => 30, 'paused' => false, 'reason' => null],
            ];

            /** @var array<string, Customer> $clients */
            $clients = [];

            foreach ($clientSpecs as $spec) {
                $clients[$spec['key']] = Customer::query()->create([
                    'organization_id' => $organization->id,
                    'company_name' => $spec['company_name'],
                    'contact_name' => $spec['contact_name'],
                    'email' => $spec['email'],
                    'currency' => $currency,
                    'payment_terms_days' => $spec['terms'],
                    'collections_paused' => $spec['paused'],
                    'pause_reason' => $spec['reason'],
                    'is_sample' => true,
                    'notes' => 'Sample sandbox client — blocked from outbound email dispatch.',
                ]);
            }

            $invoiceSpecs = [
                // Current (Not Due)
                ['client' => 'meridian', 'num' => 'SMP-2026-001', 'issue_offset' => -5, 'due_offset' => 10, 'total' => '4200.00', 'paid' => '0.00', 'status' => InvoiceStatus::Open, 'desc' => 'Monthly SRE & Cloud Retainer'],
                ['client' => 'solaris', 'num' => 'SMP-2026-002', 'issue_offset' => -3, 'due_offset' => 27, 'total' => '6800.00', 'paid' => '0.00', 'status' => InvoiceStatus::Open, 'desc' => 'Phase 2 Web Platform Milestone'],
                ['client' => 'kestrel', 'num' => 'SMP-2026-003', 'issue_offset' => -10, 'due_offset' => 12, 'total' => '5000.00', 'paid' => '2000.00', 'status' => InvoiceStatus::PartiallyPaid, 'desc' => 'E-Commerce Redesign Deposit & Sprint 1'],

                // 1–30 Days Overdue
                ['client' => 'al_noor', 'num' => 'SMP-2026-004', 'issue_offset' => -38, 'due_offset' => -8, 'total' => '7450.00', 'paid' => '0.00', 'status' => InvoiceStatus::Overdue, 'desc' => 'ERP Procurement Portal Integration'],
                ['client' => 'vertex', 'num' => 'SMP-2026-005', 'issue_offset' => -45, 'due_offset' => -15, 'total' => '3150.00', 'paid' => '0.00', 'status' => InvoiceStatus::Overdue, 'desc' => 'Fleet Dashboard Maintenance Q4'],
                ['client' => 'meridian', 'num' => 'SMP-2026-006', 'issue_offset' => -40, 'due_offset' => -22, 'total' => '2900.00', 'paid' => '900.00', 'status' => InvoiceStatus::Overdue, 'desc' => 'Security Audit & Load Testing'],

                // 31–60 Days Overdue
                ['client' => 'kestrel', 'num' => 'SMP-2026-007', 'issue_offset' => -72, 'due_offset' => -42, 'total' => '9600.00', 'paid' => '0.00', 'status' => InvoiceStatus::Overdue, 'desc' => 'POS Analytics Connector Build'],
                ['client' => 'harbor', 'num' => 'SMP-2026-008', 'issue_offset' => -80, 'due_offset' => -35, 'total' => '5400.00', 'paid' => '0.00', 'status' => InvoiceStatus::Disputed, 'desc' => 'Compliance Documentation Package (Awaiting PO #)'],

                // 61–90 Days Overdue
                ['client' => 'al_noor', 'num' => 'SMP-2026-009', 'issue_offset' => -105, 'due_offset' => -75, 'total' => '11200.00', 'paid' => '0.00', 'status' => InvoiceStatus::Overdue, 'desc' => 'Warehouse Inventory Mobile App'],

                // 90+ Days Overdue
                ['client' => 'vertex', 'num' => 'SMP-2026-010', 'issue_offset' => -135, 'due_offset' => -102, 'total' => '8300.00', 'paid' => '0.00', 'status' => InvoiceStatus::Overdue, 'desc' => 'Legacy API Migration Phase 1'],

                // Paid this month (populates Collected This Month KPI)
                ['client' => 'solaris', 'num' => 'SMP-2026-011', 'issue_offset' => -25, 'due_offset' => -2, 'total' => '4500.00', 'paid' => '4500.00', 'status' => InvoiceStatus::Paid, 'desc' => 'Discovery & Architecture Blueprint'],
                ['client' => 'meridian', 'num' => 'SMP-2026-012', 'issue_offset' => -20, 'due_offset' => 0, 'total' => '3800.00', 'paid' => '3800.00', 'status' => InvoiceStatus::Paid, 'desc' => 'DevOps Pipeline Automation'],
            ];

            $paymentsCreated = 0;

            foreach ($invoiceSpecs as $spec) {
                $customer = $clients[$spec['client']];
                $total = MoneyMath::normalize($spec['total']);
                $paid = MoneyMath::normalize($spec['paid']);
                $outstanding = MoneyMath::sub($total, $paid);

                $invoice = Invoice::query()->create([
                    'organization_id' => $organization->id,
                    'customer_id' => $customer->id,
                    'invoice_number' => $spec['num'],
                    'issue_date' => $today->copy()->addDays($spec['issue_offset'])->toDateString(),
                    'due_date' => $today->copy()->addDays($spec['due_offset'])->toDateString(),
                    'currency' => $currency,
                    'total_amount' => $total,
                    'paid_amount' => $paid,
                    'outstanding_amount' => $outstanding,
                    'status' => $spec['status'],
                    'is_sample' => true,
                    'description' => $spec['desc'],
                    'source' => InvoiceSource::Sample,
                ]);

                if (MoneyMath::isPositive($paid)) {
                    Payment::query()->create([
                        'organization_id' => $organization->id,
                        'customer_id' => $customer->id,
                        'invoice_id' => $invoice->id,
                        'entry_type' => PaymentEntryType::Payment,
                        'amount' => $paid,
                        'currency' => $currency,
                        'payment_date' => $today->copy()->subDays(2)->toDateString(),
                        'reference' => 'SMP-WIRE-'.substr($spec['num'], -3),
                        'source' => PaymentSource::Manual,
                        'is_sample' => true,
                        'recorded_by_user_id' => $actor->id,
                        'notes' => 'Sample workspace payment receipt',
                    ]);

                    $paymentsCreated++;
                }
            }

            $organization->has_sample_data = true;

            if ($organization->onboarding_step === OnboardingStep::DataIngest) {
                $organization->onboarding_step = OnboardingStep::CollectionPolicy;
            }

            $organization->save();

            $this->auditLogger->log(
                organizationId: $organization->id,
                action: 'onboarding.sample_data_loaded',
                entityType: 'organization',
                entityId: $organization->id,
                afterData: [
                    'customers_created' => count($clients),
                    'invoices_created' => count($invoiceSpecs),
                    'payments_created' => $paymentsCreated,
                ],
                userId: $actor->id,
                request: $request,
            );

            return [
                'customers_created' => count($clients),
                'invoices_created' => count($invoiceSpecs),
                'payments_created' => $paymentsCreated,
            ];
        });

        return $counts;
    }

    /**
     * Purge all isolated sample workspace records while preserving real financial data.
     *
     * @return array{customers_removed: int, invoices_removed: int, payments_removed: int}
     */
    public function clear(Organization $organization, User $actor, ?Request $request = null): array
    {
        /** @var array{customers_removed: int, invoices_removed: int, payments_removed: int} $counts */
        $counts = DB::transaction(function () use ($organization, $actor, $request): array {
            $samplePayments = Payment::query()
                ->where('organization_id', $organization->id)
                ->where('is_sample', true)
                ->orderByDesc('id')
                ->get();

            $paymentsRemoved = 0;

            foreach ($samplePayments as $payment) {
                $payment->delete();
                $paymentsRemoved++;
            }

            $sampleInvoiceIds = Invoice::query()
                ->where('organization_id', $organization->id)
                ->where('is_sample', true)
                ->pluck('id');

            EmailMessage::query()
                ->where('organization_id', $organization->id)
                ->whereIn('invoice_id', $sampleInvoiceIds)
                ->delete();

            if ($sampleInvoiceIds->isNotEmpty()) {
                CollectionTask::query()
                    ->where('organization_id', $organization->id)
                    ->whereIn('invoice_id', $sampleInvoiceIds)
                    ->delete();

                PaymentPromise::query()
                    ->where('organization_id', $organization->id)
                    ->whereIn('invoice_id', $sampleInvoiceIds)
                    ->delete();

                Dispute::query()
                    ->where('organization_id', $organization->id)
                    ->whereIn('invoice_id', $sampleInvoiceIds)
                    ->delete();
            }

            $invoicesRemoved = Invoice::query()
                ->where('organization_id', $organization->id)
                ->where('is_sample', true)
                ->delete();

            $sampleCustomers = Customer::withTrashed()
                ->where('organization_id', $organization->id)
                ->where('is_sample', true)
                ->get();

            $customersRemoved = 0;

            foreach ($sampleCustomers as $customer) {
                $customer->forceDelete();
                $customersRemoved++;
            }

            $organization->has_sample_data = false;
            $organization->save();

            $this->auditLogger->log(
                organizationId: $organization->id,
                action: 'onboarding.sample_data_cleared',
                entityType: 'organization',
                entityId: $organization->id,
                afterData: [
                    'customers_removed' => $customersRemoved,
                    'invoices_removed' => $invoicesRemoved,
                    'payments_removed' => $paymentsRemoved,
                ],
                userId: $actor->id,
                request: $request,
            );

            return [
                'customers_removed' => $customersRemoved,
                'invoices_removed' => $invoicesRemoved,
                'payments_removed' => $paymentsRemoved,
            ];
        });

        return $counts;
    }
}
