<?php

namespace App\Enums;

enum RemediationStatus: string
{
    case Open = 'open';
    case InProgress = 'in_progress';
    case ReadyForRetest = 'ready_for_retest';
    case Fixed = 'fixed';
}
