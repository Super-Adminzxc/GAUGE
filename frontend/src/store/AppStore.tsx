import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react';
import {
  activitySeed,
  checklists as seedChecklists,
  CURRENT_USER,
  findings as seedFindings,
  type ActivityEntry,
  type Checklist,
  type ChecklistItemStatus,
  type Finding,
  type Remediation,
  type RemediationStatus,
  type Role,
  type Status,
} from '../data/sample';
import { computeScore, scoreBand } from '../lib/scoring';

/**
 * One central store (GAUGE App Instructions §3): a change on any page updates
 * counters, badge, gauge and reports. Mock only — nothing persists; no backend.
 */

export interface Toast {
  id: number;
  message: string;
  kind: 'info' | 'success' | 'error';
}

interface AppStoreValue {
  findings: Finding[];
  checklists: Checklist[];
  activity: ActivityEntry[];
  role: Role;
  userName: string;
  toasts: Toast[];

  /* derived */
  score: number;
  band: ReturnType<typeof scoreBand>;
  pendingCount: number;
  canMutate: boolean; // false for Viewer
  canMarkFixed: boolean; // Assessor or Admin

  /* actions */
  setRole: (role: Role) => void;
  setVerdict: (id: string, status: Status, note?: string) => boolean;
  addNote: (id: string, note: string) => boolean;
  resetToPending: (id: string) => boolean;
  setRemediation: (id: string, patch: Partial<Remediation>) => boolean;
  markFixed: (id: string, retestNote: string) => boolean;
  setChecklistItem: (checklistId: string, itemId: string, status: ChecklistItemStatus, note?: string) => boolean;
  resetSampleData: () => void;
  toast: (message: string, kind?: Toast['kind']) => void;
  dismissToast: (id: number) => void;
}

const AppStore = createContext<AppStoreValue | null>(null);

function cloneFindings(): Finding[] {
  return seedFindings.map((f) => ({ ...f, remediation: f.remediation ? { ...f.remediation } : undefined }));
}
function cloneChecklists(): Checklist[] {
  return seedChecklists.map((c) => ({ ...c, items: c.items.map((i) => ({ ...i })) }));
}

let activityCounter = activitySeed.length;
let toastCounter = 0;

export function AppStoreProvider({ children }: { children: ReactNode }) {
  const [findings, setFindings] = useState<Finding[]>(cloneFindings);
  const [checklists, setChecklists] = useState<Checklist[]>(cloneChecklists);
  const [activity, setActivity] = useState<ActivityEntry[]>(() => activitySeed.map((a) => ({ ...a })));
  const [role, setRoleState] = useState<Role>(CURRENT_USER.role);
  const [toasts, setToasts] = useState<Toast[]>([]);

  const canMutate = role !== 'Viewer';
  const canMarkFixed = role === 'Assessor' || role === 'Admin';

  const score = useMemo(() => computeScore(findings), [findings]);
  const band = scoreBand(score);
  const pendingCount = useMemo(() => findings.filter((f) => f.status === 'Pending').length, [findings]);

  const log = useCallback(
    (action: string, object: string) => {
      const now = new Date();
      const time = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')} ${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
      activityCounter += 1;
      setActivity((prev) => [{ id: `E-${activityCounter}`, time, user: CURRENT_USER.name, action, object }, ...prev]);
    },
    [],
  );

  const toast = useCallback((message: string, kind: Toast['kind'] = 'info') => {
    toastCounter += 1;
    const id = toastCounter;
    setToasts((prev) => [...prev, { id, message, kind }]);
    window.setTimeout(() => setToasts((prev) => prev.filter((t) => t.id !== id)), 4000);
  }, []);

  const dismissToast = useCallback((id: number) => setToasts((prev) => prev.filter((t) => t.id !== id)), []);

  const setRole = useCallback((next: Role) => setRoleState(next), []);

  const setVerdict = useCallback(
    (id: string, status: Status, note?: string): boolean => {
      if (role === 'Viewer') {
        toast('Viewer role cannot change data.', 'error');
        return false;
      }
      // Rejecting requires a note.
      if (status === 'Rejected' && !note?.trim()) {
        toast('Rejecting requires a note.', 'error');
        return false;
      }
      setFindings((prev) =>
        prev.map((f) =>
          f.id === id
            ? {
                ...f,
                status,
                verdictNote: status === 'Rejected' ? note?.trim() : f.verdictNote,
                // Confirming a finding opens remediation (if not already tracked).
                remediation:
                  status === 'Confirmed'
                    ? f.remediation ?? { owner: CURRENT_USER.name, dueDate: '', status: 'Open' as RemediationStatus }
                    : f.remediation,
              }
            : f,
        ),
      );
      log(status === 'Confirmed' ? 'Confirmed' : status === 'Rejected' ? 'Rejected' : 'Reset to pending', id);
      toast(`${id}: ${status}`);
      return true;
    },
    [role, log, toast],
  );

  const addNote = useCallback(
    (id: string, note: string): boolean => {
      if (role === 'Viewer') {
        toast('Viewer role cannot change data.', 'error');
        return false;
      }
      if (!note.trim()) return false;
      setFindings((prev) => prev.map((f) => (f.id === id ? { ...f, verdictNote: note.trim() } : f)));
      log('Note added', id);
      toast('Note added.');
      return true;
    },
    [role, log, toast],
  );

  const resetToPending = useCallback(
    (id: string): boolean => setVerdict(id, 'Pending'),
    [setVerdict],
  );

  const setRemediation = useCallback(
    (id: string, patch: Partial<Remediation>): boolean => {
      if (role === 'Viewer') {
        toast('Viewer role cannot change data.', 'error');
        return false;
      }
      setFindings((prev) =>
        prev.map((f) =>
          f.id === id
            ? {
                ...f,
                remediation: {
                  owner: f.remediation?.owner ?? '',
                  dueDate: f.remediation?.dueDate ?? '',
                  status: f.remediation?.status ?? 'Open',
                  retestNote: f.remediation?.retestNote,
                  ...patch,
                },
              }
            : f,
        ),
      );
      return true;
    },
    [role, toast],
  );

  const markFixed = useCallback(
    (id: string, retestNote: string): boolean => {
      if (!canMarkFixed) {
        toast('Only an Assessor can mark Fixed.', 'error');
        return false;
      }
      if (!retestNote.trim()) {
        toast('A retest note is required to mark Fixed.', 'error');
        return false;
      }
      setFindings((prev) =>
        prev.map((f) =>
          f.id === id
            ? { ...f, remediation: { owner: f.remediation?.owner ?? '', dueDate: f.remediation?.dueDate ?? '', status: 'Fixed', retestNote: retestNote.trim() } }
            : f,
        ),
      );
      log('Marked Fixed', id);
      toast(`${id}: Fixed`);
      return true;
    },
    [canMarkFixed, log, toast],
  );

  const setChecklistItem = useCallback(
    (checklistId: string, itemId: string, status: ChecklistItemStatus, note?: string): boolean => {
      if (role === 'Viewer') {
        toast('Viewer role cannot change data.', 'error');
        return false;
      }
      setChecklists((prev) =>
        prev.map((c) =>
          c.id === checklistId
            ? { ...c, items: c.items.map((i) => (i.id === itemId ? { ...i, status, note: note ?? i.note } : i)) }
            : c,
        ),
      );
      return true;
    },
    [role, toast],
  );

  const resetSampleData = useCallback(() => {
    setFindings(cloneFindings());
    setChecklists(cloneChecklists());
    setActivity(activitySeed.map((a) => ({ ...a })));
    toast('Sample data reset.');
  }, [toast]);

  const value = useMemo<AppStoreValue>(
    () => ({
      findings, checklists, activity, role, userName: CURRENT_USER.name, toasts,
      score, band, pendingCount, canMutate, canMarkFixed,
      setRole, setVerdict, addNote, resetToPending, setRemediation, markFixed, setChecklistItem, resetSampleData, toast, dismissToast,
    }),
    [findings, checklists, activity, role, toasts, score, band, pendingCount, canMutate, canMarkFixed, setRole, setVerdict, addNote, resetToPending, setRemediation, markFixed, setChecklistItem, resetSampleData, toast, dismissToast],
  );

  return <AppStore.Provider value={value}>{children}</AppStore.Provider>;
}

export function useAppStore(): AppStoreValue {
  const ctx = useContext(AppStore);
  if (!ctx) throw new Error('useAppStore must be used within AppStoreProvider');
  return ctx;
}
