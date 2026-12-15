/**
 * AI assessor service (MVP vertical slice).
 *
 * This is the one clearly defined AI integration point. It supports two modes:
 *
 * 1. `proxy`  — `VITE_AI_ENDPOINT` points at the backend `/api/v1/ai/analyze`
 *                endpoint, which holds the provider key and calls the provider
 *                server-side. This is the production-safe mode (no key in the
 *                browser). The prompt is built here, then relayed through the
 *                authenticated API client (`credentials` + XSRF).
 * 2. `direct` — `VITE_AI_PROVIDER` + a per-provider `VITE_*_API_KEY` call the
 *                provider from the browser. This is a local-demo convenience
 *                only; the key is visible to the browser. Do not ship this mode
 *                with a real key.
 *
 * Supported providers: `gemini`, `groq`, `openrouter`, `openai`, `deepseek`.
 * Groq/OpenRouter/OpenAI/DeepSeek are OpenAI-compatible.
 *
 * When neither is configured, `runAi` throws and the UI disables the actions.
 * It never invents a result and it never changes a finding's verification status.
 */

import type { AiInterpretation, AiRemediation, Finding } from '../types';
import { apiFetch } from './api';
import { plainText } from './text';

export type AiTask = 'interpret' | 'remediate';
export type AiMode = 'proxy' | 'direct' | 'none';
export type AiProvider = 'gemini' | 'groq' | 'openrouter' | 'openai' | 'deepseek';

/** All supported providers, in display order. */
export const AI_PROVIDERS: readonly AiProvider[] = ['gemini', 'groq', 'openrouter', 'openai', 'deepseek'];

export interface AiConfig {
  mode: AiMode;
  provider: AiProvider;
  model: string;
  apiKey: string;
  baseUrl: string;
  endpoint: string;
}

export interface AiStatus {
  configured: boolean;
  mode: AiMode;
  provider: AiProvider;
  model: string;
  /** Present only for direct browser-key mode. */
  warning?: string;
}

export interface AiPayload {
  interpretation?: AiInterpretation;
  remediation?: AiRemediation;
}

const AI_TIMEOUT_MS = 45_000;

const DEFAULT_MODELS: Record<AiProvider, string> = {
  gemini: 'gemini-2.5-flash',
  groq: 'llama-3.3-70b-versatile',
  openrouter: 'openai/gpt-4o-mini',
  openai: 'gpt-4o-mini',
  deepseek: 'deepseek-chat',
};

const DEFAULT_BASE_URLS: Record<AiProvider, string> = {
  gemini: '',
  groq: 'https://api.groq.com/openai/v1',
  openrouter: 'https://openrouter.ai/api/v1',
  openai: 'https://api.openai.com/v1',
  deepseek: 'https://api.deepseek.com/v1',
};

/** Per-provider key env var, so all providers can live in `.env` at once. */
const PROVIDER_KEY_ENV: Record<AiProvider, string> = {
  gemini: 'VITE_GEMINI_API_KEY',
  groq: 'VITE_GROQ_API_KEY',
  openrouter: 'VITE_OPENROUTER_API_KEY',
  openai: 'VITE_OPENAI_API_KEY',
  deepseek: 'VITE_DEEPSEEK_API_KEY',
};

function env(name: string): string {
  const value = import.meta.env[name as keyof ImportMetaEnv];
  return typeof value === 'string' ? value.trim() : '';
}

function normaliseProvider(raw: string): AiProvider {
  const value = raw.toLowerCase();
  if (value === 'groq' || value === 'openrouter' || value === 'openai' || value === 'deepseek') {
    return value;
  }
  return 'gemini';
}

const AI_PROVIDER_STORAGE_KEY = 'gauge.ai.provider';

function readStoredProvider(): AiProvider | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(AI_PROVIDER_STORAGE_KEY);
    return raw && (AI_PROVIDERS as readonly string[]).includes(raw) ? (raw as AiProvider) : null;
  } catch {
    return null;
  }
}

/**
 * The provider the user last chose, or the `VITE_AI_PROVIDER` env default.
 * Persisted so the choice survives reloads without a rebuild.
 */
export function getPreferredProvider(): AiProvider {
  return readStoredProvider() ?? normaliseProvider(env('VITE_AI_PROVIDER'));
}

export function setPreferredProvider(provider: AiProvider): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(AI_PROVIDER_STORAGE_KEY, provider);
  } catch {
    /* ignore */
  }
}

/** Read the current configuration from Vite env vars. */
export function getAiConfig(): AiConfig {
  const endpoint = env('VITE_AI_ENDPOINT');
  const provider = getPreferredProvider();
  const apiKey = env(PROVIDER_KEY_ENV[provider]) || env('VITE_AI_API_KEY');
  const model = env('VITE_AI_MODEL') || DEFAULT_MODELS[provider];
  const baseUrl = (env('VITE_AI_BASE_URL') || DEFAULT_BASE_URLS[provider]).replace(/\/$/, '');

  if (endpoint) {
    return { mode: 'proxy', provider, model, apiKey, baseUrl, endpoint };
  }
  if (apiKey && env('VITE_AI_PROVIDER')) {
    return { mode: 'direct', provider, model, apiKey, baseUrl, endpoint };
  }
  return { mode: 'none', provider, model, apiKey, baseUrl, endpoint };
}

export function isAiConfigured(): boolean {
  return getAiConfig().mode !== 'none';
}

/** Non-throwing status for the UI. */
export function aiStatus(): AiStatus {
  const cfg = getAiConfig();
  return {
    configured: cfg.mode !== 'none',
    mode: cfg.mode,
    provider: cfg.provider,
    model: cfg.model,
    warning:
      cfg.mode === 'direct'
        ? 'Direct browser-key mode: the API key is exposed to this browser. Use VITE_AI_ENDPOINT (backend proxy) for production.'
        : undefined,
  };
}

/* --------------------------- input sanitisation --------------------------- */

const SECRET_PATTERNS: Array<[RegExp, string]> = [
  [/\b(authorization|proxy-authorization)\s*:\s*[^\n\r]+/gi, '$1: [redacted]'],
  [/\b(cookie|set-cookie)\s*:\s*[^\n\r]+/gi, '$1: [redacted]'],
  [/\b(password|passwd|pwd|secret|token|api[_-]?key|access[_-]?token|session[_-]?id)\b\s*[:=]\s*[^\s"'&;]+/gi, '$1=[redacted]'],
  [/\bBearer\s+[A-Za-z0-9._-]+/g, 'Bearer [redacted]'],
];

function scrub(value: string): string {
  return SECRET_PATTERNS.reduce((text, [pattern, replacement]) => text.replace(pattern, replacement), value);
}

function clip(value: string | undefined, max: number): string {
  const text = (value ?? '').trim();
  return text.length > max ? `${text.slice(0, max)}…` : text;
}

/** Only the minimum finding context is sent to the provider (and secrets are masked). */
export function sanitiseFinding(finding: Finding) {
  return {
    title: clip(finding.title, 300),
    severity: finding.severity,
    confidence: finding.confidence ?? '',
    source: finding.source,
    endpoint: clip(finding.endpoint, 500),
    method: finding.method ?? '',
    url: clip(finding.url, 500),
    param: finding.param ?? '',
    pluginId: finding.pluginId ?? '',
    cweid: finding.cweid ?? '',
    description: scrub(clip(plainText(finding.description), 4000)),
    evidence: scrub(clip(finding.evidence, 4000)),
    scannerSolution: scrub(clip(plainText(finding.fix), 3000)),
    scannerReference: scrub(clip(plainText(finding.reference), 2000)),
  };
}

/* -------------------------------- prompts -------------------------------- */

function interpretationPrompt(finding: Finding): string {
  const data = sanitiseFinding(finding);
  return [
    'You are a security analyst helping a human assessor understand ONE scanner finding.',
    'Analyse only the evidence provided. Do not invent evidence, do not assume exploitation, and do not confirm the finding.',
    'If the evidence is thin or ambiguous, say so in limitations.',
    'Return ONE valid JSON object with exactly these keys:',
    '{',
    '  "explanation": string,        // plain-language vulnerability explanation for a student assessor',
    '  "technical": string,          // technical interpretation of this specific alert/endpoint',
    '  "impact": string,             // potential security impact if real',
    '  "whyItMatters": string,       // why this finding deserves attention',
    '  "verificationSteps": string[],// additional manual checks the assessor should perform',
    '  "limitations": string         // uncertainty / missing evidence',
    '}',
    'Finding:',
    JSON.stringify(data, null, 2),
  ].join('\n');
}

function remediationPrompt(finding: Finding): string {
  const data = sanitiseFinding(finding);
  return [
    'You are a security engineer suggesting remediation for ONE scanner finding.',
    'Base the advice only on the evidence provided. Do not claim the finding is verified and do not change any status.',
    'Return ONE valid JSON object with exactly these keys:',
    '{',
    '  "actions": string[],          // recommended corrective actions',
    '  "approach": string,           // suggested implementation approach',
    '  "improvements": string[],     // broader security improvements',
    '  "priority": string,           // Critical | High | Medium | Low',
    '  "priorityReason": string,     // why this priority',
    '  "verificationSteps": string[] // checks after remediation',
    '}',
    'Finding:',
    JSON.stringify(data, null, 2),
  ].join('\n');
}

/* ------------------------------ provider calls ----------------------------- */

async function fetchWithTimeout(input: RequestInfo | URL, init: RequestInit): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), AI_TIMEOUT_MS);
  try {
    return await fetch(input, { ...init, signal: controller.signal });
  } catch (error) {
    if (error instanceof Error && error.name === 'AbortError') {
      throw new Error('The AI request timed out. Check your connection and try again.');
    }
    throw new Error('The AI provider could not be reached. Check your connection and configuration.');
  } finally {
    clearTimeout(timer);
  }
}

async function providerError(res: Response): Promise<string> {
  try {
    const data = (await res.json()) as { error?: { message?: string }; message?: string };
    return data.error?.message || data.message || `HTTP ${res.status}`;
  } catch {
    return `HTTP ${res.status}`;
  }
}

async function callGemini(cfg: AiConfig, prompt: string): Promise<string> {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(cfg.model)}:generateContent?key=${encodeURIComponent(cfg.apiKey)}`;
  const res = await fetchWithTimeout(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      contents: [{ role: 'user', parts: [{ text: prompt }] }],
      generationConfig: { temperature: 0.2, responseMimeType: 'application/json' },
    }),
  });
  if (!res.ok) throw new Error(`AI provider error: ${await providerError(res)}`);
  const data = (await res.json()) as {
    candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
  };
  const text = (data.candidates?.[0]?.content?.parts ?? [])
    .map((part) => part.text ?? '')
    .filter(Boolean)
    .join('\n');
  if (!text.trim()) throw new Error('The AI provider returned an empty response.');
  return text;
}

async function callOpenAiCompatible(cfg: AiConfig, prompt: string): Promise<string> {
  const res = await fetchWithTimeout(`${cfg.baseUrl}/chat/completions`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${cfg.apiKey}`,
    },
    body: JSON.stringify({
      model: cfg.model,
      temperature: 0.2,
      response_format: { type: 'json_object' },
      messages: [
        { role: 'system', content: 'You are a security analyst. Return only valid JSON.' },
        { role: 'user', content: prompt },
      ],
    }),
  });
  if (!res.ok) throw new Error(`AI provider error: ${await providerError(res)}`);
  const data = (await res.json()) as {
    choices?: Array<{ message?: { content?: string } }>;
  };
  const text = data.choices?.[0]?.message?.content ?? '';
  if (!text.trim()) throw new Error('The AI provider returned an empty response.');
  return text;
}

async function callProxy(cfg: AiConfig, task: AiTask, prompt: string): Promise<string> {
  const data = await apiFetch<unknown>(cfg.endpoint, {
    method: 'POST',
    json: { task, provider: cfg.provider, model: cfg.model, prompt },
    timeout: AI_TIMEOUT_MS,
  });
  if (typeof data === 'string') return data;
  const payload = data as { text?: string };
  if (typeof payload.text !== 'string' || !payload.text.trim()) {
    throw new Error('The AI endpoint returned an empty response.');
  }
  return payload.text;
}

/* ------------------------------ JSON parsing ------------------------------ */

/** Extract a JSON object from model output (handles ```json fences and prose). */
export function extractJson(text: string): Record<string, unknown> {
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenced ? fenced[1] : text;
  const start = candidate.indexOf('{');
  const end = candidate.lastIndexOf('}');
  if (start === -1 || end === -1 || end <= start) {
    throw new Error('The AI response was not valid JSON.');
  }
  try {
    const parsed = JSON.parse(candidate.slice(start, end + 1));
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      throw new Error('not an object');
    }
    return parsed as Record<string, unknown>;
  } catch {
    throw new Error('The AI response was not valid JSON.');
  }
}

function asString(value: unknown, fallback = ''): string {
  if (typeof value === 'string') return value.trim();
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);
  return fallback;
}

function asStringArray(value: unknown): string[] {
  if (Array.isArray(value)) {
    return value
      .map((item) => (typeof item === 'string' ? item.trim() : asString(item)))
      .filter(Boolean);
  }
  if (typeof value === 'string') {
    return value
      .split(/\n|;/)
      .map((item) => item.replace(/^[-*•\d.)\s]+/, '').trim())
      .filter(Boolean);
  }
  return [];
}

function normaliseInterpretation(raw: Record<string, unknown>): AiInterpretation {
  const explanation = asString(raw.explanation ?? raw.summary);
  if (!explanation) throw new Error('The AI interpretation was missing an explanation.');
  return {
    explanation,
    technical: asString(raw.technical ?? raw.technicalInterpretation),
    impact: asString(raw.impact),
    whyItMatters: asString(raw.whyItMatters ?? raw.why_it_matters),
    verificationSteps: asStringArray(raw.verificationSteps ?? raw.checks),
    limitations: asString(raw.limitations),
  };
}

function normaliseRemediation(raw: Record<string, unknown>): AiRemediation {
  const actions = asStringArray(raw.actions ?? raw.recommendedActions);
  const approach = asString(raw.approach ?? raw.implementationApproach);
  if (actions.length === 0 && !approach) {
    throw new Error('The AI remediation response was empty.');
  }
  return {
    actions,
    approach,
    improvements: asStringArray(raw.improvements ?? raw.securityImprovements),
    priority: asString(raw.priority, 'Not provided'),
    priorityReason: asString(raw.priorityReason ?? raw.priority_reason),
    verificationSteps: asStringArray(raw.verificationSteps ?? raw.verification),
  };
}

/* -------------------------------- public API ------------------------------- */

/**
 * Run the AI assessor for one finding. Throws a friendly Error when the provider
 * is not configured or returns an unusable response. Never mutates the finding.
 */
export async function runAi(task: AiTask, finding: Finding): Promise<AiPayload> {
  const cfg = getAiConfig();
  if (cfg.mode === 'none') {
    throw new Error(
      'AI is not configured. Set VITE_AI_ENDPOINT (backend proxy) or VITE_AI_PROVIDER + the matching VITE_*_API_KEY (local demo) in frontend/.env.',
    );
  }

  const prompt = task === 'interpret' ? interpretationPrompt(finding) : remediationPrompt(finding);
  let text: string;
  if (cfg.mode === 'proxy') {
    text = await callProxy(cfg, task, prompt);
  } else if (cfg.provider === 'gemini') {
    text = await callGemini(cfg, prompt);
  } else {
    text = await callOpenAiCompatible(cfg, prompt);
  }

  const json = extractJson(text);
  // Proxy responses may wrap the payload as { interpretation: {...} } / { remediation: {...} }.
  const unwrap = (key: 'interpretation' | 'remediation'): Record<string, unknown> => {
    const inner = json[key];
    return inner && typeof inner === 'object' && !Array.isArray(inner) ? (inner as Record<string, unknown>) : json;
  };
  return task === 'interpret'
    ? { interpretation: normaliseInterpretation(unwrap('interpretation')) }
    : { remediation: normaliseRemediation(unwrap('remediation')) };
}

/** Label used in the UI so AI content is always visibly attributed. */
export function aiModelLabel(cfg: AiConfig = getAiConfig()): string {
  if (cfg.mode === 'none') return 'AI provider not configured';
  if (cfg.mode === 'proxy') return `AI via backend · ${cfg.provider} · ${cfg.model}`;
  return `${cfg.provider} · ${cfg.model}`;
}
