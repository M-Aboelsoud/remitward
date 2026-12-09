<?php

declare(strict_types=1);

use App\Support\Enums\EmailDeliveryStatus;
use App\Support\Enums\EmailDirection;
use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('email_messages', function (Blueprint $table): void {
            $table->id();
            $table->foreignId('organization_id')->constrained()->cascadeOnDelete();
            $table->foreignId('customer_id')->constrained()->cascadeOnDelete();
            $table->foreignId('invoice_id')->constrained()->cascadeOnDelete();
            $table->foreignId('collection_task_id')->nullable()->constrained('collection_tasks')->nullOnDelete();
            $table->string('direction', 16)->default(EmailDirection::Outbound->value);
            $table->string('provider', 32)->default('log');
            $table->string('provider_message_id', 160)->nullable()->index();
            $table->string('from_email');
            $table->string('to_email');
            $table->string('reply_to_email')->nullable();
            $table->string('subject');
            $table->text('body_text');
            $table->string('status', 24)->default(EmailDeliveryStatus::Queued->value);
            $table->foreignId('sent_by_user_id')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamp('sent_at')->nullable();
            $table->timestamp('delivered_at')->nullable();
            $table->timestamp('bounced_at')->nullable();
            $table->string('ai_classification', 48)->nullable();
            $table->decimal('ai_confidence', 4, 3)->nullable();
            $table->text('ai_summary')->nullable();
            $table->json('ai_extracted_json')->nullable();
            $table->json('metadata_json')->nullable();
            $table->timestamps();

            $table->index(['organization_id', 'invoice_id', 'created_at'], 'org_inv_email_created_idx');
            $table->index(['organization_id', 'direction', 'status'], 'org_email_dir_status_idx');
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('email_messages');
    }
};
