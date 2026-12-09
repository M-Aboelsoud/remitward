<?php

declare(strict_types=1);

use App\Support\Enums\AiEventStatus;
use App\Support\Enums\AiEventType;
use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('ai_events', function (Blueprint $table): void {
            $table->id();
            $table->foreignId('organization_id')->constrained()->cascadeOnDelete();
            $table->foreignId('collection_task_id')->nullable()->constrained('collection_tasks')->nullOnDelete();
            $table->foreignId('invoice_id')->nullable()->constrained('invoices')->nullOnDelete();
            $table->foreignId('user_id')->nullable()->constrained('users')->nullOnDelete();
            $table->string('event_type', 48)->default(AiEventType::DraftGeneration->value);
            $table->string('provider', 32)->default('gemini');
            $table->string('model', 64)->default('gemini-2.5-flash');
            $table->unsignedInteger('prompt_tokens')->default(0);
            $table->unsignedInteger('completion_tokens')->default(0);
            $table->decimal('estimated_cost_usd', 10, 6)->default(0);
            $table->unsignedSmallInteger('credits_used')->default(1);
            $table->string('status', 24)->default(AiEventStatus::Succeeded->value);
            $table->json('output_json')->nullable();
            $table->text('error_message')->nullable();
            $table->timestamp('created_at')->useCurrent();

            $table->index(['organization_id', 'created_at']);
            $table->index(['organization_id', 'event_type']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('ai_events');
    }
};
