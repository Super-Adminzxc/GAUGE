<?php

return [

    /*
    |--------------------------------------------------------------------------
    | AI assessor proxy
    |--------------------------------------------------------------------------
    |
    | The backend proxy (POST /api/v1/ai/analyze) calls the selected provider
    | server-side so provider keys never ship to the browser. Keys are read
    | from the environment; a provider whose key is empty is reported as
    | unavailable rather than failing silently.
    |
    */

    'default' => env('AI_PROVIDER', 'gemini'),

    'timeout' => (int) env('AI_TIMEOUT', 45),

    'providers' => [

        'gemini' => [
            'key' => env('GEMINI_API_KEY'),
            'base_url' => env('GEMINI_BASE_URL', 'https://generativelanguage.googleapis.com/v1beta'),
            'model' => env('GEMINI_MODEL', 'gemini-2.5-flash'),
        ],

        'groq' => [
            'key' => env('GROQ_API_KEY'),
            'base_url' => env('GROQ_BASE_URL', 'https://api.groq.com/openai/v1'),
            'model' => env('GROQ_MODEL', 'llama-3.3-70b-versatile'),
        ],

        'openrouter' => [
            'key' => env('OPENROUTER_API_KEY'),
            'base_url' => env('OPENROUTER_BASE_URL', 'https://openrouter.ai/api/v1'),
            'model' => env('OPENROUTER_MODEL', 'openai/gpt-4o-mini'),
        ],

        'openai' => [
            'key' => env('OPENAI_API_KEY'),
            'base_url' => env('OPENAI_BASE_URL', 'https://api.openai.com/v1'),
            'model' => env('OPENAI_MODEL', 'gpt-4o-mini'),
        ],

        'deepseek' => [
            'key' => env('DEEPSEEK_API_KEY'),
            'base_url' => env('DEEPSEEK_BASE_URL', 'https://api.deepseek.com/v1'),
            'model' => env('DEEPSEEK_MODEL', 'deepseek-chat'),
        ],

    ],

];
