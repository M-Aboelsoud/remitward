<?php

declare(strict_types=1);

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('customers', function (Blueprint $table): void {
            $table->foreignId('import_batch_id')
                ->nullable()
                ->after('organization_id')
                ->constrained('import_batches')
                ->nullOnDelete();
        });

        Schema::table('invoices', function (Blueprint $table): void {
            $table->foreignId('import_batch_id')
                ->nullable()
                ->after('customer_id')
                ->constrained('import_batches')
                ->nullOnDelete();

            $table->index(['organization_id', 'import_batch_id']);
        });

        Schema::table('payments', function (Blueprint $table): void {
            $table->boolean('is_sample')->default(false)->after('source');
            $table->index(['organization_id', 'is_sample']);
        });
    }

    public function down(): void
    {
        Schema::table('payments', function (Blueprint $table): void {
            $table->dropIndex(['organization_id', 'is_sample']);
            $table->dropColumn('is_sample');
        });

        Schema::table('invoices', function (Blueprint $table): void {
            $table->dropIndex(['organization_id', 'import_batch_id']);
            $table->dropConstrainedForeignId('import_batch_id');
        });

        Schema::table('customers', function (Blueprint $table): void {
            $table->dropConstrainedForeignId('import_batch_id');
        });
    }
};
