<?php

declare(strict_types=1);

use App\Support\Enums\PaymentPromiseStatus;
use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('payment_promises', function (Blueprint $table): void {
            $table->id();
            $table->foreignId('organization_id')->constrained()->cascadeOnDelete();
            $table->foreignId('customer_id')->constrained()->restrictOnDelete();
            $table->foreignId('invoice_id')->constrained()->restrictOnDelete();
            $table->decimal('promised_amount', 19, 4);
            $table->char('currency', 3);
            $table->date('promised_date');
            $table->string('status', 32)->default(PaymentPromiseStatus::Active->value);
            $table->text('notes')->nullable();
            $table->foreignId('recorded_by_user_id')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamp('resolved_at')->nullable();
            $table->timestamps();

            $table->index(['organization_id', 'invoice_id', 'status']);
            $table->index(['organization_id', 'status', 'promised_date']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('payment_promises');
    }
};
