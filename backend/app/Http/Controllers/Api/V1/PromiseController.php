<?php

declare(strict_types=1);

namespace App\Http\Controllers\Api\V1;

use App\Domains\Collections\Models\PaymentPromise;
use App\Domains\Collections\Services\PromiseAndDisputeService;
use App\Http\Controllers\Controller;
use App\Models\User;
use App\Support\Enums\PaymentPromiseStatus;
use App\Support\Finance\MoneyMath;
use App\Support\Tenancy\TenantContext;
use DomainException;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;

final class PromiseController extends Controller
{
    public function __construct(
        private readonly TenantContext $tenantContext,
        private readonly PromiseAndDisputeService $service,
    ) {}

    public function index(Request $request): JsonResponse
    {
        $status = $request->query('status');
        $invoiceId = $request->query('invoice_id');

        $query = PaymentPromise::query()
            ->with([
                'customer:id,company_name',
                'invoice:id,invoice_number,outstanding_amount,status',
                'recordedBy:id,name',
            ])
            ->orderBy('promised_date')
            ->orderByDesc('id');

        if (is_string($status) && PaymentPromiseStatus::tryFrom($status) !== null) {
            $query->where('status', $status);
        }

        if (is_string($invoiceId) && ctype_digit($invoiceId)) {
            $query->where('invoice_id', (int) $invoiceId);
        }

        $items = $query->limit(100)->get()->map(static fn (PaymentPromise $p): array => [
            'id' => $p->id,
            'invoice_id' => $p->invoice_id,
            'invoice_number' => $p->invoice->invoice_number ?? null,
            'customer_id' => $p->customer_id,
            'customer_name' => $p->customer->company_name ?? 'Unknown',
            'promised_amount' => MoneyMath::toDisplay($p->promised_amount),
            'currency' => $p->currency,
            'promised_date' => $p->promised_date->toDateString(),
            'status' => $p->status->value,
            'notes' => $p->notes,
            'recorded_by' => $p->recordedBy->name ?? 'System',
            'resolved_at' => $p->resolved_at?->toIso8601String(),
            'created_at' => $p->created_at?->toIso8601String(),
        ])->values();

        return response()->json(['data' => $items]);
    }

    public function store(Request $request, int $invoiceId): JsonResponse
    {
        $actor = $request->user();

        if (! $actor instanceof User) {
            abort(401);
        }

        $validated = $request->validate([
            'promised_amount' => ['required', 'numeric', 'gt:0'],
            'promised_date' => ['required', 'date'],
            'notes' => ['nullable', 'string', 'max:1000'],
        ]);

        try {
            $promise = $this->service->createPromise(
                organization: $this->tenantContext->organization(),
                invoiceId: $invoiceId,
                promisedAmount: $validated['promised_amount'],
                promisedDate: $validated['promised_date'],
                notes: $validated['notes'] ?? null,
                actor: $actor,
                request: $request,
            );
        } catch (DomainException $e) {
            return response()->json(['message' => $e->getMessage()], 422);
        }

        return response()->json([
            'promise' => [
                'id' => $promise->id,
                'invoice_id' => $promise->invoice_id,
                'promised_amount' => MoneyMath::toDisplay($promise->promised_amount),
                'currency' => $promise->currency,
                'promised_date' => $promise->promised_date->toDateString(),
                'status' => $promise->status->value,
                'notes' => $promise->notes,
            ],
        ], 201);
    }

    public function updateStatus(Request $request, int $promiseId): JsonResponse
    {
        $actor = $request->user();

        if (! $actor instanceof User) {
            abort(401);
        }

        $validated = $request->validate([
            'status' => ['required', Rule::in([
                PaymentPromiseStatus::Kept->value,
                PaymentPromiseStatus::Broken->value,
                PaymentPromiseStatus::Cancelled->value,
            ])],
            'notes' => ['nullable', 'string', 'max:1000'],
        ]);

        try {
            $promise = $this->service->updatePromiseStatus(
                organization: $this->tenantContext->organization(),
                promiseId: $promiseId,
                nextStatus: PaymentPromiseStatus::from($validated['status']),
                notes: $validated['notes'] ?? null,
                actor: $actor,
                request: $request,
            );
        } catch (DomainException $e) {
            return response()->json(['message' => $e->getMessage()], 422);
        }

        return response()->json([
            'promise' => [
                'id' => $promise->id,
                'status' => $promise->status->value,
                'resolved_at' => $promise->resolved_at?->toIso8601String(),
            ],
        ]);
    }
}
