<?php

declare(strict_types=1);

use App\Support\Enums\OnboardingStep;
use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('organizations', function (Blueprint $table): void {
            $table->id();
            $table->string('name');
            $table->string('slug')->unique();
            $table->string('business_type', 64)->nullable();
            $table->char('country', 2)->nullable();
            $table->string('timezone', 64)->default('UTC');
            $table->char('default_currency', 3)->default('USD');
            $table->string('onboarding_step', 32)->default(OnboardingStep::CompanyProfile->value);
            $table->timestamp('onboarding_completed_at')->nullable();
            $table->boolean('has_sample_data')->default(false);
            $table->string('sender_name')->nullable();
            $table->string('reply_to_email')->nullable();
            $table->timestamps();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('organizations');
    }
};
