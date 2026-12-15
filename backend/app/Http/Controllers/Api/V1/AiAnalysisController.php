<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Http\Requests\AnalyzeFindingRequest;
use App\Services\Ai\AiProviderService;
use Illuminate\Http\JsonResponse;
use RuntimeException;

class AiAnalysisController extends Controller
{
    public function __construct(private readonly AiProviderService $ai) {}

    /**
     * Run one AI analysis task through the selected provider.
     *
     * The response is always the raw model text as `{ text: "..." }`; the
     * frontend parses it into the structured interpretation/remediation.
     */
    public function analyze(AnalyzeFindingRequest $request): JsonResponse
    {
        $data = $request->validated();
        $provider = (string) $data['provider'];
        $model = (string) $data['model'];

        try {
            $text = $this->ai->run($provider, $model, (string) $data['prompt']);
        } catch (RuntimeException $exception) {
            $status = in_array($exception->getCode(), [422, 502, 503], true) ? $exception->getCode() : 502;

            return response()->json(['message' => $exception->getMessage()], $status);
        }

        return response()->json([
            'text' => $text,
            'provider' => $provider,
            'model' => $model,
        ]);
    }
}
