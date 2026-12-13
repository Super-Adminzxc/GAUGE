<?php

namespace App\Enums;

enum ReconKind: string
{
    case Host = 'host';
    case Dns = 'dns';
    case Port = 'port';
    case Endpoint = 'endpoint';
}
