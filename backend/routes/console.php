<?php

declare(strict_types=1);

use Illuminate\Support\Facades\Schedule;

Schedule::command('remitward:run-collections')
    ->hourly()
    ->withoutOverlapping(30)
    ->runInBackground();

Schedule::command('sanctum:prune-expired --hours=24')
    ->dailyAt('02:30')
    ->withoutOverlapping();
