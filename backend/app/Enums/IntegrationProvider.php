<?php

namespace App\Enums;

enum IntegrationProvider: string
{
    case Zap = 'zap';
    case Nmap = 'nmap';
    case Burp = 'burp';
    case Nuclei = 'nuclei';
    case Gemini = 'gemini';
    case Groq = 'groq';
    case OpenRouter = 'openrouter';
    case OpenAi = 'openai';
    case DeepSeek = 'deepseek';
}
