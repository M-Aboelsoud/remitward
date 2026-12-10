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
            $table->string('logo_path')->nullable()->after('slug');
            $table->text('description')->nullable()->after('business_type');
            $table->string('tax_id', 80)->nullable()->after('description');
            $table->text('payment_instructions')->nullable()->after('reply_to_email');
            $table->string('payment_link', 500)->nullable()->after('payment_instructions');
        });
    }

    public function down(): void
    {
        Schema::table('organizations', function (Blueprint $table): void {
            $table->dropColumn([
                'logo_path',
                'description',
                'tax_id',
                'payment_instructions',
                'payment_link',
            ]);
        });
    }
};
