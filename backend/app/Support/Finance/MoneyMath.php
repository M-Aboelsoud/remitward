<?php

declare(strict_types=1);

namespace App\Support\Finance;

use InvalidArgumentException;

/**
 * Deterministic DECIMAL(19,4) arithmetic wrapper backed by bcmath.
 * Floating-point operations are banned for monetary calculations across RemitWard.
 */
final class MoneyMath
{
    public const int SCALE = 4;

    /**
     * @return numeric-string
     */
    public static function normalize(string|int|float $amount): string
    {
        $raw = is_string($amount) ? trim($amount) : (string) $amount;

        if (! is_numeric($raw)) {
            throw new InvalidArgumentException("Invalid monetary amount: {$raw}");
        }

        return bcadd($raw, '0', self::SCALE);
    }

    /**
     * @return numeric-string
     */
    public static function add(string|int|float $left, string|int|float $right): string
    {
        return bcadd(self::normalize($left), self::normalize($right), self::SCALE);
    }

    /**
     * @return numeric-string
     */
    public static function sub(string|int|float $left, string|int|float $right): string
    {
        return bcsub(self::normalize($left), self::normalize($right), self::SCALE);
    }

    /**
     * @return numeric-string
     */
    public static function negate(string|int|float $amount): string
    {
        return bcmul(self::normalize($amount), '-1', self::SCALE);
    }

    public static function compare(string|int|float $left, string|int|float $right): int
    {
        return bccomp(self::normalize($left), self::normalize($right), self::SCALE);
    }

    public static function isPositive(string|int|float $amount): bool
    {
        return self::compare($amount, '0') > 0;
    }

    public static function isZeroOrLess(string|int|float $amount): bool
    {
        return self::compare($amount, '0') <= 0;
    }

    public static function toDisplay(string|int|float $amount): string
    {
        return number_format((float) self::normalize($amount), 2, '.', '');
    }
}
