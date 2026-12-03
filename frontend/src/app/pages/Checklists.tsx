import { useState } from 'react';
import { PageHeader } from '../components/PageHeader';
import { useAppStore } from '../../store/AppStore';
import type { ChecklistItemStatus } from '../../data/sample';

const ITEM_STATUSES: ChecklistItemStatus[] = ['Not tested', 'Passed', 'Failed', 'Not applicable'];

export function Checklists() {
  const { checklists, setChecklistItem, canMutate } = useAppStore();
  const [notes, setNotes] = useState<Record<string, string>>({});

  return (
    <div className="page">
      <PageHeader title="Checklists" description="Manual test checklists. Checklists do not change the score. sample data" />

      {!canMutate ? <p className="muted">Viewer role cannot change data.</p> : null}

      <div className="stack">
        {checklists.map((c) => {
          const done = c.items.filter((i) => i.status !== 'Not tested').length;
          return (
            <section className="panel" key={c.id} aria-labelledby={`cl-${c.id}`}>
              <div className="panel-head-row">
                <h2 id={`cl-${c.id}`} className="panel-title">{c.name}</h2>
                <span className="mono">{done} / {c.items.length} · {Math.round((done / c.items.length) * 100)}%</span>
              </div>
              <div className="progress-track" aria-hidden="true">
                <span className="progress-fill" style={{ width: `${(done / c.items.length) * 100}%` }} />
              </div>
              <ul className="checklist">
                {c.items.map((item) => (
                  <li key={item.id} className="checklist-item">
                    <span className="checklist-label">{item.label}</span>
                    <select
                      aria-label={`${item.label} status`}
                      value={item.status}
                      disabled={!canMutate}
                      onChange={(e) => setChecklistItem(c.id, item.id, e.target.value as ChecklistItemStatus)}
                    >
                      {ITEM_STATUSES.map((s) => <option key={s} value={s}>{s}</option>)}
                    </select>
                    <input
                      aria-label={`${item.label} note`}
                      placeholder="Note…"
                      value={notes[`${c.id}:${item.id}`] ?? item.note}
                      disabled={!canMutate}
                      onChange={(e) => setNotes((p) => ({ ...p, [`${c.id}:${item.id}`]: e.target.value }))}
                      onBlur={(e) => setChecklistItem(c.id, item.id, item.status, e.target.value)}
                    />
                  </li>
                ))}
              </ul>
            </section>
          );
        })}
      </div>
    </div>
  );
}
