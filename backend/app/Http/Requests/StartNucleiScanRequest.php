<?php

namespace App\Http\Requests;

use Illuminate\Foundation\Http\FormRequest;

class StartNucleiScanRequest extends FormRequest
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
            'profile' => ['nullable', 'string', 'in:safe'],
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
        ];
    }

    /**
     * @return array<string, string>
     */
    public function messages(): array
    {
        return [
            'url.required' => 'Enter the URL you want Nuclei to scan.',
            'url.url' => 'Enter a complete HTTP or HTTPS URL.',
            'profile.in' => 'Only the safe Nuclei scan profile is supported.',
            'confirm_authorized.accepted' => 'Confirm that you are authorized to test this target.',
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
