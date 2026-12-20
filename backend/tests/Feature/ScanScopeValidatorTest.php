<?php

namespace Tests\Feature;

use App\Services\Scanning\ScanScopeValidator;
use Illuminate\Validation\ValidationException;
use PHPUnit\Framework\Attributes\Test;
use Tests\TestCase;

class ScanScopeValidatorTest extends TestCase
{
    private ScanScopeValidator $validator;

    protected function setUp(): void
    {
        parent::setUp();
        $this->validator = app(ScanScopeValidator::class);
        config(['scanner.zap.allow_private_targets' => true]); // don't depend on public DNS in tests
    }

    /**
     * @param  array<string, mixed>  $target
     */
    private function expectRejection(string $url, array $target, string $field): void
    {
        try {
            $this->validator->validate($url, $target);
            $this->fail('Expected a ValidationException.');
        } catch (ValidationException $e) {
            $this->assertArrayHasKey($field, $e->errors());
        }
    }

    /** @return array<string, mixed> */
    private function target(array $overrides = []): array
    {
        return array_merge([
            'name' => 'Example',
            'domain' => 'example.com',
            'authorized_ips' => [],
            'exclusions' => [],
            'authorization_reference' => 'ASSESSMENT-123',
            'valid_from' => '2026-01-01',
            'valid_until' => '2026-12-31',
        ], $overrides);
    }

    #[Test]
    public function it_allows_a_matching_domain_and_authorized_subdomain(): void
    {
        $this->validator->validate('https://example.com/', $this->target());
        $this->validator->validate('https://app.example.com/login', $this->target());
        $this->assertTrue(true); // no exception thrown
    }

    #[Test]
    public function it_rejects_an_out_of_scope_host(): void
    {
        $this->expectRejection('https://evil.example.net/', $this->target(), 'url');
    }

    #[Test]
    public function it_rejects_missing_authorization_reference_for_scoped_targets(): void
    {
        $this->expectRejection('https://example.com/', $this->target(['authorization_reference' => '   ']), 'target.authorization_reference');
    }

    #[Test]
    public function it_rejects_expired_or_not_yet_valid_authorization(): void
    {
        $this->expectRejection('https://example.com/', $this->target(['valid_until' => '2020-01-01']), 'target.valid_until');
        $this->expectRejection('https://example.com/', $this->target(['valid_from' => '2999-01-01']), 'target.valid_from');
    }

    #[Test]
    public function it_rejects_excluded_paths_and_hosts(): void
    {
        $this->expectRejection('https://example.com/admin', $this->target(['exclusions' => ['/admin']]), 'url');
        $this->expectRejection('https://example.com/admin/users', $this->target(['exclusions' => ['https://example.com/admin']]), 'url');
    }

    #[Test]
    public function it_blocks_private_and_loopback_targets_unless_explicitly_allowed(): void
    {
        config(['scanner.zap.allow_private_targets' => false]);

        foreach (['http://localhost/', 'http://127.0.0.1/', 'http://192.168.1.1/', 'http://10.0.0.5/', 'http://169.254.1.1/', 'http://[::1]/'] as $url) {
            $this->expectRejection($url, $this->target(['domain' => '']), 'url');
        }
    }

    #[Test]
    public function it_rejects_non_http_schemes(): void
    {
        $this->expectRejection('file:///etc/passwd', [], 'url');
        $this->expectRejection('ftp://example.com/', [], 'url');
    }

    #[Test]
    public function it_allows_a_one_off_url_when_scope_details_are_not_sent(): void
    {
        $this->validator->validate('https://example.com/', []);
        $this->assertTrue(true); // explicit form confirmation is enforced elsewhere
    }

    #[Test]
    public function it_uses_the_nuclei_private_policy_key_separately_from_zap(): void
    {
        config([
            'scanner.zap.allow_private_targets' => true,
            'scanner.nuclei.allow_private_targets' => false,
        ]);

        try {
            $this->validator->validate('http://127.0.0.1/', [], 'scanner.nuclei.allow_private_targets');
            $this->fail('Expected a ValidationException.');
        } catch (ValidationException $e) {
            $this->assertArrayHasKey('url', $e->errors());
            $this->assertStringContainsString('NUCLEI_ALLOW_PRIVATE', $e->errors()['url'][0]);
        }

        config(['scanner.nuclei.allow_private_targets' => true]);
        $this->validator->validate('http://127.0.0.1/', [], 'scanner.nuclei.allow_private_targets');
        $this->assertTrue(true);
    }

    #[Test]
    public function it_uses_the_sslyze_private_policy_key_separately_from_zap_and_nuclei(): void
    {
        config([
            'scanner.zap.allow_private_targets' => true,
            'scanner.nuclei.allow_private_targets' => true,
            'scanner.sslyze.allow_private_targets' => false,
        ]);

        try {
            $this->validator->validate('http://127.0.0.1/', [], 'scanner.sslyze.allow_private_targets');
            $this->fail('Expected a ValidationException.');
        } catch (ValidationException $e) {
            $this->assertArrayHasKey('url', $e->errors());
            $this->assertStringContainsString('SSLYZE_ALLOW_PRIVATE', $e->errors()['url'][0]);
        }

        config(['scanner.sslyze.allow_private_targets' => true]);
        $this->validator->validate('http://127.0.0.1/', [], 'scanner.sslyze.allow_private_targets');
        $this->assertTrue(true);
    }
}
