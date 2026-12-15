<?php

declare(strict_types=1);

namespace App\Http\Controllers\Api\V1;

use App\Domains\Audit\Services\AuditLogger;
use App\Domains\Billing\Services\EntitlementService;
use App\Domains\Customers\Models\Customer;
use App\Domains\Invoices\Models\Invoice;
use App\Domains\Invoices\Models\Payment;
use App\Domains\Invoices\Services\InvoiceStateService;
use App\Domains\Invoices\Services\PaymentLedgerService;
use App\Http\Controllers\Controller;
use App\Models\User;
use App\Support\Enums\InvoiceSource;
use App\Support\Enums\InvoiceStatus;
use App\Support\Enums\PaymentSource;
use App\Support\Finance\MoneyMath;
use App\Support\Tenancy\TenantContext;
use DomainException;
use Illuminate\Filesystem\FilesystemAdapter;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;
use Symfony\Component\HttpFoundation\StreamedResponse;

final class InvoiceController extends Controller
{
    public function __construct(
        private readonly TenantContext $tenantContext,
        private readonly EntitlementService $entitlements,
        private readonly InvoiceStateService $stateService,
        private readonly PaymentLedgerService $ledgerService,
        private readonly AuditLogger $auditLogger,
    ) {}

    public function index(Request $request): JsonResponse
    {
        $organization = $this->tenantContext->organization();
        $this->stateService->syncOverdueStatuses($organization);

        $todayLocal = Carbon::now($organization->timezone)->startOfDay();
        $search = trim((string) $request->query('search', ''));
        $status = $request->query('status');
        $customerId = $request->query('customer_id');
        $perPage = min(max((int) $request->query('per_page', '20'), 1), 100);

        $sort = trim((string) $request->query('sort', 'urgent'));
        $quickFilter = trim((string) $request->query('quick_filter', ''));

        $query = Invoice::query()
            ->with('customer:id,company_name,email,collections_paused');

        if ($search !== '') {
            $query->where(static function ($q) use ($search): void {
                $q->where('invoice_number', 'like', "%{$search}%")
                    ->orWhere('external_reference', 'like', "%{$search}%")
                    ->orWhereHas('customer', static function ($cq) use ($search): void {
                        $cq->where('company_name', 'like', "%{$search}%");
                    });
            });
        }

        if (is_string($status) && InvoiceStatus::tryFrom($status) !== null) {
            $query->where('status', $status);
        }

        if (is_string($customerId) && ctype_digit($customerId)) {
            $query->where('customer_id', (int) $customerId);
        }

        if ($quickFilter === 'overdue') {
            $query->where('status', InvoiceStatus::Overdue->value);
        } elseif ($quickFilter === 'disputed') {
            $query->where('status', InvoiceStatus::Disputed->value);
        } elseif ($quickFilter === 'promised') {
            $query->whereIn('id', static function ($sub) use ($organization): void {
                $sub->select('invoice_id')
                    ->from('payment_promises')
                    ->where('organization_id', $organization->id)
                    ->where('status', 'active');
            });
        } elseif ($quickFilter === 'paused') {
            $query->where(static function ($q): void {
                $q->where('collections_paused_until', '>', now())
                    ->orWhereHas('customer', static fn ($cq) => $cq->where('collections_paused', true));
            });
        }

        match ($sort) {
            'largest_balance' => $query->orderByDesc('outstanding_amount')->orderBy('due_date'),
            'most_recent' => $query->orderByDesc('issue_date')->orderByDesc('id'),
            'invoice_number' => $query->orderBy('invoice_number'),
            default => $query->orderBy('due_date')->orderByDesc('id'),
        };

        $paginator = $query->paginate($perPage);

        $items = $paginator->getCollection()
            ->map(fn (Invoice $invoice): array => $this->serializeInvoice($invoice, $todayLocal))
            ->values();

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
            'customer_id' => ['required', 'integer'],
            'invoice_number' => [
                'required',
                'string',
                'max:64',
                Rule::unique('invoices', 'invoice_number')->where('organization_id', $organization->id),
            ],
            'external_reference' => ['nullable', 'string', 'max:120'],
            'issue_date' => ['required', 'date'],
            'due_date' => ['required', 'date', 'after_or_equal:issue_date'],
            'currency' => ['sometimes', 'string', 'size:3', 'uppercase'],
            'total_amount' => ['required', 'numeric', 'gt:0', 'max:99999999999999.9999'],
            'as_draft' => ['sometimes', 'boolean'],
            'description' => ['nullable', 'string', 'max:2000'],
        ]);

        // Resolve customer within active tenant scope (returns 404 if cross-tenant)
        $customer = Customer::query()->findOrFail((int) $validated['customer_id']);

        $maxInvoices = (int) $this->entitlements->get($organization, 'max_active_invoices', 10);
        $activeCount = Invoice::query()
            ->where('is_sample', false)
            ->whereIn('status', InvoiceStatus::activeQuotaValues())
            ->count();

        if ($activeCount >= $maxInvoices) {
            return response()->json([
                'message' => "Active invoice limit ({$maxInvoices}) reached for your current plan.",
            ], 422);
        }

        $totalAmount = MoneyMath::normalize($validated['total_amount']);
        $todayLocal = Carbon::now($organization->timezone)->startOfDay();
        $dueDate = Carbon::parse($validated['due_date'])->startOfDay();

        $initialStatus = ($validated['as_draft'] ?? false)
            ? InvoiceStatus::Draft
            : ($dueDate->lessThan($todayLocal) ? InvoiceStatus::Overdue : InvoiceStatus::Open);

        $invoice = Invoice::query()->create([
            'customer_id' => $customer->id,
            'invoice_number' => trim($validated['invoice_number']),
            'external_reference' => $validated['external_reference'] ?? null,
            'issue_date' => $validated['issue_date'],
            'due_date' => $validated['due_date'],
            'currency' => $validated['currency'] ?? $customer->currency ?? $organization->default_currency,
            'total_amount' => $totalAmount,
            'paid_amount' => '0.0000',
            'outstanding_amount' => $totalAmount,
            'status' => $initialStatus,
            'description' => $validated['description'] ?? null,
            'source' => InvoiceSource::Manual,
        ]);

        $invoice->load('customer:id,company_name,email,collections_paused');

        $this->auditLogger->log(
            organizationId: $organization->id,
            action: 'invoice.created',
            entityType: 'invoice',
            entityId: $invoice->id,
            afterData: [
                'invoice_number' => $invoice->invoice_number,
                'total_amount' => $invoice->total_amount,
                'status' => $invoice->status->value,
            ],
            userId: $actor->id,
            request: $request,
        );

        return response()->json([
            'invoice' => $this->serializeInvoice($invoice, $todayLocal),
        ], 201);
    }

    public function show(int $invoiceId): JsonResponse
    {
        $organization = $this->tenantContext->organization();
        $this->stateService->syncOverdueStatuses($organization);
        $todayLocal = Carbon::now($organization->timezone)->startOfDay();

        $invoice = Invoice::query()
            ->with([
                'customer:id,company_name,contact_name,email,collections_paused',
                'payments' => static fn ($q) => $q->with(['recordedBy:id,name', 'reversal:id,reversed_payment_id'])->orderByDesc('id'),
            ])
            ->findOrFail($invoiceId);

        $payments = $invoice->payments->map(static fn (Payment $p): array => [
            'id' => $p->id,
            'entry_type' => $p->entry_type->value,
            'reversed_payment_id' => $p->reversed_payment_id,
            'is_reversed' => $p->reversal !== null,
            'amount' => MoneyMath::toDisplay($p->amount),
            'currency' => $p->currency,
            'payment_date' => $p->payment_date->toDateString(),
            'reference' => $p->reference,
            'source' => $p->source->value,
            'notes' => $p->notes,
            'recorded_by' => $p->recordedBy->name ?? 'System',
            'created_at' => $p->created_at->toIso8601String(),
            'has_receipt' => $p->receipt_path !== null,
            'receipt_name' => $p->receipt_original_name,
        ])->values();

        return response()->json([
            'invoice' => $this->serializeInvoice($invoice, $todayLocal),
            'payments' => $payments,
        ]);
    }

    public function update(Request $request, int $invoiceId): JsonResponse
    {
        $actor = $request->user();

        if (! $actor instanceof User) {
            abort(401);
        }

        $organization = $this->tenantContext->organization();
        $invoice = Invoice::query()->findOrFail($invoiceId);

        $validated = $request->validate([
            'due_date' => ['sometimes', 'date', 'after_or_equal:'.$invoice->issue_date->toDateString()],
            'external_reference' => ['sometimes', 'nullable', 'string', 'max:120'],
            'description' => ['sometimes', 'nullable', 'string', 'max:2000'],
            'collections_paused_until' => ['sometimes', 'nullable', 'date'],
            'status' => ['sometimes', Rule::enum(InvoiceStatus::class)],
        ]);

        $before = $invoice->only(['due_date', 'external_reference', 'description', 'collections_paused_until', 'status']);

        $metaFields = array_intersect_key($validated, array_flip([
            'due_date',
            'external_reference',
            'description',
            'collections_paused_until',
        ]));

        if ($metaFields !== []) {
            $invoice->fill($metaFields)->save();
        }

        if (isset($validated['status'])) {
            try {
                $this->stateService->transition(
                    $invoice,
                    InvoiceStatus::from($validated['status']),
                    $organization->timezone
                );
            } catch (DomainException $e) {
                return response()->json(['message' => $e->getMessage()], 422);
            }
        } elseif (isset($metaFields['due_date']) && ! $invoice->status->isTerminal() && $invoice->status !== InvoiceStatus::Draft) {
            $invoice->status = $this->stateService->resolveBalanceDrivenStatus($invoice, $organization->timezone);
            $invoice->save();
        }

        $invoice->load('customer:id,company_name,email,collections_paused');

        $this->auditLogger->log(
            organizationId: $organization->id,
            action: 'invoice.updated',
            entityType: 'invoice',
            entityId: $invoice->id,
            beforeData: $before,
            afterData: [
                'due_date' => $invoice->due_date->toDateString(),
                'status' => $invoice->status->value,
            ],
            userId: $actor->id,
            request: $request,
        );

        $todayLocal = Carbon::now($organization->timezone)->startOfDay();

        return response()->json([
            'invoice' => $this->serializeInvoice($invoice, $todayLocal),
        ]);
    }

    public function recordPayment(Request $request, int $invoiceId): JsonResponse
    {
        $actor = $request->user();

        if (! $actor instanceof User) {
            abort(401);
        }

        $validated = $request->validate([
            'amount' => ['required', 'numeric', 'gt:0'],
            'payment_date' => ['required', 'date'],
            'reference' => ['nullable', 'string', 'max:120'],
            'notes' => ['nullable', 'string', 'max:1000'],
            'receipt' => ['nullable', 'file', 'mimes:pdf,png,jpg,jpeg,webp', 'max:5120'],
        ]);

        $organization = $this->tenantContext->organization();
        $receiptPath = null;
        $receiptOriginalName = null;
        $receiptMimeType = null;

        $receiptFile = $request->file('receipt');
        if ($receiptFile instanceof UploadedFile) {
            $extension = strtolower($receiptFile->getClientOriginalExtension() ?: 'bin');
            $receiptPath = "receipts/org_{$organization->id}/".Str::uuid()->toString().".{$extension}";
            $receiptOriginalName = mb_substr($receiptFile->getClientOriginalName(), 0, 255);
            $receiptMimeType = $receiptFile->getClientMimeType();
            Storage::disk('local')->put($receiptPath, $receiptFile->get());
        }

        try {
            $payment = $this->ledgerService->recordPayment(
                organization: $organization,
                invoiceId: $invoiceId,
                amount: $validated['amount'],
                paymentDate: $validated['payment_date'],
                reference: $validated['reference'] ?? null,
                notes: $validated['notes'] ?? null,
                source: PaymentSource::Manual,
                actor: $actor,
                request: $request,
                receiptPath: $receiptPath,
                receiptOriginalName: $receiptOriginalName,
                receiptMimeType: $receiptMimeType,
            );
        } catch (DomainException $e) {
            if ($receiptPath !== null) {
                Storage::disk('local')->delete($receiptPath);
            }

            return response()->json(['message' => $e->getMessage()], 422);
        }

        $invoice = Invoice::query()
            ->with('customer:id,company_name,email,collections_paused')
            ->findOrFail($invoiceId);

        $todayLocal = Carbon::now($organization->timezone)->startOfDay();

        return response()->json([
            'payment' => [
                'id' => $payment->id,
                'entry_type' => $payment->entry_type->value,
                'amount' => MoneyMath::toDisplay($payment->amount),
                'currency' => $payment->currency,
                'payment_date' => $payment->payment_date->toDateString(),
                'reference' => $payment->reference,
                'has_receipt' => $payment->receipt_path !== null,
                'receipt_name' => $payment->receipt_original_name,
            ],
            'invoice' => $this->serializeInvoice($invoice, $todayLocal),
        ], 201);
    }

    public function downloadReceipt(int $paymentId): StreamedResponse|JsonResponse
    {
        $payment = Payment::query()->findOrFail($paymentId);

        /** @var FilesystemAdapter $disk */
        $disk = Storage::disk('local');

        if ($payment->receipt_path === null || ! $disk->exists($payment->receipt_path)) {
            return response()->json(['message' => 'No receipt file attached to this ledger entry.'], 404);
        }

        $filename = $payment->receipt_original_name ?? "receipt-payment-{$payment->id}";

        return $disk->download($payment->receipt_path, $filename);
    }

    public function reversePayment(Request $request, int $paymentId): JsonResponse
    {
        $actor = $request->user();

        if (! $actor instanceof User) {
            abort(401);
        }

        $validated = $request->validate([
            'reason' => ['required', 'string', 'min:3', 'max:500'],
        ]);

        $organization = $this->tenantContext->organization();

        try {
            $reversal = $this->ledgerService->reversePayment(
                organization: $organization,
                paymentId: $paymentId,
                reason: $validated['reason'],
                actor: $actor,
                request: $request,
            );
        } catch (DomainException $e) {
            return response()->json(['message' => $e->getMessage()], 422);
        }

        $invoice = Invoice::query()
            ->with('customer:id,company_name,email,collections_paused')
            ->findOrFail($reversal->invoice_id);

        $todayLocal = Carbon::now($organization->timezone)->startOfDay();

        return response()->json([
            'reversal' => [
                'id' => $reversal->id,
                'entry_type' => $reversal->entry_type->value,
                'reversed_payment_id' => $reversal->reversed_payment_id,
                'amount' => MoneyMath::toDisplay($reversal->amount),
                'currency' => $reversal->currency,
                'payment_date' => $reversal->payment_date->toDateString(),
                'notes' => $reversal->notes,
            ],
            'invoice' => $this->serializeInvoice($invoice, $todayLocal),
        ], 201);
    }

    /**
     * @return array<string, mixed>
     */
    private function serializeInvoice(Invoice $invoice, Carbon $todayLocal): array
    {
        return [
            'id' => $invoice->id,
            'customer_id' => $invoice->customer_id,
            'customer' => $invoice->customer !== null ? [
                'id' => $invoice->customer->id,
                'company_name' => $invoice->customer->company_name,
                'email' => $invoice->customer->email,
                'collections_paused' => $invoice->customer->collections_paused,
            ] : null,
            'invoice_number' => $invoice->invoice_number,
            'external_reference' => $invoice->external_reference,
            'issue_date' => $invoice->issue_date->toDateString(),
            'due_date' => $invoice->due_date->toDateString(),
            'currency' => $invoice->currency,
            'total_amount' => MoneyMath::toDisplay($invoice->total_amount),
            'paid_amount' => MoneyMath::toDisplay($invoice->paid_amount),
            'outstanding_amount' => MoneyMath::toDisplay($invoice->outstanding_amount),
            'status' => $invoice->status->value,
            'days_overdue' => $invoice->daysOverdue($todayLocal),
            'collections_paused_until' => $invoice->collections_paused_until?->toIso8601String(),
            'description' => $invoice->description,
            'source' => $invoice->source->value,
        ];
    }
}
