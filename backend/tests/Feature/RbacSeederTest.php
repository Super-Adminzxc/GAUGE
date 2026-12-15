<?php

namespace Tests\Feature;

use App\Models\Role;
use Database\Seeders\RolePermissionSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class RbacSeederTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();

        $this->seed(RolePermissionSeeder::class);
    }

    public function test_seeds_the_three_system_roles(): void
    {
        $this->assertSame(3, Role::query()->count());
        $this->assertSame(100, Role::query()->where('key', 'admin')->value('level'));
        $this->assertSame(50, Role::query()->where('key', 'assessor')->value('level'));
        $this->assertSame(10, Role::query()->where('key', 'viewer')->value('level'));
    }

    public function test_admin_receives_every_permission(): void
    {
        $admin = Role::query()->where('key', 'admin')->firstOrFail();

        $this->assertSame(
            count(config('rbac.permissions')),
            $admin->permissions()->count(),
        );
    }

    public function test_viewer_is_read_only(): void
    {
        $viewer = Role::query()->where('key', 'viewer')->firstOrFail();

        $this->assertTrue($viewer->grants('findings.view'));
        $this->assertTrue($viewer->grants('reports.export'));
        $this->assertFalse($viewer->grants('findings.verify'));
        $this->assertFalse($viewer->grants('findings.mark_fixed'));
        $this->assertFalse($viewer->grants('scans.run'));
        $this->assertFalse($viewer->grants('members.invite'));
        $this->assertFalse($viewer->grants('settings.update'));
    }

    public function test_assessor_can_verify_and_mark_fixed_but_cannot_manage_the_workspace(): void
    {
        $assessor = Role::query()->where('key', 'assessor')->firstOrFail();

        $this->assertTrue($assessor->grants('findings.verify'));
        $this->assertTrue($assessor->grants('findings.mark_fixed'));
        $this->assertTrue($assessor->grants('scans.run'));
        $this->assertFalse($assessor->grants('members.invite'));
        $this->assertFalse($assessor->grants('members.update_role'));
        $this->assertFalse($assessor->grants('settings.update'));
        $this->assertFalse($assessor->grants('data.purge'));
        $this->assertFalse($assessor->grants('roles.manage'));
    }

    public function test_seeder_is_idempotent(): void
    {
        $this->seed(RolePermissionSeeder::class);

        $this->assertSame(3, Role::query()->count());
        $this->assertSame(
            count(config('rbac.permissions')),
            Role::query()->where('key', 'admin')->firstOrFail()->permissions()->count(),
        );
    }
}
