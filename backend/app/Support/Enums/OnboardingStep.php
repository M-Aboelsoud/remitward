<?php

declare(strict_types=1);

namespace App\Support\Enums;

enum OnboardingStep: string
{
    case CompanyProfile = 'company_profile';
    case DataIngest = 'data_ingest';
    case CollectionPolicy = 'collection_policy';
    case FirstApproval = 'first_approval';
    case Completed = 'completed';

    public function order(): int
    {
        return match ($this) {
            self::CompanyProfile => 1,
            self::DataIngest => 2,
            self::CollectionPolicy => 3,
            self::FirstApproval => 4,
            self::Completed => 5,
        };
    }

    public function next(): self
    {
        return match ($this) {
            self::CompanyProfile => self::DataIngest,
            self::DataIngest => self::CollectionPolicy,
            self::CollectionPolicy => self::FirstApproval,
            self::FirstApproval, self::Completed => self::Completed,
        };
    }
}
