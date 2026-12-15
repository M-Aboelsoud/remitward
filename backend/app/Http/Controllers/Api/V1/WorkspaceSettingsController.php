<?php

declare(strict_types=1);

namespace App\Http\Controllers\Api\V1;

use App\Domains\Audit\Services\AuditLogger;
use App\Domains\Collections\Models\CollectionTask;
use App\Domains\Organizations\Models\Organization;
use App\Domains\Organizations\Models\OrganizationInvitation;
use App\Http\Controllers\Controller;
use App\Models\User;
use App\Support\Enums\CollectionTaskStatus;
use App\Support\Tenancy\TenantContext;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;

final class WorkspaceSettingsController extends Controller
{
    public function __construct(
        private readonly TenantContext $tenantContext,
        private readonly AuditLogger $auditLogger,
    ) {}

    public function show(): JsonResponse
    {
        return response()->json([
            'workspace' => $this->serialize($this->tenantContext->organization()),
        ]);
    }

    public function update(Request $request): JsonResponse
    {
        $actor = $request->user();

        if (! $actor instanceof User) {
            abort(401);
        }

        $organization = $this->tenantContext->organization();

        $validated = $request->validate([
            'name' => ['sometimes', 'string', 'min:2', 'max:160'],
            'business_type' => ['sometimes', 'nullable', 'string', 'max:120'],
            'description' => ['sometimes', 'nullable', 'string', 'max:1000'],
            'tax_id' => ['sometimes', 'nullable', 'string', 'max:80'],
            'country' => ['sometimes', 'string', 'size:2', 'uppercase'],
            'default_currency' => ['sometimes', 'string', 'size:3', 'uppercase'],
            'timezone' => ['sometimes', 'timezone:all'],
            'sender_name' => ['sometimes', 'nullable', 'string', 'max:120'],
            'reply_to_email' => ['sometimes', 'nullable', 'email', 'max:255'],
            'payment_instructions' => ['sometimes', 'nullable', 'string', 'max:2000'],
            'payment_link' => ['sometimes', 'nullable', 'url', 'max:500'],
        ]);

        if (isset($validated['reply_to_email'])) {
            $validated['reply_to_email'] = strtolower($validated['reply_to_email']);
        }

        $before = $organization->only(array_keys($validated));
        $organization->fill($validated)->save();

        $this->auditLogger->log(
            organizationId: $organization->id,
            action: 'organization.settings_updated',
            entityType: 'organization',
            entityId: $organization->id,
            beforeData: $before,
            afterData: $organization->only(array_keys($validated)),
            userId: $actor->id,
            request: $request,
        );

        return response()->json([
            'workspace' => $this->serialize($organization->refresh()),
        ]);
    }

    public function uploadLogo(Request $request): JsonResponse
    {
        $actor = $request->user();

        if (! $actor instanceof User) {
            abort(401);
        }

        $request->validate([
            'logo' => ['required', 'image', 'mimes:png,jpg,jpeg,webp', 'max:2048'],
        ]);

        $file = $request->file('logo');

        if (! $file instanceof UploadedFile) {
            return response()->json(['message' => 'A valid logo image file is required.'], 422);
        }

        $organization = $this->tenantContext->organization();
        $extension = strtolower($file->getClientOriginalExtension() ?: 'png');
        $path = "logos/org_{$organization->id}/".Str::uuid()->toString().".{$extension}";

        Storage::disk('public')->put($path, $file->get());

        if ($organization->logo_path !== null && Storage::disk('public')->exists($organization->logo_path)) {
            Storage::disk('public')->delete($organization->logo_path);
        }

        $organization->logo_path = $path;
        $organization->save();

        $this->auditLogger->log(
            organizationId: $organization->id,
            action: 'organization.logo_updated',
            entityType: 'organization',
            entityId: $organization->id,
            afterData: ['logo_path' => $path],
            userId: $actor->id,
            request: $request,
        );

        return response()->json([
            'workspace' => $this->serialize($organization->refresh()),
        ]);
    }

    public function deleteLogo(Request $request): JsonResponse
    {
        $actor = $request->user();

        if (! $actor instanceof User) {
            abort(401);
        }

        $organization = $this->tenantContext->organization();

        if ($organization->logo_path !== null) {
            if (Storage::disk('public')->exists($organization->logo_path)) {
                Storage::disk('public')->delete($organization->logo_path);
            }

            $organization->logo_path = null;
            $organization->save();

            $this->auditLogger->log(
                organizationId: $organization->id,
                action: 'organization.logo_removed',
                entityType: 'organization',
                entityId: $organization->id,
                userId: $actor->id,
                request: $request,
            );
        }

        return response()->json([
            'workspace' => $this->serialize($organization->refresh()),
        ]);
    }

    /**
     * @return array<string, mixed>
     */
    private function serialize(Organization $organization): array
    {
        return [
            'id' => $organization->id,
            'name' => $organization->name,
            'slug' => $organization->slug,
            'logo_url' => $organization->logo_path !== null
                ? asset('storage/'.ltrim($organization->logo_path, '/'))
                : null,
            'business_type' => $organization->business_type,
            'description' => $organization->description,
            'tax_id' => $organization->tax_id,
            'country' => $organization->country,
            'default_currency' => $organization->default_currency,
            'timezone' => $organization->timezone,
            'sender_name' => $organization->sender_name,
            'reply_to_email' => $organization->reply_to_email,
            'payment_instructions' => $organization->payment_instructions,
            'payment_link' => $organization->payment_link,
        ];
    }

    public function destroy(Request $request): JsonResponse
    {
        $actor = $request->user();

        if (! $actor instanceof User) {
            abort(401);
        }

        $organization = $this->tenantContext->organization();

        $validated = $request->validate([
            'confirmation_name' => ['required', 'string'],
            'password' => ['required', 'string'],
        ]);

        if (trim($validated['confirmation_name']) !== $organization->name) {
            return response()->json([
                'message' => 'Workspace name confirmation does not match.',
            ], 422);
        }

        if (! Hash::check($validated['password'], $actor->password)) {
            return response()->json([
                'message' => 'Incorrect account password.',
            ], 422);
        }

        $subscription = $organization->activeSubscription()->with('plan')->first();
        if (
            $subscription !== null
            && ($subscription->plan->monthly_price_cents ?? 0) > 0
            && ! $subscription->cancel_at_period_end
        ) {
            return response()->json([
                'message' => 'Please cancel your active paid subscription in Billing & Plans before closing this workspace.',
            ], 422);
        }

        DB::transaction(function () use ($organization, $actor, $request): void {
            CollectionTask::query()
                ->where('organization_id', $organization->id)
                ->whereIn('status', [
                    CollectionTaskStatus::PendingApproval->value,
                    CollectionTaskStatus::Approved->value,
                ])
                ->update([
                    'status' => CollectionTaskStatus::Suppressed->value,
                ]);

            OrganizationInvitation::query()
                ->where('organization_id', $organization->id)
                ->delete();

            $this->auditLogger->log(
                organizationId: $organization->id,
                action: 'organization.deleted',
                entityType: 'organization',
                entityId: $organization->id,
                beforeData: ['name' => $organization->name, 'slug' => $organization->slug],
                userId: $actor->id,
                request: $request,
            );

            $organization->forceFill([
                'deleted_by_user_id' => $actor->id,
            ])->save();

            $organization->delete();
        });

        return response()->json([
            'message' => 'Workspace closed and scheduled for permanent purge after 30 days.',
        ]);
    }
}
