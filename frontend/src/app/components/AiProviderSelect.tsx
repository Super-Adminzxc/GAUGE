import { useAppStore } from '../../store/AppStore';
import { AI_PROVIDERS, type AiProvider } from '../../lib/ai';

const LABELS: Record<AiProvider, string> = {
  gemini: 'Gemini',
  groq: 'Groq',
  openrouter: 'OpenRouter',
  openai: 'OpenAI',
  deepseek: 'DeepSeek',
};

/**
 * Compact provider picker. The choice is persisted (localStorage) and read by
 * `getAiConfig`, so it applies to both direct-browser and backend-proxy modes.
 */
export function AiProviderSelect({ label }: { label?: string }) {
  const { aiProvider, setAiProvider } = useAppStore();

  const select = (
    <select
      value={aiProvider}
      onChange={(e) => setAiProvider(e.target.value as AiProvider)}
      aria-label={label ?? 'AI provider'}
      title="AI provider"
    >
      {AI_PROVIDERS.map((provider) => (
        <option key={provider} value={provider}>
          {LABELS[provider]}
        </option>
      ))}
    </select>
  );

  if (label) {
    return (
      <label className="field">
        <span className="field-label">{label}</span>
        {select}
      </label>
    );
  }

  return (
    <label className="filter-select">
      <span className="sr-only">AI provider</span>
      {select}
    </label>
  );
}
