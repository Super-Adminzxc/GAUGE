<?php

namespace App\Enums;

enum UserStatus: string
{
    case Active = 'active';
    case Invited = 'invited';
    case Suspended = 'suspended';
    case Deactivated = 'deactivated';

    public function canAuthenticate(): bool
    {
        return $this === self::Active;
    }
}
