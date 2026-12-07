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
}
