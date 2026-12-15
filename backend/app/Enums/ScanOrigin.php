<?php

namespace App\Enums;

enum ScanOrigin: string
{
    case Live = 'live';
    case Import = 'import';
}
