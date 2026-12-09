<?php

declare(strict_types=1);

use App\Support\Enums\CollectionTaskStatus;
use App\Support\Enums\CollectionTone;
use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('collection_tasks', function (Blueprint $table): void {
            $table->id();
            $table->foreignId('organization_id')->constrained()->cascadeOnDelete();
            $table->foreignId('customer_id')->constrained()->restrictOnDelete();
            $table->foreignId('invoice_id')->constrained()->cascadeOnDelete();
            $table->foreignId('collection_rule_id')->nullable()->constrained('collection_rules')->nullOnDelete();
            $table->smallInteger('trigger_days_offset')->default(0);
            $table->string('tone', 32)->default(CollectionTone::Professional->value);
            $table->date('scheduled_for');
            $table->string('status', 32)->default(CollectionTaskStatus::PendingDraft->value);
            $table->string('suppression_reason', 120)->nullable();
            $table->string('draft_subject')->nullable();
            $table->text('draft_body')->nullable();
            $table->json('ai_context_json')->nullable();
            $table->foreignId('approved_by_user_id')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamp('approved_at')->nullable();
            $table->timestamp('sent_at')->nullable();
            $table->timestamps();

            $table->unique(['organization_id', 'invoice_id', 'collection_rule_id'], 'org_invoice_rule_task_unique');
            $table->index(['organization_id', 'status', 'scheduled_for'], 'org_task_status_sched_idx');
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('collection_tasks');
    }
};
