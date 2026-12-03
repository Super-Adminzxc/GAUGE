import { useMemo, useState } from 'react';
import { PageHeader } from '../components/PageHeader';
import { DataTable, type Column } from '../components/DataTable';
import { FilterBar, SearchInput } from '../components/FilterBar';
import { EmptyState } from '../components/EmptyState';
import { useAppStore } from '../../store/AppStore';
import type { ActivityEntry } from '../../data/sample';

export function Activity() {
  const { activity } = useAppStore();
  const [search, setSearch] = useState('');
  const [user, setUser] = useState('');
  const [action, setAction] = useState('');

  const users = Array.from(new Set(activity.map((a) => a.user)));
  const actions = Array.from(new Set(activity.map((a) => a.action)));

  const rows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return activity.filter((a) => {
      if (user && a.user !== user) return false;
      if (action && a.action !== action) return false;
      if (q && !(`${a.user} ${a.action} ${a.object}`.toLowerCase().includes(q))) return false;
      return true;
    });
  }, [activity, search, user, action]);

  const columns: Column<ActivityEntry>[] = [
    { key: 'time', header: 'Time', render: (a) => <span className="mono">{a.time}</span> },
    { key: 'user', header: 'User', render: (a) => a.user },
    { key: 'action', header: 'Action', render: (a) => a.action },
    { key: 'object', header: 'Object', render: (a) => <span className="mono">{a.object}</span> },
  ];

  return (
    <div className="page">
      <PageHeader title="Activity Log" description="Actions taken in this prototype session. Not a real audit trail. sample data" />

      <FilterBar>
        <SearchInput value={search} onChange={setSearch} label="Search" placeholder="Search…" />
        <label className="filter-select">
          <span className="sr-only">User</span>
          <select value={user} onChange={(e) => setUser(e.target.value)}>
            <option value="">User: all</option>
            {users.map((u) => <option key={u} value={u}>{u}</option>)}
          </select>
        </label>
        <label className="filter-select">
          <span className="sr-only">Action</span>
          <select value={action} onChange={(e) => setAction(e.target.value)}>
            <option value="">Action: all</option>
            {actions.map((a) => <option key={a} value={a}>{a}</option>)}
          </select>
        </label>
      </FilterBar>

      <DataTable columns={columns} rows={rows} rowKey={(a) => a.id} empty={<EmptyState title="No activity" />} />
    </div>
  );
}
