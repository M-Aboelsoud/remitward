<?php

declare(strict_types=1);

use App\Support\Enums\InvoiceSource;
use App\Support\Enums\InvoiceStatus;
use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('invoices', function (Blueprint $table): void {
            $table->id();
            $table->foreignId('organization_id')->constrained()->cascadeOnDelete();
            $table->foreignId('customer_id')->constrained()->restrictOnDelete();
            $table->string('invoice_number', 64);
            $table->string('external_reference', 120)->nullable();
            $table->date('issue_date');
            $table->date('due_date');
            $table->char('currency', 3)->default('USD');
            $table->decimal('total_amount', 19, 4);
            $table->decimal('paid_amount', 19, 4)->default(0);
            $table->decimal('outstanding_amount', 19, 4);
            $table->string('status', 32)->default(InvoiceStatus::Open->value);
            $table->timestamp('collections_paused_until')->nullable();
            $table->boolean('is_sample')->default(false);
            $table->text('description')->nullable();
            $table->string('source', 16)->default(InvoiceSource::Manual->value);
            $table->timestamps();

            $table->unique(['organization_id', 'invoice_number']);
            $table->index(['organization_id', 'status', 'due_date']);
            $table->index(['organization_id', 'customer_id']);
            $table->index(['organization_id', 'is_sample']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('invoices');
    }
};
