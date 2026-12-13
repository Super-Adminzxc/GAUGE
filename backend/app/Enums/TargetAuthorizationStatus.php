<?php

namespace App\Enums;

enum TargetAuthorizationStatus: string
{
    case Pending = 'pending';
    case Authorized = 'authorized';
    case Expired = 'expired';
    case Revoked = 'revoked';
}
