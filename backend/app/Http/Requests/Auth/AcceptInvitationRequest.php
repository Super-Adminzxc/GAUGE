<?php

namespace App\Http\Requests\Auth;

use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;
use Illuminate\Validation\Rules\Password;

class AcceptInvitationRequest extends FormRequest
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
        $guest = $this->user() === null;

        return [
            'name' => [Rule::requiredIf($guest), 'nullable', 'string', 'max:255'],
            'password' => [Rule::requiredIf($guest), 'nullable', 'string', 'confirmed', Password::defaults()],
        ];
    }
}
