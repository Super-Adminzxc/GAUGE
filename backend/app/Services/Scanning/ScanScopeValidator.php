<?php

namespace App\Services\Scanning;

use Carbon\CarbonImmutable;
use Illuminate\Validation\ValidationException;
use Throwable;

/**
 * Server-side guard rails for a requested scan target.
 *
 * The frontend owns the assessment/target records today, so the browser sends
 * the scope it used. These checks stop obvious out-of-scope, expired, excluded
 * or private-network scans even though the authoritative scope still lives in
 * the frontend for now.
 */
class ScanScopeValidator
{
    /**
     * @param  array<string, mixed>  $target
     *
     * @throws ValidationException
     */
    public function validate(
        string $url,
        array $target = [],
        string $privatePolicyKey = 'scanner.zap.allow_private_targets',
    ): void {
        $scheme = strtolower((string) parse_url($url, PHP_URL_SCHEME));
        $host = parse_url($url, PHP_URL_HOST);

        if (! in_array($scheme, ['http', 'https'], true)) {
            throw ValidationException::withMessages([
                'url' => 'Only HTTP and HTTPS targets can be scanned.',
            ]);
        }

        if (! is_string($host) || trim($host) === '') {
            throw ValidationException::withMessages([
                'url' => 'The target URL must include a host.',
            ]);
        }

        $host = $this->normalizeHost($host);
        $this->validateScope($url, $host, $target);
        $this->validateExclusions($url, $host, $target);
        $this->validateAuthorizationWindow($target);
        $this->validateTargetIsPublic($host, $privatePolicyKey);
    }

    /**
     * @param  array<string, mixed>  $target
     *
     * @throws ValidationException
     */
    private function validateScope(string $url, string $host, array $target): void
    {
        $domain = $this->normalizeDomain((string) ($target['domain'] ?? ''));
        $authorizedIps = $this->stringList($target['authorized_ips'] ?? []);
        $reference = trim((string) ($target['authorization_reference'] ?? ''));

        if ($domain === '' && $authorizedIps === []) {
            // A one-off URL scan is allowed when the caller explicitly confirms
            // authorization (the form request enforces that confirmation).
            return;
        }

        if ($reference === '') {
            throw ValidationException::withMessages([
                'target.authorization_reference' => 'An authorization reference is required before scanning an in-scope target.',
            ]);
        }

        $resolvedIps = $this->resolve($host);

        $matchesDomain = $domain !== '' && ($host === $domain || str_ends_with($host, '.'.$domain));
        $matchesAuthorizedIp = in_array($host, $authorizedIps, true)
            || array_intersect($resolvedIps, $authorizedIps) !== [];

        if (! $matchesDomain && ! $matchesAuthorizedIp) {
            $scope = $domain !== '' ? $domain : implode(', ', $authorizedIps);

            throw ValidationException::withMessages([
                'url' => "The target host {$host} is outside the authorized scope ({$scope}).",
            ]);
        }
    }

    /**
     * @param  array<string, mixed>  $target
     *
     * @throws ValidationException
     */
    private function validateExclusions(string $url, string $host, array $target): void
    {
        $urlPath = parse_url($url, PHP_URL_PATH) ?: '/';

        foreach ($this->stringList($target['exclusions'] ?? []) as $exclusion) {
            $exclusion = trim($exclusion);

            if ($exclusion === '') {
                continue;
            }

            if (preg_match('#^https?://#i', $exclusion) === 1) {
                if (str_starts_with(strtolower($url), strtolower(rtrim($exclusion, '/')))) {
                    throw ValidationException::withMessages([
                        'url' => 'The requested URL is explicitly excluded from this target scope.',
                    ]);
                }

                continue;
            }

            if (str_starts_with($exclusion, '/') && str_starts_with($urlPath, $exclusion)) {
                throw ValidationException::withMessages([
                    'url' => 'The requested URL is explicitly excluded from this target scope.',
                ]);
            }

            $exclusionHost = parse_url('http://'.$exclusion, PHP_URL_HOST);
            $exclusionPath = parse_url('http://'.$exclusion, PHP_URL_PATH) ?: '/';

            if (is_string($exclusionHost) && $this->normalizeHost($exclusionHost) === $host
                && str_starts_with($urlPath, $exclusionPath)) {
                throw ValidationException::withMessages([
                    'url' => 'The requested URL is explicitly excluded from this target scope.',
                ]);
            }
        }
    }

    /**
     * @param  array<string, mixed>  $target
     *
     * @throws ValidationException
     */
    private function validateAuthorizationWindow(array $target): void
    {
        $today = CarbonImmutable::today();
        $from = $this->toDate($target['valid_from'] ?? null);
        $until = $this->toDate($target['valid_until'] ?? null);

        if ($from !== null && $today->lt($from)) {
            throw ValidationException::withMessages([
                'target.valid_from' => 'The authorization window for this target has not started yet.',
            ]);
        }

        if ($until !== null && $today->gt($until)) {
            throw ValidationException::withMessages([
                'target.valid_until' => 'The authorization window for this target has expired.',
            ]);
        }
    }

    /**
     * @throws ValidationException
     */
    private function validateTargetIsPublic(string $host, string $privatePolicyKey): void
    {
        if ((bool) config($privatePolicyKey, false)) {
            return;
        }

        $envHint = $this->privatePolicyEnvHint($privatePolicyKey);

        if ($host === 'localhost' || str_ends_with($host, '.localhost') || str_ends_with($host, '.local')) {
            throw ValidationException::withMessages([
                'url' => "Private, loopback and local targets are blocked. Set {$envHint}=true for local testing.",
            ]);
        }

        $resolvedIps = $this->resolve($host);

        if ($resolvedIps === []) {
            return;
        }

        foreach ($resolvedIps as $ip) {
            $isPublic = filter_var(
                $ip,
                FILTER_VALIDATE_IP,
                FILTER_FLAG_NO_PRIV_RANGE | FILTER_FLAG_NO_RES_RANGE,
            );

            if ($isPublic === false) {
                throw ValidationException::withMessages([
                    'url' => "Private, loopback and reserved addresses are blocked. Set {$envHint}=true for local testing.",
                ]);
            }
        }
    }

    private function privatePolicyEnvHint(string $privatePolicyKey): string
    {
        return match ($privatePolicyKey) {
            'scanner.nuclei.allow_private_targets' => 'NUCLEI_ALLOW_PRIVATE',
            'scanner.sslyze.allow_private_targets' => 'SSLYZE_ALLOW_PRIVATE',
            default => 'ZAP_ALLOW_PRIVATE',
        };
    }

    /**
     * @return list<string>
     */
    private function resolve(string $host): array
    {
        $host = trim($host, '[]');

        if (filter_var($host, FILTER_VALIDATE_IP) !== false) {
            return [$host];
        }

        $ips = [];
        $records = @dns_get_record($host, DNS_A | DNS_AAAA);

        if (is_array($records)) {
            foreach ($records as $record) {
                if (isset($record['ip']) && is_string($record['ip'])) {
                    $ips[] = $record['ip'];
                }

                if (isset($record['ipv6']) && is_string($record['ipv6'])) {
                    $ips[] = $record['ipv6'];
                }
            }
        }

        if ($ips === []) {
            $ipv4 = @gethostbynamel($host);

            if (is_array($ipv4)) {
                $ips = $ipv4;
            }
        }

        return array_values(array_unique($ips));
    }

    private function normalizeHost(string $host): string
    {
        $host = trim(trim($host), '[]');

        return strtolower(rtrim($host, '.'));
    }

    private function normalizeDomain(string $domain): string
    {
        $domain = trim($domain);

        if ($domain === '') {
            return '';
        }

        if (preg_match('#^https?://#i', $domain) === 1) {
            $domain = (string) parse_url($domain, PHP_URL_HOST);
        }

        return $this->normalizeHost($domain);
    }

    /**
     * @return list<string>
     */
    private function stringList(mixed $value): array
    {
        if (! is_array($value)) {
            return [];
        }

        return array_values(array_filter(
            array_map(static fn (mixed $item): string => trim((string) $item), $value),
            static fn (string $item): bool => $item !== '',
        ));
    }

    private function toDate(mixed $value): ?CarbonImmutable
    {
        if (! is_string($value) || trim($value) === '') {
            return null;
        }

        try {
            return CarbonImmutable::parse($value)->startOfDay();
        } catch (Throwable) {
            return null;
        }
    }
}
