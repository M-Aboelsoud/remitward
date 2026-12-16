<?php

declare(strict_types=1);

namespace App\Console\Commands;

use App\Models\User;
use Illuminate\Console\Command;

final class PromoteSuperAdminCommand extends Command
{
    protected $signature = 'remitward:super-admin {email : User email address} {--revoke : Demote from Super-Admin}';

    protected $description = 'Grant or revoke platform Super-Admin access for a RemitWard user account';

    public function handle(): int
    {
        $email = strtolower(trim((string) $this->argument('email')));
        $user = User::query()->where('email', $email)->first();

        if ($user === null) {
            $this->error("No user found with email '{$email}'.");

            return self::FAILURE;
        }

        $revoke = (bool) $this->option('revoke');
        $user->forceFill(['is_super_admin' => ! $revoke])->save();

        if ($revoke) {
            $this->info("Super-Admin access revoked for {$user->email}.");
        } else {
            $this->info("{$user->email} is now a RemitWard Platform Super-Admin.");
        }

        return self::SUCCESS;
    }
}
