<?php

namespace Tests\Feature;

use App\Enums\MemberStatus;
use App\Models\Role;
use App\Models\User;
use App\Models\Workspace;
use App\Models\WorkspaceMember;
use Database\Seeders\RolePermissionSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Http;
use Laravel\Sanctum\Sanctum;
use PHPUnit\Framework\Attributes\Test;
use Tests\TestCase;

class AiAnalysisTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();

        $this->seed(RolePermissionSeeder::class);
    }

    #[Test]
    public function an_assessor_can_run_analysis_through_an_openai_compatible_provider(): void
    {
        [$user] = $this->member('assessor');

        config([
            'ai.providers.groq.key' => 'gsk-test',
            'ai.providers.groq.base_url' => 'https://api.groq.com/openai/v1',
        ]);

        Http::fake([
            'api.groq.com/*' => Http::response([
                'choices' => [
                    ['message' => ['content' => '{"explanation":"Explained in plain language."}']],
                ],
            ]),
        ]);

        Sanctum::actingAs($user);

        $this->postJson('/api/v1/ai/analyze', [
            'task' => 'interpret',
            'provider' => 'groq',
            'model' => 'llama-3.3-70b-versatile',
            'prompt' => 'Analyse this finding…',
        ])
            ->assertOk()
            ->assertJsonPath('text', '{"explanation":"Explained in plain language."}')
            ->assertJsonPath('provider', 'groq')
            ->assertJsonPath('model', 'llama-3.3-70b-versatile');

        Http::assertSent(fn ($request) => str_contains($request->url(), 'api.groq.com/openai/v1/chat/completions')
            && $request['model'] === 'llama-3.3-70b-versatile');
    }

    #[Test]
    public function an_assessor_can_run_analysis_through_gemini(): void
    {
        [$user] = $this->member('assessor');

        config([
            'ai.providers.gemini.key' => 'gemini-test',
            'ai.providers.gemini.base_url' => 'https://generativelanguage.googleapis.com/v1beta',
        ]);

        Http::fake([
            'generativelanguage.googleapis.com/*' => Http::response([
                'candidates' => [
                    ['content' => ['parts' => [['text' => '{"explanation":"Explained."}']]]],
                ],
            ]),
        ]);

        Sanctum::actingAs($user);

        $this->postJson('/api/v1/ai/analyze', [
            'task' => 'interpret',
            'provider' => 'gemini',
            'model' => 'gemini-2.5-flash',
            'prompt' => 'Analyse this finding…',
        ])
            ->assertOk()
            ->assertJsonPath('text', '{"explanation":"Explained."}');

        Http::assertSent(fn ($request) => str_contains($request->url(), 'gemini-2.5-flash:generateContent'));
    }

    #[Test]
    public function a_viewer_cannot_run_ai_analysis(): void
    {
        [$user] = $this->member('viewer');

        Sanctum::actingAs($user);

        $this->postJson('/api/v1/ai/analyze', [
            'task' => 'interpret',
            'provider' => 'groq',
            'model' => 'llama-3.3-70b-versatile',
            'prompt' => 'Analyse this finding…',
        ])->assertForbidden();
    }

    #[Test]
    public function an_unconfigured_provider_returns_service_unavailable(): void
    {
        [$user] = $this->member('assessor');

        config(['ai.providers.groq.key' => null]);

        Sanctum::actingAs($user);

        $this->postJson('/api/v1/ai/analyze', [
            'task' => 'interpret',
            'provider' => 'groq',
            'model' => 'llama-3.3-70b-versatile',
            'prompt' => 'Analyse this finding…',
        ])->assertStatus(503);
    }

    #[Test]
    public function an_unknown_provider_is_rejected(): void
    {
        [$user] = $this->member('assessor');

        Sanctum::actingAs($user);

        $this->postJson('/api/v1/ai/analyze', [
            'task' => 'interpret',
            'provider' => 'made-up',
            'model' => 'whatever',
            'prompt' => 'Analyse this finding…',
        ])->assertUnprocessable();
    }

    /**
     * @return array{0: User, 1: Workspace}
     */
    private function member(string $roleKey): array
    {
        $workspace = Workspace::factory()->create();
        $role = Role::query()->where('key', $roleKey)->firstOrFail();
        $user = User::factory()->create();

        WorkspaceMember::factory()
            ->for($workspace)
            ->for($user)
            ->for($role)
            ->create(['status' => MemberStatus::Active, 'joined_at' => now()]);

        return [$user, $workspace];
    }
}
