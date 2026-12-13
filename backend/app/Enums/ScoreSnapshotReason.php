<?php

namespace App\Enums;

enum ScoreSnapshotReason: string
{
    case AssessmentCreated = 'assessment_created';
    case ScanImported = 'scan_imported';
    case VerdictChanged = 'verdict_changed';
    case RemediationChanged = 'remediation_changed';
    case ManualReset = 'manual_reset';
}
