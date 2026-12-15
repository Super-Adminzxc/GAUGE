<?php

namespace Database\Seeders;

use App\Models\Permission;
use App\Models\Role;
use Illuminate\Database\Seeder;
use Illuminate\Support\Collection;
use InvalidArgumentException;

class RolePermissionSeeder extends Seeder
{
    public function run(): void
    {
        /** @var Collection<string, Role> $roles */
        $roles = collect(config('rbac.roles'))
            ->map(fn (array $role, string $key): Role => Role::query()->updateOrCreate(
                ['key' => $key],
                [
                    'name' => $role['name'],
                    'description' => $role['description'],
                    'level' => $role['level'],
                    'is_system' => true,
                ],
            ));

        /** @var Collection<string, Permission> $permissions */
        $permissions = collect(config('rbac.permissions'))
            ->map(fn (array $permission, string $key): Permission => Permission::query()->updateOrCreate(
                ['key' => $key],
                [
                    'name' => $permission['name'],
                    'group' => $permission['group'],
                ],
            ));

        foreach (config('rbac.matrix') as $roleKey => $grantedKeys) {
            $role = $roles->get($roleKey);

            if ($role === null) {
                throw new InvalidArgumentException("Unknown role [{$roleKey}] in the RBAC matrix.");
            }

            $grantedKeys = $grantedKeys === ['*'] ? $permissions->keys()->all() : $grantedKeys;

            $unknownPermissions = array_diff($grantedKeys, $permissions->keys()->all());

            if ($unknownPermissions !== []) {
                throw new InvalidArgumentException(
                    "Unknown permissions for role [{$roleKey}]: ".implode(', ', $unknownPermissions),
                );
            }

            $role->permissions()->sync(
                $permissions->only($grantedKeys)->pluck('id')->all(),
            );
        }
    }
}
