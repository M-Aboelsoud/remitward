<?php

declare(strict_types=1);

namespace App\Http\Controllers\Api\V1;

use App\Domains\Audit\Services\AuditLogger;
use App\Domains\Onboarding\Services\SampleWorkspaceService;
use App\Http\Controllers\Controller;
use App\Models\User;
use App\Support\Enums\OnboardingStep;
use App\Support\Tenancy\TenantContext;
use DomainException;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;

final class OnboardingController extends Controller
{
    public function __construct(
        private readonly TenantContext $tenantContext,
        private readonly AuditLogger $auditLogger,
        private readonly SampleWorkspaceService $sampleWorkspaceService,
    ) {}

    public function loadSampleData(Request $request): JsonResponse
    {
        $actor = $request->user();

        if (! $actor instanceof User) {
            abort(401);
        }

        try {
            $counts = $this->sampleWorkspaceService->seed(
                $this->tenantContext->organization(),
                $actor,
                $request,
            );
        } catch (DomainException $e) {
            return response()->json(['message' => $e->getMessage()], 422);
        }

        return response()->json([
            'message' => 'Sample workspace data loaded.',
            'seeded' => $counts,
        ], 201);
    }

    public function clearSampleData(Request $request): JsonResponse
    {
        $actor = $request->user();

        if (! $actor instanceof User) {
            abort(401);
        }

        $counts = $this->sampleWorkspaceService->clear(
            $this->tenantContext->organization(),
            $actor,
            $request,
        );

        return response()->json([
            'message' => 'Sample workspace data cleared.',
            'removed' => $counts,
        ]);
    }

    public function state(): JsonResponse
    {
        $organization = $this->tenantContext->organization();
        $currentOrder = $organization->onboarding_step->order();

        $steps = [
            [
                'key' => OnboardingStep::CompanyProfile->value,
                'label' => 'Company Profile',
                'required' => true,
                'completed' => $currentOrder > OnboardingStep::CompanyProfile->order(),
            ],
            [
                'key' => OnboardingStep::DataIngest->value,
                'label' => 'Import Invoices or Sample Workspace',
                'required' => false,
                'completed' => $currentOrder > OnboardingStep::DataIngest->order(),
            ],
            [
                'key' => OnboardingStep::CollectionPolicy->value,
                'label' => 'Collection Cadence & Tone',
                'required' => false,
                'completed' => $currentOrder > OnboardingStep::CollectionPolicy->order(),
            ],
            [
                'key' => OnboardingStep::FirstApproval->value,
                'label' => 'Approval Queue Walkthrough',
                'required' => false,
                'completed' => $organization->onboarding_step === OnboardingStep::Completed,
            ],
        ];

        return response()->json([
            'onboarding' => [
                'current_step' => $organization->onboarding_step->value,
                'is_completed' => $organization->onboarding_completed_at !== null,
                'completed_at' => $organization->onboarding_completed_at,
                'has_sample_data' => $organization->has_sample_data,
                'steps' => $steps,
            ],
            'organization' => [
                'id' => $organization->id,
                'name' => $organization->name,
                'business_type' => $organization->business_type,
                'country' => $organization->country,
                'timezone' => $organization->timezone,
                'default_currency' => $organization->default_currency,
                'sender_name' => $organization->sender_name,
                'reply_to_email' => $organization->reply_to_email,
            ],
        ]);
    }

    public function updateStep(Request $request): JsonResponse
    {
        $user = $request->user();

        if (! $user instanceof User) {
            abort(401);
        }

        $validated = $request->validate([
            'step' => ['required', Rule::enum(OnboardingStep::class)],
            'action' => ['sometimes', 'string', Rule::in(['complete', 'skip'])],
            'name' => ['sometimes', 'string', 'max:120'],
            'business_type' => ['sometimes', 'nullable', 'string', 'max:64'],
            'country' => ['sometimes', 'nullable', 'string', 'size:2', 'uppercase'],
            'timezone' => ['sometimes', 'string', 'timezone:all'],
            'default_currency' => ['sometimes', 'string', 'size:3', 'uppercase'],
            'sender_name' => ['sometimes', 'nullable', 'string', 'max:120'],
            'reply_to_email' => ['sometimes', 'nullable', 'email', 'max:255'],
        ]);

        $targetStep = OnboardingStep::from($validated['step']);
        $action = $validated['action'] ?? 'complete';
        $organization = $this->tenantContext->organization();

        if ($targetStep === OnboardingStep::CompanyProfile && $action === 'skip') {
            return response()->json([
                'message' => 'Company profile is required before continuing onboarding.',
            ], 422);
        }

        if (
            $targetStep === OnboardingStep::Completed
            && $organization->onboarding_step === OnboardingStep::CompanyProfile
        ) {
            return response()->json([
                'message' => 'Complete your company profile before finishing onboarding.',
            ], 422);
        }

        $previousStep = $organization->onboarding_step->value;

        $profileFields = array_intersect_key($validated, array_flip([
            'name',
            'business_type',
            'country',
            'timezone',
            'default_currency',
            'sender_name',
            'reply_to_email',
        ]));

        if ($profileFields !== []) {
            $organization->fill($profileFields);
        }

        $nextStep = $targetStep === OnboardingStep::Completed
            ? OnboardingStep::Completed
            : $targetStep->next();

        if ($nextStep->order() > $organization->onboarding_step->order()) {
            $organization->onboarding_step = $nextStep;
        }

        if (
            $organization->onboarding_step === OnboardingStep::Completed
            && $organization->onboarding_completed_at === null
        ) {
            $organization->onboarding_completed_at = now();
        }

        $organization->save();

        $this->auditLogger->log(
            organizationId: $organization->id,
            action: 'onboarding.step_updated',
            entityType: 'organization',
            entityId: $organization->id,
            beforeData: ['onboarding_step' => $previousStep],
            afterData: [
                'submitted_step' => $targetStep->value,
                'action' => $action,
                'onboarding_step' => $organization->onboarding_step->value,
            ],
            userId: $user->id,
            request: $request,
        );

        return $this->state();
    }
}
