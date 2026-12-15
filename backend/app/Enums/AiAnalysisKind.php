<?php

namespace App\Enums;

enum AiAnalysisKind: string
{
    case Interpretation = 'interpretation';
    case Remediation = 'remediation';
}
