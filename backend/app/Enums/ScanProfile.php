<?php

namespace App\Enums;

enum ScanProfile: string
{
    case Baseline = 'baseline';
    case Full = 'full';
    case Crawl = 'crawl';
    case Audit = 'audit';
    case Default = 'default';
}
