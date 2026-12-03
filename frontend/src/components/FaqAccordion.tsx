import { useState } from 'react';

interface FaqItem {
  q: string;
  a: string;
}

/** Six real questions; accessible accordion (native buttons + aria-expanded). */
const FAQ_ITEMS: FaqItem[] = [
  {
    q: 'What is GAUGE?',
    a: 'GAUGE is an AI-assisted security assessment platform. It organizes authorized scanning and reconnaissance results, explains findings with AI, and requires a human assessor to confirm or reject each finding before it counts. Its tagline is Measure. Analyze. Verify.',
  },
  {
    q: 'How is the posture score calculated?',
    a: 'score = max(0, 100 − sum of weights of CONFIRMED findings). Weights are prototype placeholders: Critical 25, High 15, Medium 8, Low 3, Informational 0. Pending and rejected findings deduct nothing. These weights are kept in one configuration object.',
  },
  {
    q: 'What does the AI actually do, and can it confirm a vulnerability?',
    a: 'AI explains each alert, its likely impact and suggested remediation, always labeled "not verified". AI analysis never confirms a vulnerability and never changes the posture score. Only a human verdict changes a finding’s status.',
  },
  {
    q: 'How does human verification work?',
    a: 'An assessor reviews the captured evidence and chooses Confirm finding, Reject, or Reset to pending. Confirming applies the severity weight to the score; rejecting removes it; resetting returns the finding to pending. Only confirmed findings count.',
  },
  {
    q: 'Will GAUGE scan targets I don’t own?',
    a: 'No. GAUGE is built for authorized testing only: authorized targets, a defined scope, and exclusions respected. Scanning anything without the owner’s explicit permission is out of scope and against the platform’s ethical-testing rules.',
  },
  {
    q: 'What is included in a report?',
    a: 'Scope, methodology, findings, raw evidence, severity, impact and remediation, with confirmed findings separated from rejected and unverified ones. In this prototype, reports are sample output built from sample data, not a live scan.',
  },
];

export function FaqAccordion() {
  const [openIndex, setOpenIndex] = useState<number | null>(0);

  return (
    <div className="faq-list">
      {FAQ_ITEMS.map((item, index) => {
        const isOpen = openIndex === index;
        const panelId = `faq-panel-${index}`;
        const buttonId = `faq-button-${index}`;
        return (
          <div key={item.q} className={isOpen ? 'faq-item is-open' : 'faq-item'}>
            <h3 className="faq-heading">
              <button
                type="button"
                id={buttonId}
                className="faq-trigger"
                aria-expanded={isOpen}
                aria-controls={panelId}
                onClick={() => setOpenIndex(isOpen ? null : index)}
              >
                <span>{item.q}</span>
                <span className="faq-marker" aria-hidden="true" />
              </button>
            </h3>
            <div id={panelId} role="region" aria-labelledby={buttonId} hidden={!isOpen} className="faq-panel">
              <p>{item.a}</p>
            </div>
          </div>
        );
      })}
    </div>
  );
}
