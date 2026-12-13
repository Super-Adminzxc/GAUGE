<?php

namespace App\Enums;

enum IntegrationStatus: string
{
    case Unknown = 'unknown';
    case Healthy = 'healthy';
    case Unavailable = 'unavailable';
}
