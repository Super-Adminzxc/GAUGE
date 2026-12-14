<?php

namespace Tests\Feature;

use App\Models\AuthEvent;
use App\Models\PasswordHistory;
use App\Models\User;
use App\Notifications\ResetPasswordNotification;
use Database\Seeders\RolePermissionSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Notification;
use Illuminate\Support\Facades\Password;
use Laravel\Sanctum\Sanctum;
use PHPUnit\Framework\Attributes\Test;
use Tests\TestCase;

class PasswordResetTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();

        $this->seed(RolePermissionSeeder::class);
    }

    #[Test]
    public function forgot_password_sends_a_reset_link_and_records_the_request(): void
    {
        Notification::fake();

        $user = $this->user();

        $this->postJson('/api/v1/auth/forgot-password', ['email' => $user->email])
            ->assertOk()
            ->assertJsonPath('message', 'If an account exists for that email, a password reset link has been sent.');

        Notification::assertSentTo($user, ResetPasswordNotification::class);

        $this->assertDatabaseHas('auth_events', [
            'user_id' => $user->id,
            'event' => AuthEvent::PASSWORD_RESET_REQUESTED,
        ]);
    }

    #[Test]
    public function forgot_password_does_not_reveal_unknown_accounts(): void
    {
        Notification::fake();

        $this->postJson('/api/v1/auth/forgot-password', ['email' => 'nobody@gauge.test'])
            ->assertOk();

        Notification::assertNothingSent();
        $this->assertDatabaseCount('auth_events', 0);
    }

    #[Test]
    public function a_reset_token_changes_the_password_once_and_writes_history(): void
    {
        $user = $this->user();
        $token = Password::broker()->createToken($user);

        $this->postJson('/api/v1/auth/reset-password', [
            'email' => $user->email,
            'token' => $token,
            'password' => 'brand-new-password',
            'password_confirmation' => 'brand-new-password',
        ])->assertOk();

        $user->refresh();

        $this->assertTrue(Hash::check('brand-new-password', $user->password));
        $this->assertNotNull($user->password_changed_at);
        $this->assertDatabaseCount('password_histories', 1);
        $this->assertDatabaseHas('auth_events', [
            'user_id' => $user->id,
            'event' => AuthEvent::PASSWORD_RESET_COMPLETED,
        ]);

        $this->postJson('/api/v1/auth/reset-password', [
            'email' => $user->email,
            'token' => $token,
            'password' => 'another-password',
            'password_confirmation' => 'another-password',
        ])->assertStatus(422);
    }

    #[Test]
    public function a_recent_password_cannot_be_reused(): void
    {
        $user = $this->user();

        PasswordHistory::factory()->for($user)->create([
            'password_hash' => Hash::make('password'),
        ]);

        $token = Password::broker()->createToken($user);

        $this->postJson('/api/v1/auth/reset-password', [
            'email' => $user->email,
            'token' => $token,
            'password' => 'password',
            'password_confirmation' => 'password',
        ])->assertStatus(422)->assertJsonValidationErrors('password');
    }

    #[Test]
    public function changing_a_password_requires_the_current_password(): void
    {
        $user = $this->user();

        Sanctum::actingAs($user);

        $this->putJson('/api/v1/auth/password', [
            'current_password' => 'wrong-password',
            'password' => 'new-password-123',
            'password_confirmation' => 'new-password-123',
        ])->assertStatus(422)->assertJsonValidationErrors('current_password');

        $this->putJson('/api/v1/auth/password', [
            'current_password' => 'password',
            'password' => 'new-password-123',
            'password_confirmation' => 'new-password-123',
        ])->assertOk();

        $user->refresh();

        $this->assertTrue(Hash::check('new-password-123', $user->password));
        $this->assertDatabaseCount('password_histories', 1);
        $this->assertDatabaseHas('auth_events', [
            'user_id' => $user->id,
            'event' => AuthEvent::PASSWORD_CHANGED,
        ]);
    }

    #[Test]
    public function a_password_reset_invalidates_existing_database_sessions(): void
    {
        config(['session.driver' => 'database']);

        $user = $this->user();

        DB::table('sessions')->insert([
            'id' => 'existing-session',
            'user_id' => $user->id,
            'ip_address' => '127.0.0.1',
            'user_agent' => 'test',
            'payload' => base64_encode(serialize([])),
            'last_activity' => now()->getTimestamp(),
        ]);

        $token = Password::broker()->createToken($user);

        $this->postJson('/api/v1/auth/reset-password', [
            'email' => $user->email,
            'token' => $token,
            'password' => 'brand-new-password',
            'password_confirmation' => 'brand-new-password',
        ])->assertOk();

        $this->assertDatabaseMissing('sessions', ['id' => 'existing-session']);
    }

    private function user(): User
    {
        return User::factory()->create([
            'email' => 'assessor@gauge.test',
            'password' => Hash::make('password'),
        ]);
    }
}
