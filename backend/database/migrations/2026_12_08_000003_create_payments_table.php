<?php

declare(strict_types=1);

use App\Support\Enums\PaymentEntryType;
use App\Support\Enums\PaymentSource;
use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('payments', function (Blueprint $table): void {
            $table->id();
            $table->foreignId('organization_id')->constrained()->cascadeOnDelete();
            $table->foreignId('customer_id')->constrained()->restrictOnDelete();
            $table->foreignId('invoice_id')->constrained()->restrictOnDelete();
            $table->string('entry_type', 16)->default(PaymentEntryType::Payment->value);
            $table->foreignId('reversed_payment_id')
                ->nullable()
                ->unique()
                ->constrained('payments')
                ->restrictOnDelete();
            $table->decimal('amount', 19, 4);
            $table->char('currency', 3);
            $table->date('payment_date');
            $table->string('reference', 120)->nullable();
            $table->string('source', 16)->default(PaymentSource::Manual->value);
            $table->foreignId('recorded_by_user_id')->nullable()->constrained('users')->nullOnDelete();
            $table->text('notes')->nullable();
            $table->timestamp('created_at')->useCurrent();

            $table->index(['organization_id', 'invoice_id', 'created_at']);
            $table->index(['organization_id', 'payment_date']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('payments');
    }
};
