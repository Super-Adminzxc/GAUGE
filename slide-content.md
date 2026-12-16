# GAUGE — Final Presentation Slides

> RM Woodworks: AI-Assisted Security Assessment & Vulnerability Analysis Platform

---

## Slide 1 — Introduction

<!--
REPORTER GUIDE:
Open by introducing GAUGE as the team's capstone platform, not just a scanner.
Explain that it assesses the security of the RM Woodworks ERP inventory app by combining
real security tools (Nmap and OWASP ZAP) with AI to collect, interpret, and prioritize
vulnerabilities. Emphasize the core rule early: AI only assists — a human assessor always
makes the final decision on whether a finding is a real vulnerability. Keep this slide brief
and set up the rest of the talk.
-->

**GAUGE** is an AI-assisted security assessment platform built to test the security of the
**RM Woodworks ERP inventory web application**.

- Combines established security tools with AI to **collect, interpret, and prioritize** vulnerabilities.
- Two working scanners: **Nmap** (network discovery) and **OWASP ZAP** (web app scanning).
- **Human-in-the-loop**: AI explains and suggests — a human assessor makes the final call.

**Key idea:** AI assists the assessor; it never replaces them.

---

## Slide 2 — Background of the Target System

<!--
REPORTER GUIDE:
Describe the system being tested: the RM Woodworks ERP inventory management web application.
Walk through the tech stack table quickly (React frontend, Laravel backend, SQLite/MySQL
database, Docker/Render deployment). Then list the five security assessment categories the
platform evaluates. Mention that the assessment is scoped and authorized — only approved
targets can be scanned. This gives the audience context for why the platform exists.
-->

**Target:** RM Woodworks ERP inventory management web application.

**Tech stack:**
| Layer | Technology |
|---|---|
| Frontend | React 19 + Vite + TypeScript |
| Backend | Laravel (PHP 8.4) |
| Database | SQLite / MySQL |
| Deployment | Docker / Render |

**Assessment categories:**
1. Authentication & login security
2. Access control & authorization
3. Input validation & injection
4. Session management
5. Information disclosure

---

## Slide 3 — AI Model Used

<!--
REPORTER GUIDE:
Name the three AI models/providers actually wired into GAUGE: Google Gemini
(gemini-2.5-flash, the default), Groq (llama-3.3-70b-versatile), and OpenRouter
(openai/gpt-4o-mini). Explain why the platform uses a multi-provider design: the
assessor can switch providers per request without a rebuild, and every call is
routed through the Laravel backend proxy so API keys never touch the browser.
Highlight the practical reasons for choosing these models: fast and low-cost,
strong instruction-following, and reliable structured JSON output for explanations
and remediation. Close with the safety rule: AI output is advisory and never
marks a finding as Confirmed.
-->

**AI Models Used (3 providers integrated):**

| Provider | Default Model |
|---|---|
| **Google Gemini** *(default)* | `gemini-2.5-flash` |
| **Groq** | `llama-3.3-70b-versatile` |
| **OpenRouter** | `openai/gpt-4o-mini` |

**Why these models:**
- Fast and low-cost — practical for analysis on every finding.
- Strong instruction-following with reliable **structured JSON output**.
- Plain-language explanations + remediation fit student assessors.

**Design notes:**
- **Swappable per request** — assessors can switch provider without a rebuild.
- **Backend proxy** keeps API keys on the server — never in the browser.
- AI is **advisory only** — it never marks a finding "Confirmed".

---

## Slide 4 — Tools Used with AI

<!--
REPORTER GUIDE:
Focus only on the two integrated security tools: OWASP ZAP and Nmap. For OWASP ZAP,
explain that it scans the web app and returns JSON alerts, which GAUGE imports and passes
to AI for plain-language interpretation and remediation suggestions. For Nmap, explain that
it discovers hosts, ports, and services to build reconnaissance data that informs the
assessment scope. Emphasize how they work with AI: raw scanner output is preserved, findings
start as Pending, AI adds explanation only, and the human assessor verifies. Close by
summarizing the flow: scan → collect findings → AI interprets → human verifies → report.
-->

| Tool | Role | How it works with AI |
|---|---|---|
| **OWASP ZAP** | Web application vulnerability scanning | Produces JSON alerts → AI explains impact & suggests remediation |
| **Nmap** | Host, port & service discovery | Builds reconnaissance data → informs the assessment scope |

**How they work with AI:**
- Raw scanner output is preserved untouched.
- Findings start as **Pending** — AI only adds explanation and suggestions.
- A human assessor verifies each finding before it counts.

**Flow:** Scan → collect findings → AI interprets → human verifies → report.
