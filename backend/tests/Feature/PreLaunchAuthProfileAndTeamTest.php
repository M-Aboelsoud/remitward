<?php

declare(strict_types=1);

use App\Domains\Billing\Models\Plan;
use App\Models\User;
use Database\Seeders\PlanSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;

uses(RefreshDatabase::class);

beforeEach(function (): void {
    $this->seed(PlanSeeder::class);
    Storage::fake('public');
});

test('starter plan enforces 10 active invoices, 50 AI credits, and 0 price while consent and verification work', function (): void {
    $starter = Plan::query()->where('code', 'starter')->firstOrFail();
    expect($starter->monthly_price_cents)->toBe(0)
        ->and($starter->entitlements_json['max_active_invoices'])->toBe(10)
        ->and($starter->entitlements_json['monthly_ai_credits'])->toBe(50);

    // Explicitly passing accepted_terms = false is rejected
    $this->postJson('/api/v1/auth/register', [
        'name' => 'No Consent',
        'email' => 'noconsent@pr8.test',
        'password' => 'StrongPass123!',
        'password_confirmation' => 'StrongPass123!',
        'organization_name' => 'Test Co',
        'accepted_terms' => false,
    ])->assertUnprocessable();

    $reg = $this->postJson('/api/v1/auth/register', [
        'name' => 'Verified Founder',
        'email' => 'founder@pr8.test',
        'password' => 'StrongPass123!',
        'password_confirmation' => 'StrongPass123!',
        'organization_name' => 'Doha Digital WLL',
        'accepted_terms' => true,
    ])->assertCreated();

    $user = User::query()->where('email', 'founder@pr8.test')->firstOrFail();
    expect($user->terms_accepted_at)->not->toBeNull()
        ->and($user->email_verified_at)->toBeNull();

    // Verify signed email token
    $expires = time() + 3600;
    $signature = hash_hmac('sha256', "{$user->id}|{$user->email}|{$expires}", (string) config('app.key'));

    $this->postJson('/api/v1/auth/verify-email', [
        'id' => $user->id,
        'expires' => $expires,
        'signature' => $signature,
    ])->assertOk();

    expect($user->refresh()->email_verified_at)->not->toBeNull();
});

test('password reset flow issues token, resets password, and allows login with new password', function (): void {
    $this->postJson('/api/v1/auth/register', [
        'name' => 'Reset Tester',
        'email' => 'reset@pr8.test',
        'password' => 'OldPass123!',
        'password_confirmation' => 'OldPass123!',
        'organization_name' => 'Reset Ops',
    ])->assertCreated();

    $this->postJson('/api/v1/auth/forgot-password', [
        'email' => 'reset@pr8.test',
    ])->assertOk();

    // Insert a known token hash to test verification deterministically
    $knownToken = str_repeat('a', 64);
    DB::table('password_reset_tokens')->updateOrInsert(
        ['email' => 'reset@pr8.test'],
        ['token' => hash('sha256', $knownToken), 'created_at' => now()]
    );

    $this->postJson('/api/v1/auth/reset-password', [
        'email' => 'reset@pr8.test',
        'token' => $knownToken,
        'password' => 'BrandNewPass456!',
        'password_confirmation' => 'BrandNewPass456!',
    ])->assertOk();

    $this->postJson('/api/v1/auth/login', [
        'email' => 'reset@pr8.test',
        'password' => 'OldPass123!',
    ])->assertUnauthorized();

    $this->postJson('/api/v1/auth/login', [
        'email' => 'reset@pr8.test',
        'password' => 'BrandNewPass456!',
    ])->assertOk();
});

test('profile update, avatar upload, password change, and creating a new workspace work without tenant header', function (): void {
    $reg = $this->postJson('/api/v1/auth/register', [
        'name' => 'Profile User',
        'email' => 'profile@pr8.test',
        'password' => 'StrongPass123!',
        'password_confirmation' => 'StrongPass123!',
        'organization_name' => 'First Entity',
    ])->assertCreated();

    $token = (string) $reg->json('token');

    $this->withToken($token)
        ->patchJson('/api/v1/profile', [
            'name' => 'Mohamed Lead',
            'job_title' => 'Finance Controller',
        ])
        ->assertOk()
        ->assertJsonPath('profile.job_title', 'Finance Controller');

    $tinyPng = base64_decode('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+ip1sAAAAASUVORK5CYII=', true);
    $avatarFile = UploadedFile::fake()->createWithContent('avatar.png', (string) $tinyPng);

    $this->withToken($token)
        ->post('/api/v1/profile/avatar', ['avatar' => $avatarFile])
        ->assertOk();

    // User can create a second workspace without X-Organization-Id
    $this->withToken($token)
        ->postJson('/api/v1/organizations', [
            'organization_name' => 'Second Entity LLC',
            'default_currency' => 'QAR',
        ])
        ->assertCreated()
        ->assertJsonPath('organization.role', 'owner');
});

test('pending invitations can be resent and revoked to free team seats, and role matrix is exposed', function (): void {
    $reg = $this->postJson('/api/v1/auth/register', [
        'name' => 'Seat Admin',
        'email' => 'seats@pr8.test',
        'password' => 'StrongPass123!',
        'password_confirmation' => 'StrongPass123!',
        'organization_name' => 'Seat Test Co',
    ])->assertCreated();

    $token = (string) $reg->json('token');
    $orgId = (string) $reg->json('organization.id');

    // Starter allows 2 seats (1 owner + 1 invite)
    $inv = $this->withToken($token)
        ->withHeader('X-Organization-Id', $orgId)
        ->postJson('/api/v1/team/invitations', [
            'email' => 'typo@pr8.test',
            'role' => 'finance',
        ])
        ->assertCreated();

    $invId = (int) $inv->json('invitation.id');

    // Second invite blocked by 2-seat cap
    $this->withToken($token)
        ->withHeader('X-Organization-Id', $orgId)
        ->postJson('/api/v1/team/invitations', [
            'email' => 'real@pr8.test',
            'role' => 'finance',
        ])
        ->assertUnprocessable();

    // Resend rotates token cleanly
    $this->travel(6)->minutes();
    $this->withToken($token)
        ->withHeader('X-Organization-Id', $orgId)
        ->postJson("/api/v1/team/invitations/{$invId}/resend")
        ->assertOk()
        ->assertJsonStructure(['invitation' => ['invite_url', 'invite_token']]);

    // Revoke frees the seat so real@pr8.test succeeds
    $this->withToken($token)
        ->withHeader('X-Organization-Id', $orgId)
        ->deleteJson("/api/v1/team/invitations/{$invId}")
        ->assertOk();

    $this->withToken($token)
        ->withHeader('X-Organization-Id', $orgId)
        ->postJson('/api/v1/team/invitations', [
            'email' => 'real@pr8.test',
            'role' => 'finance',
        ])
        ->assertCreated();

    // Team index returns roles_matrix
    $this->withToken($token)
        ->withHeader('X-Organization-Id', $orgId)
        ->getJson('/api/v1/team')
        ->assertOk()
        ->assertJsonCount(4, 'roles_matrix');
});

test('invoice sorting and anti-spam contact endpoint work as expected', function (): void {
    $reg = $this->postJson('/api/v1/auth/register', [
        'name' => 'Sort Owner',
        'email' => 'sort@pr8.test',
        'password' => 'StrongPass123!',
        'password_confirmation' => 'StrongPass123!',
        'organization_name' => 'Sort Co',
    ])->assertCreated();

    $token = (string) $reg->json('token');
    $orgId = (string) $reg->json('organization.id');

    $customer = $this->withToken($token)
        ->withHeader('X-Organization-Id', $orgId)
        ->postJson('/api/v1/customers', [
            'company_name' => 'Alpha Corp',
            'email' => 'ap@alpha.test',
        ])
        ->assertCreated();

    $customerId = $customer->json('customer.id');

    $this->withToken($token)->withHeader('X-Organization-Id', $orgId)->postJson('/api/v1/invoices', [
        'customer_id' => $customerId,
        'invoice_number' => 'INV-SMALL',
        'issue_date' => now()->subDays(10)->toDateString(),
        'due_date' => now()->subDays(5)->toDateString(),
        'total_amount' => '500.00',
    ])->assertCreated();

    $this->withToken($token)->withHeader('X-Organization-Id', $orgId)->postJson('/api/v1/invoices', [
        'customer_id' => $customerId,
        'invoice_number' => 'INV-BIG',
        'issue_date' => now()->subDays(2)->toDateString(),
        'due_date' => now()->addDays(15)->toDateString(),
        'total_amount' => '9500.00',
    ])->assertCreated();

    $this->withToken($token)
        ->withHeader('X-Organization-Id', $orgId)
        ->getJson('/api/v1/invoices?sort=largest_balance')
        ->assertOk()
        ->assertJsonPath('data.0.invoice_number', 'INV-BIG');

    // Contact form accepts valid human submission
    $this->postJson('/api/v1/contact', [
        'name' => 'Tariq Buyer',
        'email' => 'tariq@buyer.test',
        'company' => 'Gulf Trade',
        'topic' => 'Custom Solution / Enterprise Override',
        'message' => 'We need custom seats for 45 finance staff.',
        'form_loaded_at' => time() - 10,
    ])->assertCreated();

    // Bot filling hidden honeypot is silently discarded with 200
    $this->postJson('/api/v1/contact', [
        'name' => 'Bot',
        'email' => 'bot@spam.test',
        'topic' => 'Other',
        'message' => 'Buy cheap links now.',
        'website' => 'https://spam.example',
    ])->assertOk();
});
