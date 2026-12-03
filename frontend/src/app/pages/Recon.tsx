import { useMemo, useState } from 'react';
import { PageHeader } from '../components/PageHeader';
import { DataTable, type Column } from '../components/DataTable';
import { FilterBar, SearchInput } from '../components/FilterBar';
import { EmptyState } from '../components/EmptyState';
import { reconDns, reconEndpoints, reconHosts, reconPorts, type ReconRow } from '../../data/sample';

const TABS = ['Hosts', 'DNS', 'Ports & Services', 'Endpoints'] as const;
type Tab = (typeof TABS)[number];

export function Recon() {
  const [tab, setTab] = useState<Tab>('Hosts');
  const [search, setSearch] = useState('');
  const [sortKey, setSortKey] = useState<keyof ReconRow>('host');

  const portCols: Column<ReconRow>[] = [
    { key: 'host', header: 'Host', render: (r) => <span className="mono">{r.host}</span> },
    { key: 'port', header: 'Port', render: (r) => <span className="mono">{r.port}</span> },
    { key: 'service', header: 'Service', render: (r) => r.service },
    { key: 'state', header: 'State', render: (r) => r.state },
    { key: 'source', header: 'Source', render: (r) => r.source },
    { key: 'collectedAt', header: 'Collected at', render: (r) => <span className="mono">{r.collectedAt}</span> },
  ];

  const filteredPorts = useMemo(() => {
    const q = search.trim().toLowerCase();
    let rows = reconPorts.filter((r) => !q || `${r.host} ${r.port} ${r.service} ${r.state} ${r.source}`.toLowerCase().includes(q));
    rows = [...rows].sort((a, b) => String(a[sortKey]).localeCompare(String(b[sortKey])));
    return rows;
  }, [search, sortKey]);

  return (
    <div className="page">
      <PageHeader title="Reconnaissance" description="Hosts, DNS, ports & services and endpoints discovered in scope. sample data" />

      <div className="tabs" role="tablist" aria-label="Recon sections">
        {TABS.map((t) => (
          <button key={t} type="button" role="tab" aria-selected={tab === t} className={`tab ${tab === t ? 'is-active' : ''}`} onClick={() => setTab(t)}>
            {t}
          </button>
        ))}
      </div>

      <section className="panel" role="tabpanel">
        {tab === 'Hosts' ? (
          reconHosts.length ? (
            <ul className="recent-list">{reconHosts.map((h) => <li key={h} className="recent-item mono">{h}</li>)}</ul>
          ) : <EmptyState title="No hosts" />
        ) : null}

        {tab === 'DNS' ? (
          reconDns.length ? (
            <ul className="recent-list">{reconDns.map((d) => <li key={d} className="recent-item mono">{d}</li>)}</ul>
          ) : <EmptyState title="No DNS records" />
        ) : null}

        {tab === 'Ports & Services' ? (
          <>
            <FilterBar>
              <SearchInput value={search} onChange={setSearch} label="Search" placeholder="Search host, service…" />
              <label className="filter-select">
                <span className="sr-only">Sort</span>
                <select value={sortKey} onChange={(e) => setSortKey(e.target.value as keyof ReconRow)}>
                  {(['host', 'port', 'service', 'state', 'source', 'collectedAt'] as (keyof ReconRow)[]).map((k) => (
                    <option key={k} value={k}>Sort: {k}</option>
                  ))}
                </select>
              </label>
            </FilterBar>
            <DataTable columns={portCols} rows={filteredPorts} rowKey={(r) => r.host + r.port} empty={<EmptyState title="No ports" />} />
          </>
        ) : null}

        {tab === 'Endpoints' ? (
          reconEndpoints.length ? (
            <ul className="recent-list">{reconEndpoints.map((e) => <li key={e} className="recent-item mono">{e}</li>)}</ul>
          ) : <EmptyState title="No endpoints" />
        ) : null}
      </section>
    </div>
  );
}
