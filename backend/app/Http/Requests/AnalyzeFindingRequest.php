<?php

namespace App\Http\Requests;

use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

class AnalyzeFindingRequest extends FormRequest
{
    public function authorize(): bool
    {
        return true;
    }

    /**
     * @return array<string, mixed>
     */
    public function rules(): array
    {
        return [
            'task' => ['required', 'string', Rule::in(['interpret', 'remediate'])],
            'provider' => ['required', 'string', Rule::in(array_keys(config('ai.providers', [])))],
            'model' => ['required', 'string', 'max:255'],
            'prompt' => ['required', 'string', 'max:20480'],
        ];
    }

    /**
     * @return array<string, string>
     */
    public function messages(): array
    {
        return [
            'task.in' => 'The AI task must be either "interpret" or "remediate".',
            'provider.in' => 'The requested AI provider is not supported by this server.',
            'prompt.max' => 'The AI prompt is too large.',
        ];
    }
}
