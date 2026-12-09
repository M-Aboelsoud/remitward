<?php

declare(strict_types=1);

namespace App\Http\Controllers\Api\V1;

use App\Domains\Collections\Models\Dispute;
use App\Domains\Collections\Services\PromiseAndDisputeService;
use App\Http\Controllers\Controller;
use App\Models\User;
use App\Support\Enums\DisputeReason;
use App\Support\Enums\DisputeStatus;
use App\Support\Finance\MoneyMath;
use App\Support\Tenancy\TenantContext;
use DomainException;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;

final class DisputeController extends Controller
{
    public function __construct(
        private readonly TenantContext $tenantContext,
        private readonly PromiseAndDisputeService $service,
    ) {}

    public function index(Request $request): JsonResponse
    {
        $status = $request->query('status');
        $invoiceId = $request->query('invoice_id');

        $query = Dispute::query()
            ->with([
                'customer:id,company_name',
                'invoice:id,invoice_number,currency,outstanding_amount,status',
                'openedBy:id,name',
                'resolvedBy:id,name',
            ])
            ->orderByDesc('id');

        if (is_string($status) && DisputeStatus::tryFrom($status) !== null) {
            $query->where('status', $status);
        }

        if (is_string($invoiceId) && ctype_digit($invoiceId)) {
            $query->where('invoice_id', (int) $invoiceId);
        }

        $items = $query->limit(100)->get()->map(static fn (Dispute $d): array => [
            'id' => $d->id,
            'invoice_id' => $d->invoice_id,
            'invoice_number' => $d->invoice->invoice_number ?? null,
            'outstanding_amount' => $d->invoice !== null
                ? MoneyMath::toDisplay($d->invoice->outstanding_amount)
                : '0.00',
            'currency' => $d->invoice->currency ?? 'USD',
            'customer_id' => $d->customer_id,
            'customer_name' => $d->customer->company_name ?? 'Unknown',
            'reason_code' => $d->reason_code->value,
            'summary' => $d->summary,
            'status' => $d->status->value,
            'opened_by' => $d->openedBy->name ?? 'System',
            'resolved_by' => $d->resolvedBy->name ?? null,
            'resolution_notes' => $d->resolution_notes,
            'resolved_at' => $d->resolved_at?->toIso8601String(),
            'created_at' => $d->created_at?->toIso8601String(),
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
            'reason_code' => ['required', Rule::enum(DisputeReason::class)],
            'summary' => ['required', 'string', 'min:5', 'max:2000'],
        ]);

        try {
            $dispute = $this->service->openDispute(
                organization: $this->tenantContext->organization(),
                invoiceId: $invoiceId,
                reasonCode: DisputeReason::from($validated['reason_code']),
                summary: $validated['summary'],
                actor: $actor,
                request: $request,
            );
        } catch (DomainException $e) {
            return response()->json(['message' => $e->getMessage()], 422);
        }

        return response()->json([
            'dispute' => [
                'id' => $dispute->id,
                'invoice_id' => $dispute->invoice_id,
                'reason_code' => $dispute->reason_code->value,
                'summary' => $dispute->summary,
                'status' => $dispute->status->value,
            ],
        ], 201);
    }

    public function resolve(Request $request, int $disputeId): JsonResponse
    {
        $actor = $request->user();

        if (! $actor instanceof User) {
            abort(401);
        }

        $validated = $request->validate([
            'status' => ['required', Rule::in([
                DisputeStatus::Resolved->value,
                DisputeStatus::Dismissed->value,
            ])],
            'resolution_notes' => ['required', 'string', 'min:3', 'max:2000'],
        ]);

        try {
            $dispute = $this->service->resolveDispute(
                organization: $this->tenantContext->organization(),
                disputeId: $disputeId,
                resolutionStatus: DisputeStatus::from($validated['status']),
                resolutionNotes: $validated['resolution_notes'],
                actor: $actor,
                request: $request,
            );
        } catch (DomainException $e) {
            return response()->json(['message' => $e->getMessage()], 422);
        }

        return response()->json([
            'dispute' => [
                'id' => $dispute->id,
                'status' => $dispute->status->value,
                'resolution_notes' => $dispute->resolution_notes,
                'resolved_at' => $dispute->resolved_at?->toIso8601String(),
            ],
        ]);
    }
}
