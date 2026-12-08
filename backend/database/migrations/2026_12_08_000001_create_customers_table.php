<?php

declare(strict_types=1);

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('customers', function (Blueprint $table): void {
            $table->id();
            $table->foreignId('organization_id')->constrained()->cascadeOnDelete();
            $table->string('company_name');
            $table->string('contact_name')->nullable();
            $table->string('email')->nullable();
            $table->string('phone', 40)->nullable();
            $table->text('billing_address')->nullable();
            $table->char('currency', 3)->default('USD');
            $table->unsignedSmallInteger('payment_terms_days')->default(30);
            $table->boolean('collections_paused')->default(false);
            $table->string('pause_reason')->nullable();
            $table->boolean('is_sample')->default(false);
            $table->text('notes')->nullable();
            $table->timestamps();
            $table->softDeletes();

            $table->index(['organization_id', 'company_name']);
            $table->index(['organization_id', 'email']);
            $table->index(['organization_id', 'is_sample']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('customers');
    }
};
