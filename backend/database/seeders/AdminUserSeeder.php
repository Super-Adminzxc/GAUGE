<?php

namespace Database\Seeders;

use App\Enums\MemberStatus;
use App\Enums\UserStatus;
use App\Models\Role;
use App\Models\User;
use App\Models\Workspace;
use App\Models\WorkspaceMember;
use Illuminate\Database\Seeder;
use Illuminate\Support\Facades\Hash;

class AdminUserSeeder extends Seeder
{
    /**
     * Create the first workspace and its admin account.
     *
     * Set GAUGE_ADMIN_EMAIL / GAUGE_ADMIN_PASSWORD before seeding outside a
     * local environment; the fallback password is intentionally public.
     */
    public function run(): void
    {
        $email = (string) env('GAUGE_ADMIN_EMAIL', 'admin@gauge.com');
        $password = (string) env('GAUGE_ADMIN_PASSWORD', 'password');

        $user = User::query()->firstOrCreate(
            ['email' => $email],
            [
                'name' => (string) env('GAUGE_ADMIN_NAME', 'GAUGE Admin'),
                'password' => Hash::make($password),
                'email_verified_at' => now(),
                'status' => UserStatus::Active,
                'password_changed_at' => now(),
            ],
        );

        $workspace = Workspace::query()->firstOrCreate(
            ['slug' => 'rm-woodworks'],
            [
                'name' => 'RM Woodworks',
                'timezone' => 'UTC',
                'settings' => [],
                'created_by' => $user->id,
            ],
        );

        $adminRole = Role::query()->where('key', 'admin')->firstOrFail();

        WorkspaceMember::query()->updateOrCreate(
            ['workspace_id' => $workspace->id, 'user_id' => $user->id],
            [
                'role_id' => $adminRole->id,
                'status' => MemberStatus::Active,
                'joined_at' => now(),
            ],
        );
    }
}
