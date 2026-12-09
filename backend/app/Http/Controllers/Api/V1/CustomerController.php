<?php

declare(strict_types=1);

namespace App\Http\Controllers\Api\V1;

use App\Domains\Audit\Services\AuditLogger;
use App\Domains\Collections\Services\SuppressionGuard;
use App\Domains\Customers\Models\Customer;
use App\Domains\Invoices\Models\Invoice;
use App\Http\Controllers\Controller;
use App\Models\User;
use App\Support\Enums\InvoiceStatus;
use App\Support\Finance\MoneyMath;
use App\Support\Tenancy\TenantContext;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Carbon;

final class CustomerController extends Controller
{
    public function __construct(
        private readonly TenantContext $tenantContext,
        private readonly AuditLogger $auditLogger,
        private readonly SuppressionGuard $suppressionGuard,
    ) {}

    public function index(Request $request): JsonResponse
    {
        $search = trim((string) $request->query('search', ''));
        $pausedFilter = $request->query('paused');
        $perPage = min(max((int) $request->query('per_page', '20'), 1), 100);

        $query = Customer::query()
            ->with(['invoices' => static function ($q): void {
                $q->whereIn('status', InvoiceStatus::unpaidReceivableValues())
                    ->select(['id', 'customer_id', 'outstanding_amount', 'status']);
            }])
            ->orderBy('company_name');

        if ($search !== '') {
            $query->where(static function ($q) use ($search): void {
                $q->where('company_name', 'like', "%{$search}%")
                    ->orWhere('contact_name', 'like', "%{$search}%")
                    ->orWhere('email', 'like', "%{$search}%");
            });
        }

        if ($pausedFilter === 'true' || $pausedFilter === '1') {
            $query->where('collections_paused', true);
        } elseif ($pausedFilter === 'false' || $pausedFilter === '0') {
            $query->where('collections_paused', false);
        }

        $paginator = $query->paginate($perPage);

        $items = $paginator->getCollection()->map(function (Customer $customer): array {
            $outstanding = '0.0000';
            $overdueCount = 0;

            foreach ($customer->invoices as $invoice) {
                $outstanding = MoneyMath::add($outstanding, $invoice->outstanding_amount);
                if ($invoice->status === InvoiceStatus::Overdue) {
                    $overdueCount++;
                }
            }

            return [
                'id' => $customer->id,
                'company_name' => $customer->company_name,
                'contact_name' => $customer->contact_name,
                'email' => $customer->email,
                'phone' => $customer->phone,
                'currency' => $customer->currency,
                'payment_terms_days' => $customer->payment_terms_days,
                'collections_paused' => $customer->collections_paused,
                'pause_reason' => $customer->pause_reason,
                'open_invoices_count' => $customer->invoices->count(),
                'overdue_invoices_count' => $overdueCount,
                'outstanding_balance' => MoneyMath::toDisplay($outstanding),
            ];
        })->values();

        return response()->json([
            'data' => $items,
            'meta' => [
                'current_page' => $paginator->currentPage(),
                'last_page' => $paginator->lastPage(),
                'per_page' => $paginator->perPage(),
                'total' => $paginator->total(),
            ],
        ]);
    }

    public function store(Request $request): JsonResponse
    {
        $actor = $request->user();

        if (! $actor instanceof User) {
            abort(401);
        }

        $organization = $this->tenantContext->organization();

        $validated = $request->validate([
            'company_name' => ['required', 'string', 'max:255'],
            'contact_name' => ['nullable', 'string', 'max:255'],
            'email' => ['nullable', 'email', 'max:255'],
            'phone' => ['nullable', 'string', 'max:40'],
            'billing_address' => ['nullable', 'string', 'max:1000'],
            'currency' => ['sometimes', 'string', 'size:3', 'uppercase'],
            'payment_terms_days' => ['sometimes', 'integer', 'min:0', 'max:365'],
            'notes' => ['nullable', 'string', 'max:2000'],
        ]);

        $customer = Customer::query()->create([
            'company_name' => $validated['company_name'],
            'contact_name' => $validated['contact_name'] ?? null,
            'email' => isset($validated['email']) ? strtolower($validated['email']) : null,
            'phone' => $validated['phone'] ?? null,
            'billing_address' => $validated['billing_address'] ?? null,
            'currency' => $validated['currency'] ?? $organization->default_currency,
            'payment_terms_days' => $validated['payment_terms_days'] ?? 30,
            'notes' => $validated['notes'] ?? null,
        ]);

        $this->auditLogger->log(
            organizationId: $organization->id,
            action: 'customer.created',
            entityType: 'customer',
            entityId: $customer->id,
            afterData: ['company_name' => $customer->company_name, 'email' => $customer->email],
            userId: $actor->id,
            request: $request,
        );

        return response()->json(['customer' => $this->serializeCustomer($customer)], 201);
    }

    public function show(int $customerId): JsonResponse
    {
        $organization = $this->tenantContext->organization();
        $todayLocal = Carbon::now($organization->timezone)->startOfDay();

        $customer = Customer::query()->findOrFail($customerId);

        $invoices = Invoice::query()
            ->where('customer_id', $customer->id)
            ->orderByDesc('issue_date')
            ->orderByDesc('id')
            ->get();

        $outstanding = '0.0000';
        $serializedInvoices = [];

        foreach ($invoices as $invoice) {
            if (in_array($invoice->status->value, InvoiceStatus::unpaidReceivableValues(), true)) {
                $outstanding = MoneyMath::add($outstanding, $invoice->outstanding_amount);
            }

            $serializedInvoices[] = [
                'id' => $invoice->id,
                'invoice_number' => $invoice->invoice_number,
                'issue_date' => $invoice->issue_date->toDateString(),
                'due_date' => $invoice->due_date->toDateString(),
                'currency' => $invoice->currency,
                'total_amount' => MoneyMath::toDisplay($invoice->total_amount),
                'paid_amount' => MoneyMath::toDisplay($invoice->paid_amount),
                'outstanding_amount' => MoneyMath::toDisplay($invoice->outstanding_amount),
                'status' => $invoice->status->value,
                'days_overdue' => $invoice->daysOverdue($todayLocal),
            ];
        }

        return response()->json([
            'customer' => [
                ...$this->serializeCustomer($customer),
                'outstanding_balance' => MoneyMath::toDisplay($outstanding),
            ],
            'invoices' => $serializedInvoices,
        ]);
    }

    public function update(Request $request, int $customerId): JsonResponse
    {
        $actor = $request->user();

        if (! $actor instanceof User) {
            abort(401);
        }

        $organization = $this->tenantContext->organization();
        $customer = Customer::query()->findOrFail($customerId);

        $validated = $request->validate([
            'company_name' => ['sometimes', 'string', 'max:255'],
            'contact_name' => ['sometimes', 'nullable', 'string', 'max:255'],
            'email' => ['sometimes', 'nullable', 'email', 'max:255'],
            'phone' => ['sometimes', 'nullable', 'string', 'max:40'],
            'billing_address' => ['sometimes', 'nullable', 'string', 'max:1000'],
            'currency' => ['sometimes', 'string', 'size:3', 'uppercase'],
            'payment_terms_days' => ['sometimes', 'integer', 'min:0', 'max:365'],
            'notes' => ['sometimes', 'nullable', 'string', 'max:2000'],
        ]);

        if (isset($validated['email'])) {
            $validated['email'] = strtolower($validated['email']);
        }

        $before = $customer->only(array_keys($validated));
        $customer->fill($validated)->save();

        $this->auditLogger->log(
            organizationId: $organization->id,
            action: 'customer.updated',
            entityType: 'customer',
            entityId: $customer->id,
            beforeData: $before,
            afterData: $customer->only(array_keys($validated)),
            userId: $actor->id,
            request: $request,
        );

        return response()->json(['customer' => $this->serializeCustomer($customer)]);
    }

    public function togglePause(Request $request, int $customerId): JsonResponse
    {
        $actor = $request->user();

        if (! $actor instanceof User) {
            abort(401);
        }

        $validated = $request->validate([
            'paused' => ['required', 'boolean'],
            'reason' => ['nullable', 'string', 'max:255'],
        ]);

        $organization = $this->tenantContext->organization();
        $customer = Customer::query()->findOrFail($customerId);

        $before = [
            'collections_paused' => $customer->collections_paused,
            'pause_reason' => $customer->pause_reason,
        ];

        $customer->collections_paused = (bool) $validated['paused'];
        $customer->pause_reason = $customer->collections_paused ? ($validated['reason'] ?? null) : null;
        $customer->save();

        if ($customer->collections_paused) {
            $this->suppressionGuard->suppressOpenTasksForCustomer(
                $organization->id,
                $customer->id,
                'customer_paused'
            );
        }

        $this->auditLogger->log(
            organizationId: $organization->id,
            action: $customer->collections_paused ? 'customer.collections_paused' : 'customer.collections_resumed',
            entityType: 'customer',
            entityId: $customer->id,
            beforeData: $before,
            afterData: [
                'collections_paused' => $customer->collections_paused,
                'pause_reason' => $customer->pause_reason,
            ],
            userId: $actor->id,
            request: $request,
        );

        return response()->json(['customer' => $this->serializeCustomer($customer)]);
    }

    public function destroy(Request $request, int $customerId): JsonResponse
    {
        $actor = $request->user();

        if (! $actor instanceof User) {
            abort(401);
        }

        $organization = $this->tenantContext->organization();
        $customer = Customer::query()->findOrFail($customerId);

        $hasUnpaidInvoices = Invoice::query()
            ->where('customer_id', $customer->id)
            ->whereIn('status', InvoiceStatus::unpaidReceivableValues())
            ->exists();

        if ($hasUnpaidInvoices) {
            return response()->json([
                'message' => 'Cannot archive a customer with open or overdue invoices.',
            ], 422);
        }

        $customer->delete();

        $this->auditLogger->log(
            organizationId: $organization->id,
            action: 'customer.archived',
            entityType: 'customer',
            entityId: $customer->id,
            beforeData: ['company_name' => $customer->company_name],
            userId: $actor->id,
            request: $request,
        );

        return response()->json(['message' => 'Customer archived.']);
    }

    /**
     * @return array<string, mixed>
     */
    private function serializeCustomer(Customer $customer): array
    {
        return [
            'id' => $customer->id,
            'company_name' => $customer->company_name,
            'contact_name' => $customer->contact_name,
            'email' => $customer->email,
            'phone' => $customer->phone,
            'billing_address' => $customer->billing_address,
            'currency' => $customer->currency,
            'payment_terms_days' => $customer->payment_terms_days,
            'collections_paused' => $customer->collections_paused,
            'pause_reason' => $customer->pause_reason,
            'notes' => $customer->notes,
        ];
    }
}
