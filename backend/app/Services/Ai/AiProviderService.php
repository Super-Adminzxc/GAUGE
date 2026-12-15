<?php

namespace App\Services\Ai;

use Illuminate\Http\Client\Response;
use Illuminate\Support\Facades\Http;
use RuntimeException;

/**
 * Calls an AI provider on behalf of the frontend proxy.
 *
 * The frontend already builds the (sanitised) prompt and only sends the
 * provider, model, and prompt. This service holds the provider key and returns
 * the raw model text; it never parses or interprets the model output.
 */
class AiProviderService
{
    public function supports(string $provider): bool
    {
        return is_array(config("ai.providers.{$provider}"));
    }

    /**
     * Run one provider call and return the raw model text.
     *
     * @throws RuntimeException with code 503 when the provider has no key, or
     *                          502 when the provider returns an error.
     */
    public function run(string $provider, string $model, string $prompt): string
    {
        $config = config("ai.providers.{$provider}");

        if (! is_array($config)) {
            throw new RuntimeException("AI provider \"{$provider}\" is not supported.", 422);
        }

        $key = (string) ($config['key'] ?? '');

        if ($key === '') {
            throw new RuntimeException(
                "AI provider \"{$provider}\" is not configured. Set ".strtoupper($provider).'_API_KEY on the server.',
                503,
            );
        }

        $timeout = max(1, (int) config('ai.timeout', 45));

        $text = $provider === 'gemini'
            ? $this->callGemini($config, $key, $model, $prompt, $timeout, $provider)
            : $this->callOpenAiCompatible($config, $key, $model, $prompt, $timeout, $provider);

        if (trim($text) === '') {
            throw new RuntimeException("AI provider \"{$provider}\" returned an empty response.", 502);
        }

        return $text;
    }

    /**
     * @param  array<string, mixed>  $config
     */
    private function callGemini(array $config, string $key, string $model, string $prompt, int $timeout, string $provider): string
    {
        $base = rtrim((string) $config['base_url'], '/');
        $url = $base.'/models/'.rawurlencode($model).':generateContent?key='.rawurlencode($key);

        $response = Http::timeout($timeout)->post($url, [
            'contents' => [
                ['role' => 'user', 'parts' => [['text' => $prompt]]],
            ],
            'generationConfig' => ['temperature' => 0.2, 'responseMimeType' => 'application/json'],
        ]);

        if ($response->failed()) {
            throw new RuntimeException($this->providerError($response, $provider), 502);
        }

        return (string) collect(data_get($response->json(), 'candidates.0.content.parts', []))
            ->pluck('text')
            ->filter()
            ->implode("\n");
    }

    /**
     * @param  array<string, mixed>  $config
     */
    private function callOpenAiCompatible(array $config, string $key, string $model, string $prompt, int $timeout, string $provider): string
    {
        $url = rtrim((string) $config['base_url'], '/').'/chat/completions';

        $response = Http::timeout($timeout)
            ->withToken($key)
            ->post($url, [
                'model' => $model,
                'temperature' => 0.2,
                'response_format' => ['type' => 'json_object'],
                'messages' => [
                    ['role' => 'system', 'content' => 'You are a security analyst. Return only valid JSON.'],
                    ['role' => 'user', 'content' => $prompt],
                ],
            ]);

        if ($response->failed()) {
            throw new RuntimeException($this->providerError($response, $provider), 502);
        }

        return (string) data_get($response->json(), 'choices.0.message.content', '');
    }

    private function providerError(Response $response, string $provider): string
    {
        $message = data_get($response->json(), 'error.message');

        if (is_string($message) && $message !== '') {
            return "AI provider \"{$provider}\" error: {$message}";
        }

        return "AI provider \"{$provider}\" error: HTTP {$response->status()}";
    }
}
