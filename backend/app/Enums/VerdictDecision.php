<?php

namespace App\Enums;

enum VerdictDecision: string
{
    case Confirmed = 'confirmed';
    case Rejected = 'rejected';
    case ResetPending = 'reset_pending';
}
