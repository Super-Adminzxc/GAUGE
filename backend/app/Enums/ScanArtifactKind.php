<?php

namespace App\Enums;

enum ScanArtifactKind: string
{
    case Request = 'request';
    case Status = 'status';
    case Report = 'report';
    case Log = 'log';
    case Raw = 'raw';
}
