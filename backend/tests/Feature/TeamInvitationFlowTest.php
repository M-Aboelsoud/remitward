<?php

declare(strict_types=1);

use App\Domains\Organizations\Models\OrganizationMembership;
use App\Models\User;
use Database\Seeders\PlanSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;

uses(RefreshDatabase::class);

beforeEach(function (): void {
    $this->seed(PlanSeeder::class);
});

test('invited colleague without an account can preview invitation, register with locked email, and join workspace', function (): void {
    $ownerReg = $this->postJson('/api/v1/auth/register', [
        'name' => 'Workspace Owner',
        'email' => 'owner@inviteflow.test',
        'password' => 'StrongPass123!',
        'password_confirmation' => 'StrongPass123!',
        'organization_name' => 'Apex Industrial WLL',
    ])->assertCreated();

    $ownerToken = $ownerReg->json('token');
    $orgId = (int) $ownerReg->json('organization.id');

    $inviteRes = $this->withToken($ownerToken)
        ->withHeader('X-Organization-Id', (string) $orgId)
        ->postJson('/api/v1/team/invitations', [
            'email' => 'finance.lead@inviteflow.test',
            'role' => 'finance',
        ])
        ->assertCreated();

    $inviteToken = (string) $inviteRes->json('invitation.invite_token');
    expect((string) $inviteRes->json('invitation.invite_url'))->toContain('/accept-invite?token=');

    // Public preview confirms organization, role, and that user_exists is false
    $this->getJson('/api/v1/invitations/preview?token='.$inviteToken)
        ->assertOk()
        ->assertJsonPath('invitation.email', 'finance.lead@inviteflow.test')
        ->assertJsonPath('invitation.role', 'finance')
        ->assertJsonPath('invitation.user_exists', false)
        ->assertJsonPath('invitation.organization.name', 'Apex Industrial WLL');

    // Colleague completes streamlined registration + acceptance in one atomic step
    $joinRes = $this->postJson('/api/v1/invitations/accept-new', [
        'token' => $inviteToken,
        'name' => 'Tariq Finance',
        'password' => 'FinancePass123!',
        'password_confirmation' => 'FinancePass123!',
    ])
        ->assertCreated()
        ->assertJsonPath('organization.id', $orgId)
        ->assertJsonPath('organization.role', 'finance');

    $colleagueToken = (string) $joinRes->json('token');

    // Colleague immediately has authenticated access to the workspace
    $this->withToken($colleagueToken)
        ->withHeader('X-Organization-Id', (string) $orgId)
        ->getJson('/api/v1/dashboard/summary')
        ->assertOk();

    // Token cannot be reused after acceptance
    $this->getJson('/api/v1/invitations/preview?token='.$inviteToken)
        ->assertNotFound();
});

test('invited colleague who already has a RemitWard account sees user_exists true and joins cleanly', function (): void {
    $ownerReg = $this->postJson('/api/v1/auth/register', [
        'name' => 'Org One Owner',
        'email' => 'one@inviteflow.test',
        'password' => 'StrongPass123!',
        'password_confirmation' => 'StrongPass123!',
        'organization_name' => 'Entity One',
    ])->assertCreated();

    $existingReg = $this->postJson('/api/v1/auth/register', [
        'name' => 'External Auditor',
        'email' => 'auditor@inviteflow.test',
        'password' => 'StrongPass123!',
        'password_confirmation' => 'StrongPass123!',
        'organization_name' => 'Auditor Personal Co',
    ])->assertCreated();

    $orgOneId = (int) $ownerReg->json('organization.id');

    $inviteRes = $this->withToken((string) $ownerReg->json('token'))
        ->withHeader('X-Organization-Id', (string) $orgOneId)
        ->postJson('/api/v1/team/invitations', [
            'email' => 'auditor@inviteflow.test',
            'role' => 'read_only',
        ])
        ->assertCreated();

    $inviteToken = (string) $inviteRes->json('invitation.invite_token');

    $this->getJson('/api/v1/invitations/preview?token='.$inviteToken)
        ->assertOk()
        ->assertJsonPath('invitation.user_exists', true);

    $this->app['auth']->forgetGuards();

    $this->withToken((string) $existingReg->json('token'))
        ->postJson('/api/v1/invitations/accept', ['token' => $inviteToken])
        ->assertOk()
        ->assertJsonPath('organization.id', $orgOneId)
        ->assertJsonPath('organization.role', 'read_only');

    $auditor = User::query()->where('email', 'auditor@inviteflow.test')->firstOrFail();
    expect(OrganizationMembership::query()->where('user_id', $auditor->id)->count())->toBe(2);
});
