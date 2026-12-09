<?php

declare(strict_types=1);

use App\Support\Enums\CollectionTone;
use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('collection_rules', function (Blueprint $table): void {
            $table->id();
            $table->foreignId('organization_id')->constrained()->cascadeOnDelete();
            $table->string('name', 120);
            $table->smallInteger('trigger_days_offset');
            $table->string('tone', 32)->default(CollectionTone::Professional->value);
            $table->string('channel', 16)->default('email');
            $table->boolean('requires_approval')->default(true);
            $table->boolean('is_active')->default(true);
            $table->unsignedSmallInteger('sort_order')->default(0);
            $table->timestamps();

            $table->unique(['organization_id', 'trigger_days_offset', 'channel'], 'org_rule_offset_channel_unique');
            $table->index(['organization_id', 'is_active', 'trigger_days_offset'], 'org_rule_active_offset_idx');
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('collection_rules');
    }
};
