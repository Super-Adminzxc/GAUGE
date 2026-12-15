<?php

namespace App\Enums;

enum TargetScopeKind: string
{
    case Ip = 'ip';
    case Cidr = 'cidr';
    case Domain = 'domain';
    case Url = 'url';
    case Endpoint = 'endpoint';
    case Port = 'port';
    case Other = 'other';
}
