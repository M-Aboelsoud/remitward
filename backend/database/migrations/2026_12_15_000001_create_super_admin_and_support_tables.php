<?php

declare(strict_types=1);

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('users', function (Blueprint $table): void {
            $table->boolean('is_super_admin')->default(false)->after('password');
            $table->timestamp('suspended_at')->nullable()->after('last_login_at');
            $table->string('suspended_reason', 255)->nullable()->after('suspended_at');
        });

        Schema::table('organizations', function (Blueprint $table): void {
            $table->timestamp('suspended_at')->nullable()->after('deleted_by_user_id');
            $table->string('suspended_reason', 255)->nullable()->after('suspended_at');
        });

        Schema::create('platform_audit_logs', function (Blueprint $table): void {
            $table->id();
            $table->foreignId('admin_user_id')->nullable()->constrained('users')->nullOnDelete();
            $table->string('action', 120)->index();
            $table->string('target_type', 60)->index();
            $table->unsignedBigInteger('target_id')->nullable()->index();
            $table->string('reason', 500)->nullable();
            $table->json('metadata_json')->nullable();
            $table->string('ip_address', 64)->nullable();
            $table->timestamp('created_at')->useCurrent()->index();
        });

        Schema::create('support_tickets', function (Blueprint $table): void {
            $table->id();
            $table->string('ticket_number', 32)->unique();
            $table->foreignId('organization_id')->nullable()->constrained('organizations')->nullOnDelete();
            $table->foreignId('user_id')->nullable()->constrained('users')->nullOnDelete();
            $table->string('requester_name', 120);
            $table->string('requester_email', 255)->index();
            $table->string('source', 32)->default('in_app'); // in_app | public_contact
            $table->string('category', 50)->default('other');
            $table->string('priority', 20)->default('normal')->index();
            $table->string('status', 32)->default('open')->index();
            $table->string('subject', 200);
            $table->string('page_url', 500)->nullable();
            $table->foreignId('assigned_admin_id')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamp('resolved_at')->nullable();
            $table->timestamps();
        });

        Schema::create('support_ticket_messages', function (Blueprint $table): void {
            $table->id();
            $table->foreignId('support_ticket_id')->constrained('support_tickets')->cascadeOnDelete();
            $table->foreignId('author_user_id')->nullable()->constrained('users')->nullOnDelete();
            $table->string('author_name', 120);
            $table->string('author_type', 20)->default('customer'); // customer | admin | system
            $table->boolean('is_internal_note')->default(false);
            $table->text('body');
            $table->timestamps();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('support_ticket_messages');
        Schema::dropIfExists('support_tickets');
        Schema::dropIfExists('platform_audit_logs');

        Schema::table('organizations', function (Blueprint $table): void {
            $table->dropColumn(['suspended_at', 'suspended_reason']);
        });

        Schema::table('users', function (Blueprint $table): void {
            $table->dropColumn(['is_super_admin', 'suspended_at', 'suspended_reason']);
        });
    }
};
