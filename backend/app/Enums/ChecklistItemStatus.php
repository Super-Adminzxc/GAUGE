<?php

namespace App\Enums;

enum ChecklistItemStatus: string
{
    case NotTested = 'not_tested';
    case Passed = 'passed';
    case Failed = 'failed';
    case NotApplicable = 'not_applicable';
}
