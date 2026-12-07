<?php

namespace App\Http\Requests;

use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

class StartZapScanRequest extends FormRequest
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
            'url' => ['required', 'string', 'max:2048', 'url:http,https'],
            'profile' => ['nullable', 'string', Rule::in(['baseline', 'full'])],
            'assessment_id' => ['nullable', 'string', 'max:64'],
            'target_id' => ['nullable', 'string', 'max:64'],
            'target' => ['nullable', 'array'],
            'target.name' => ['nullable', 'string', 'max:255'],
            'target.domain' => ['nullable', 'string', 'max:255'],
            'target.authorized_ips' => ['nullable', 'array'],
            'target.authorized_ips.*' => ['string', 'max:255'],
            'target.exclusions' => ['nullable', 'array'],
            'target.exclusions.*' => ['string', 'max:2048'],
            'target.authorization_reference' => ['nullable', 'string', 'max:255'],
            'target.valid_from' => ['nullable', 'date'],
            'target.valid_until' => ['nullable', 'date'],
            'confirm_authorized' => ['required', 'accepted'],
            'confirm_active' => ['nullable', 'boolean'],
        ];
    }

    /**
     * @return array<string, string>
     */
    public function messages(): array
    {
        return [
            'url.required' => 'Enter the URL you want OWASP ZAP to scan.',
            'url.url' => 'Enter a complete HTTP or HTTPS URL.',
            'confirm_authorized.accepted' => 'Confirm that you are authorized to test this target.',
            'profile.in' => 'Choose the baseline or full scan profile.',
        ];
    }

    protected function prepareForValidation(): void
    {
        if (is_string($this->input('confirm_authorized'))) {
            $this->merge([
                'confirm_authorized' => filter_var($this->input('confirm_authorized'), FILTER_VALIDATE_BOOLEAN),
            ]);
        }
    }
}
