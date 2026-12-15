import { afterEach, describe, expect, it, vi } from 'vitest';
import { extractJson, getAiConfig, getPreferredProvider, runAi, sanitiseFinding, setPreferredProvider } from './ai';
import { apiFetch } from './api';
import type { Finding } from '../types';

vi.mock('./api', () => ({
  apiFetch: vi.fn(),
}));

const mockedApiFetch = vi.mocked(apiFetch);

const finding: Finding = {
  id: 'F-001',
  assessmentId: 'A-001',
  severity: 'High',
  status: 'Pending',
  title: 'SQL Injection',
  endpoint: 'GET https://example.com/search?q=1',
  source: 'OWASP ZAP',
  date: '2026-12-01',
  evidence: 'safe line',
  description: 'A scanner alert.',
  ai: '',
  fix: 'Use parameterized queries.',
};

describe('sanitiseFinding', () => {
  it('masks secrets before the finding is sent to a provider', () => {
    const result = sanitiseFinding({
      ...finding,
      evidence: [
        'Authorization: Bearer abc.def.ghi',
        'Cookie: session=super-secret',
        'password=hunter2',
        'api_key=sk-live-123',
        'safe line',
      ].join('\n'),
    });
    expect(result.evidence).not.toContain('abc.def.ghi');
    expect(result.evidence).not.toContain('super-secret');
    expect(result.evidence).not.toContain('hunter2');
    expect(result.evidence).not.toContain('sk-live-123');
    expect(result.evidence).toContain('[redacted]');
    expect(result.evidence).toContain('safe line');
  });

  it('sends only the minimum finding fields', () => {
    const result = sanitiseFinding({ ...finding, verdictNote: 'internal note', remediation: { owner: 'x', dueDate: '', status: 'Open' } });
    expect(result).not.toHaveProperty('id');
    expect(result).not.toHaveProperty('assessmentId');
    expect(result).not.toHaveProperty('verdictNote');
    expect(result).not.toHaveProperty('remediation');
    expect(result.title).toBe('SQL Injection');
  });
});

describe('extractJson', () => {
  it('parses fenced JSON', () => {
    expect(extractJson('```json\n{"explanation":"x"}\n```')).toEqual({ explanation: 'x' });
  });

  it('parses JSON embedded in prose', () => {
    expect(extractJson('Here is the result: {"priority":"High"} — done.')).toEqual({ priority: 'High' });
  });

  it('throws a friendly error when there is no JSON', () => {
    expect(() => extractJson('I cannot help with that.')).toThrow(/valid JSON/);
  });
});

describe('runAi', () => {
  afterEach(() => {
    mockedApiFetch.mockReset();
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it('refuses to run when no provider is configured', async () => {
    vi.stubEnv('VITE_AI_PROVIDER', '');
    vi.stubEnv('VITE_AI_API_KEY', '');
    vi.stubEnv('VITE_AI_ENDPOINT', '');
    await expect(runAi('interpret', finding)).rejects.toThrow(/not configured/);
  });

  it('calls Gemini and normalises the structured interpretation', async () => {
    vi.stubEnv('VITE_AI_PROVIDER', 'gemini');
    vi.stubEnv('VITE_GEMINI_API_KEY', 'test-key');
    vi.stubEnv('VITE_AI_MODEL', 'gemini-test');
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        candidates: [
          {
            content: {
              parts: [
                {
                  text: JSON.stringify({
                    explanation: 'Explained in plain language.',
                    technical: 'Technical meaning.',
                    impact: 'Potential impact.',
                    whyItMatters: 'It matters.',
                    verificationSteps: ['Check the response header'],
                    limitations: 'Evidence is thin.',
                  }),
                },
              ],
            },
          },
        ],
      }),
    });
    vi.stubGlobal('fetch', fetchMock);

    const result = await runAi('interpret', finding);
    expect(result.interpretation?.explanation).toBe('Explained in plain language.');
    expect(result.interpretation?.verificationSteps).toEqual(['Check the response header']);
    expect(fetchMock).toHaveBeenCalledOnce();
  });

  it('relays a remediation prompt through the backend proxy', async () => {
    vi.stubEnv('VITE_AI_ENDPOINT', '/api/v1/ai/analyze');
    vi.stubEnv('VITE_AI_PROVIDER', 'groq');
    mockedApiFetch.mockResolvedValue({
      text: JSON.stringify({
        remediation: {
          actions: ['Use parameterized queries'],
          approach: 'Prepared statements',
          improvements: ['Add input validation'],
          priority: 'High',
          priorityReason: 'Database access',
          verificationSteps: ['Re-run the scanner'],
        },
      }),
    });

    const result = await runAi('remediate', finding);
    expect(result.remediation?.priority).toBe('High');
    expect(result.remediation?.actions).toEqual(['Use parameterized queries']);
    expect(mockedApiFetch).toHaveBeenCalledWith(
      '/api/v1/ai/analyze',
      expect.objectContaining({
        method: 'POST',
        json: expect.objectContaining({ task: 'remediate', provider: 'groq', model: 'llama-3.3-70b-versatile' }),
      }),
    );
  });
});

describe('getAiConfig', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('resolves the per-provider key and default model for Groq', () => {
    vi.stubEnv('VITE_AI_ENDPOINT', '');
    vi.stubEnv('VITE_AI_PROVIDER', 'groq');
    vi.stubEnv('VITE_GROQ_API_KEY', 'gsk-test');

    const cfg = getAiConfig();
    expect(cfg.mode).toBe('direct');
    expect(cfg.provider).toBe('groq');
    expect(cfg.apiKey).toBe('gsk-test');
    expect(cfg.model).toBe('llama-3.3-70b-versatile');
    expect(cfg.baseUrl).toBe('https://api.groq.com/openai/v1');
  });

  it('resolves the per-provider key and default model for OpenRouter', () => {
    vi.stubEnv('VITE_AI_ENDPOINT', '');
    vi.stubEnv('VITE_AI_PROVIDER', 'openrouter');
    vi.stubEnv('VITE_OPENROUTER_API_KEY', 'sk-or-test');

    const cfg = getAiConfig();
    expect(cfg.mode).toBe('direct');
    expect(cfg.provider).toBe('openrouter');
    expect(cfg.apiKey).toBe('sk-or-test');
    expect(cfg.model).toBe('openai/gpt-4o-mini');
    expect(cfg.baseUrl).toBe('https://openrouter.ai/api/v1');
  });
});

describe('preferred provider', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  it('persists the chosen provider and falls back to env when unset', () => {
    vi.stubEnv('VITE_AI_PROVIDER', '');
    const store = new Map<string, string>();
    vi.stubGlobal('window', {
      localStorage: {
        getItem: (key: string) => store.get(key) ?? null,
        setItem: (key: string, value: string) => {
          store.set(key, value);
        },
      },
    });

    expect(getPreferredProvider()).toBe('gemini');

    setPreferredProvider('groq');
    expect(getPreferredProvider()).toBe('groq');

    setPreferredProvider('openrouter');
    expect(getPreferredProvider()).toBe('openrouter');
  });
});
