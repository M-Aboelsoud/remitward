import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ChevronDown, ChevronRight, History, Search } from 'lucide-react';
import { apiClient } from '../../api/client';
import type { AuditLogEntry, PaginationMeta } from '../../types/api';
import { formatActionLabel } from '../../utils/format';
import { useAuth } from '../auth/authContext';

interface AuditLogResponse {
  data: AuditLogEntry[];
  filters: {
    entity_types: string[];
  };
  meta: PaginationMeta;
}

export function AuditLogPage() {
  const { activeOrganization } = useAuth();
  const [search, setSearch] = useState('');
  const [entityType, setEntityType] = useState('');
  const [actorType, setActorType] = useState('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [page, setPage] = useState(1);
  const [expandedId, setExpandedId] = useState<number | null>(null);

  const { data, isLoading } = useQuery({
    queryKey: ['audit-logs', activeOrganization?.id, search, entityType, actorType, dateFrom, dateTo, page],
    queryFn: async () => {
      const params: Record<string, string | number> = { page, per_page: 25 };
      if (search.trim()) params.search = search.trim();
      if (entityType) params.entity_type = entityType;
      if (actorType) params.actor_type = actorType;
      if (dateFrom) params.date_from = dateFrom;
      if (dateTo) params.date_to = dateTo;

      const res = await apiClient.get<AuditLogResponse>('/audit-logs', { params });
      return res.data;
    },
    enabled: Boolean(activeOrganization),
  });

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold tracking-tight text-ink sm:text-2xl">
          Immutable Audit Log
        </h1>
        <p className="mt-0.5 text-sm text-ink-muted">
          Tamper-proof operational ledger attributing every financial mutation, AI draft, and guardrail event.
        </p>
      </div>

      {/* Filter Strip */}
      <div className="grid grid-cols-1 gap-3 rounded-xl border border-line bg-surface p-4 shadow-xs sm:grid-cols-2 lg:grid-cols-5">
        <div className="relative lg:col-span-2">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-muted" />
          <input
            type="search"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            placeholder="Search action or teammate name…"
            className="w-full rounded-md border border-line bg-canvas py-2 pl-9 pr-3 text-xs text-ink focus:border-brand-600 focus:outline-none"
          />
        </div>

        <select
          value={entityType}
          onChange={(e) => {
            setEntityType(e.target.value);
            setPage(1);
          }}
          className="rounded-md border border-line bg-canvas px-3 py-2 text-xs font-medium text-ink focus:border-brand-600 focus:outline-none"
        >
          <option value="">All entities</option>
          {(data?.filters.entity_types ?? []).map((type) => (
            <option key={type} value={type}>
              {type}
            </option>
          ))}
        </select>

        <select
          value={actorType}
          onChange={(e) => {
            setActorType(e.target.value);
            setPage(1);
          }}
          className="rounded-md border border-line bg-canvas px-3 py-2 text-xs font-medium text-ink focus:border-brand-600 focus:outline-none"
        >
          <option value="">All actors</option>
          <option value="user">User</option>
          <option value="ai">AI Engine</option>
          <option value="system">System Scheduler</option>
        </select>

        <div className="grid grid-cols-2 gap-1.5">
          <input
            type="date"
            aria-label="From date"
            value={dateFrom}
            onChange={(e) => {
              setDateFrom(e.target.value);
              setPage(1);
            }}
            className="font-financial rounded-md border border-line bg-canvas px-2 py-2 text-[11px] text-ink focus:border-brand-600 focus:outline-none"
          />
          <input
            type="date"
            aria-label="To date"
            value={dateTo}
            onChange={(e) => {
              setDateTo(e.target.value);
              setPage(1);
            }}
            className="font-financial rounded-md border border-line bg-canvas px-2 py-2 text-[11px] text-ink focus:border-brand-600 focus:outline-none"
          />
        </div>
      </div>

      {/* Audit Events List */}
      <div className="overflow-hidden rounded-xl border border-line bg-surface shadow-xs">
        {isLoading ? (
          <div className="p-6 text-sm text-ink-muted">Loading audit records…</div>
        ) : data && data.data.length > 0 ? (
          <>
            <ul className="divide-y divide-line">
              {data.data.map((entry) => {
                const hasDetails = Boolean(entry.before_data || entry.after_data);
                const isExpanded = expandedId === entry.id;

                return (
                  <li key={entry.id} className="p-4 text-xs">
                    <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                      <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <History className="h-3.5 w-3.5 shrink-0 text-brand-600" />
                          <span className="font-semibold text-ink">{formatActionLabel(entry.action)}</span>
                          <span className="rounded bg-canvas px-1.5 py-0.5 font-mono text-[10px] text-ink-muted">
                            {entry.entity_type}
                            {entry.entity_id ? ` #${entry.entity_id}` : ''}
                          </span>
                          <span className="rounded-full border border-line px-2 py-0.5 text-[10px] font-semibold uppercase text-ink-muted">
                            {entry.actor_type}
                          </span>
                        </div>
                        <div className="text-ink-muted">
                          By <strong className="text-ink">{entry.actor_name}</strong>
                          {entry.actor_email ? ` (${entry.actor_email})` : ''}
                          {entry.ip_address ? ` · IP ${entry.ip_address}` : ''}
                        </div>
                      </div>

                      <div className="flex shrink-0 items-center gap-3">
                        <span className="font-financial text-[11px] text-ink-muted">
                          {entry.created_at.slice(0, 19).replace('T', ' ')} UTC
                        </span>
                        {hasDetails ? (
                          <button
                            type="button"
                            onClick={() => setExpandedId(isExpanded ? null : entry.id)}
                            className="inline-flex items-center gap-1 rounded border border-line px-2 py-1 text-[11px] font-semibold text-ink hover:bg-slate-50"
                          >
                            {isExpanded ? <ChevronDown className="h-3 w-3" /> : <ChevronRight className="h-3 w-3" />}
                            Diff
                          </button>
                        ) : null}
                      </div>
                    </div>

                    {isExpanded && hasDetails ? (
                      <div className="mt-3 grid grid-cols-1 gap-3 rounded-lg border border-line bg-canvas p-3 md:grid-cols-2">
                        <div>
                          <div className="mb-1 text-[10px] font-semibold uppercase text-ink-muted">Before</div>
                          <pre className="overflow-x-auto font-mono text-[11px] text-ink">
                            {entry.before_data ? JSON.stringify(entry.before_data, null, 2) : 'null'}
                          </pre>
                        </div>
                        <div>
                          <div className="mb-1 text-[10px] font-semibold uppercase text-ink-muted">After</div>
                          <pre className="overflow-x-auto font-mono text-[11px] text-ink">
                            {entry.after_data ? JSON.stringify(entry.after_data, null, 2) : 'null'}
                          </pre>
                        </div>
                      </div>
                    ) : null}
                  </li>
                );
              })}
            </ul>

            {data.meta.last_page > 1 ? (
              <div className="flex items-center justify-between border-t border-line px-5 py-3 text-xs text-ink-muted">
                <span>
                  Page {data.meta.current_page} of {data.meta.last_page} ({data.meta.total} events)
                </span>
                <div className="flex gap-2">
                  <button
                    type="button"
                    disabled={page <= 1}
                    onClick={() => setPage((p) => p - 1)}
                    className="rounded border border-line px-3 py-1.5 font-semibold text-ink disabled:opacity-40"
                  >
                    Previous
                  </button>
                  <button
                    type="button"
                    disabled={page >= data.meta.last_page}
                    onClick={() => setPage((p) => p + 1)}
                    className="rounded border border-line px-3 py-1.5 font-semibold text-ink disabled:opacity-40"
                  >
                    Next
                  </button>
                </div>
              </div>
            ) : null}
          </>
        ) : (
          <div className="p-8 text-center text-sm text-ink-muted">
            No audit events match your current filters.
          </div>
        )}
      </div>
    </div>
  );
}