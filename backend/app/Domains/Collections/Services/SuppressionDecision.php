<?php

declare(strict_types=1);

namespace App\Domains\Collections\Services;

final readonly class SuppressionDecision
{
    public function __construct(
        public bool $allowed,
        public ?string $reasonCode = null,
        public ?string $message = null,
    ) {}

    public static function allow(): self
    {
        return new self(allowed: true);
    }

    public static function block(string $reasonCode, string $message): self
    {
        return new self(allowed: false, reasonCode: $reasonCode, message: $message);
    }
}
