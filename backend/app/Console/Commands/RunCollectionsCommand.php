<?php

declare(strict_types=1);

namespace App\Console\Commands;

use App\Domains\Collections\Services\CollectionSchedulerService;
use App\Domains\Organizations\Models\Organization;
use Illuminate\Console\Command;

final class RunCollectionsCommand extends Command
{
    protected $signature = 'remitward:run-collections';

    protected $description = 'Evaluate cadence rules, expire broken promises, suppress ineligible tasks, and queue follow-ups.';

    public function handle(CollectionSchedulerService $scheduler): int
    {
        $totals = [
            'orgs' => 0,
            'tasks_created' => 0,
            'suppressed_tasks' => 0,
            'broken_promises' => 0,
        ];

        Organization::query()->chunkById(50, function ($organizations) use ($scheduler, &$totals): void {
            foreach ($organizations as $organization) {
                $result = $scheduler->runForOrganization($organization);
                $totals['orgs']++;
                $totals['tasks_created'] += $result['tasks_created'];
                $totals['suppressed_tasks'] += $result['suppressed_tasks'];
                $totals['broken_promises'] += $result['broken_promises'];
            }
        });

        $this->info(sprintf(
            'Processed %d org(s): %d task(s) queued, %d suppressed, %d promise(s) marked broken.',
            $totals['orgs'],
            $totals['tasks_created'],
            $totals['suppressed_tasks'],
            $totals['broken_promises'],
        ));

        return self::SUCCESS;
    }
}
