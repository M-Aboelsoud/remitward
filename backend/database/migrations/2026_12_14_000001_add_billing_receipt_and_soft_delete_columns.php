<?php

declare(strict_types=1);

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('organizations', function (Blueprint $table): void {
            $table->foreignId('deleted_by_user_id')
                ->nullable()
                ->after('payment_link')
                ->constrained('users')
                ->nullOnDelete();
            $table->softDeletes();
        });

        Schema::table('subscriptions', function (Blueprint $table): void {
            $table->string('external_customer_id', 191)
                ->nullable()
                ->after('external_subscription_id');
            $table->boolean('cancel_at_period_end')
                ->default(false)
                ->after('current_period_end');
            $table->timestamp('grace_period_ends_at')
                ->nullable()
                ->after('cancel_at_period_end');
        });

        Schema::table('payments', function (Blueprint $table): void {
            $table->string('receipt_path')->nullable()->after('notes');
            $table->string('receipt_original_name', 255)->nullable()->after('receipt_path');
            $table->string('receipt_mime_type', 100)->nullable()->after('receipt_original_name');
        });
    }

    public function down(): void
    {
        Schema::table('payments', function (Blueprint $table): void {
            $table->dropColumn([
                'receipt_path',
                'receipt_original_name',
                'receipt_mime_type',
            ]);
        });

        Schema::table('subscriptions', function (Blueprint $table): void {
            $table->dropColumn([
                'external_customer_id',
                'cancel_at_period_end',
                'grace_period_ends_at',
            ]);
        });

        Schema::table('organizations', function (Blueprint $table): void {
            $table->dropConstrainedForeignId('deleted_by_user_id');
            $table->dropSoftDeletes();
        });
    }
};
