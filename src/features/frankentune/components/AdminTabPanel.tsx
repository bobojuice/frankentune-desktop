import { useCallback, useEffect, useState } from 'react';
import { Check, Pause, Play, RefreshCw, Trash2, X } from 'lucide-react';
import { showToast } from '@/lib/dom/toast';
import { frankentuneFetch } from '../api';
import type { FollowApproval, FollowHousehold, FollowMode, FollowMonitor } from '../types';

export default function AdminTabPanel() {
  const [approvalFilter, setApprovalFilter] = useState<'pending' | 'dismissed'>('pending');
  const [approvalMode, setApprovalMode] = useState<'default' | FollowMode>('default');
  const [approvals, setApprovals] = useState<FollowApproval[]>([]);
  const [household, setHousehold] = useState<FollowHousehold | null>(null);
  const [monitors, setMonitors] = useState<FollowMonitor[]>([]);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadAll = useCallback(async (filter: 'pending' | 'dismissed') => {
    setLoading(true);
    setError(null);
    try {
      const [appList, hh, monList] = await Promise.all([
        frankentuneFetch<FollowApproval[]>(`/follows/approvals?state=${filter}`),
        frankentuneFetch<FollowHousehold>('/follows/household'),
        frankentuneFetch<FollowMonitor[]>('/follows/monitors'),
      ]);
      setApprovals(Array.isArray(appList) ? appList : []);
      setHousehold(hh ?? null);
      setMonitors(Array.isArray(monList) ? monList : []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Household admin endpoints unavailable');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAll(approvalFilter);
  }, [approvalFilter, loadAll]);

  const runAction = async (
    path: string,
    method: 'DELETE' | 'PATCH' | 'POST' | 'PUT',
    body?: unknown,
    successMsg?: string,
  ) => {
    setBusy(true);
    try {
      await frankentuneFetch(path, { method, body });
      if (successMsg) showToast(successMsg, 2200, 'success');
      await loadAll(approvalFilter);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Action failed', 3000, 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleSetHouseholdMode = (nextMode: FollowMode) => {
    if (!household) return;
    const nextSettings = {
      ...household.settings,
      what: nextMode === 'new' ? ('new_only' as const) : ('everything_missing' as const),
    };
    void runAction(
      '/follows/household',
      'PUT',
      { mode: nextMode, settings: nextSettings },
      `Household default set to ${nextMode === 'new' ? 'New releases' : 'Everything'}`,
    );
  };

  return (
    <>
      <div className="ft-card-actions">
        <button
          type="button"
          className="btn btn-surface"
          onClick={() => void loadAll(approvalFilter)}
          disabled={loading || busy}
        >
          <RefreshCw size={14} /> Refresh
        </button>
      </div>

      {error && <div className="ft-empty">{error}</div>}

      <div className="ft-section-title">Follow Approvals</div>
      <div className="ft-search-controls">
        <div className="ft-pill-row">
          {(['pending', 'dismissed'] as const).map(st => (
            <button
              key={st}
              type="button"
              className={`ft-pill ${approvalFilter === st ? 'active' : ''}`}
              onClick={() => setApprovalFilter(st)}
            >
              {st === 'pending' ? 'Pending' : 'Dismissed'}
            </button>
          ))}
        </div>
        {approvalFilter === 'pending' && (
          <div className="ft-pill-row">
            {(
              [
                ['default', 'Approve as: Household default'],
                ['new', 'New releases'],
                ['all', 'Everything'],
              ] as const
            ).map(([val, label]) => (
              <button
                key={val}
                type="button"
                className={`ft-pill ${approvalMode === val ? 'active' : ''}`}
                onClick={() => setApprovalMode(val)}
              >
                {label}
              </button>
            ))}
          </div>
        )}
      </div>

      <div className="ft-list">
        {approvals.map(item => (
          <div key={item.id} className="ft-row">
            <div className="ft-row-info">
              <div className="ft-card-title">{item.artist_name}</div>
              <div className="ft-card-sub">
                {item.likers} {item.likers === 1 ? 'like' : 'likes'}
              </div>
            </div>
            <div className="ft-card-actions" style={{ marginTop: 0 }}>
              {approvalFilter === 'pending' ? (
                <>
                  <button
                    type="button"
                    className="btn btn-primary"
                    disabled={busy}
                    onClick={() =>
                      void runAction(
                        `/follows/approvals/${item.id}/approve`,
                        'POST',
                        approvalMode !== 'default' ? { mode: approvalMode } : {},
                        `Approved ${item.artist_name}`,
                      )
                    }
                  >
                    <Check size={13} /> Approve
                  </button>
                  <button
                    type="button"
                    className="btn btn-surface"
                    disabled={busy}
                    onClick={() =>
                      void runAction(
                        `/follows/approvals/${item.id}/dismiss`,
                        'POST',
                        {},
                        `Dismissed ${item.artist_name}`,
                      )
                    }
                  >
                    <X size={13} /> Dismiss
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  className="btn btn-surface"
                  disabled={busy}
                  onClick={() =>
                    void runAction(
                      `/follows/approvals/${item.id}/reconsider`,
                      'POST',
                      {},
                      `Moved ${item.artist_name} back to Pending`,
                    )
                  }
                >
                  Reconsider
                </button>
              )}
            </div>
          </div>
        ))}
        {!loading && approvals.length === 0 && (
          <div className="ft-empty">No {approvalFilter} follow approvals.</div>
        )}
      </div>

      {household && (
        <>
          <div className="ft-section-title">Household Default Mode</div>
          <div className="ft-row">
            <div className="ft-row-info">
              <div className="ft-card-title">
                {household.mode === 'new' ? 'New releases only' : 'Everything missing'}
              </div>
              <div className="ft-card-sub">
                Applies to future approved artists and monitors using household defaults.
              </div>
            </div>
            <div className="ft-pill-row">
              <button
                type="button"
                className={`ft-pill ${household.mode === 'new' ? 'active' : ''}`}
                disabled={busy}
                onClick={() => handleSetHouseholdMode('new')}
              >
                New releases
              </button>
              <button
                type="button"
                className={`ft-pill ${household.mode === 'all' ? 'active' : ''}`}
                disabled={busy}
                onClick={() => handleSetHouseholdMode('all')}
              >
                Everything
              </button>
            </div>
          </div>
        </>
      )}

      <div className="ft-section-title">Household Monitors ({monitors.length})</div>
      <div className="ft-list">
        {monitors.map(mon => (
          <div key={mon.id} className="ft-row">
            <div className="ft-row-info">
              <div className="ft-card-title">{mon.artist_name}</div>
              <div className="ft-card-sub">
                {mon.status} · {mon.mode === 'new' ? 'New releases' : 'Everything'} · {mon.likers}{' '}
                {mon.likers === 1 ? 'like' : 'likes'}
              </div>
            </div>
            <div className="ft-card-actions" style={{ marginTop: 0 }}>
              <button
                type="button"
                className="btn btn-surface"
                disabled={busy}
                onClick={() =>
                  void runAction(
                    `/follows/monitors/${mon.id}`,
                    'PATCH',
                    { status: mon.status === 'active' ? 'paused' : 'active' },
                    `${mon.artist_name} ${mon.status === 'active' ? 'paused' : 'resumed'}`,
                  )
                }
              >
                {mon.status === 'active' ? <Pause size={13} /> : <Play size={13} />}
                {mon.status === 'active' ? 'Pause' : 'Resume'}
              </button>
              <button
                type="button"
                className="btn btn-surface"
                disabled={busy}
                onClick={() =>
                  void runAction(
                    `/follows/monitors/${mon.id}`,
                    'PATCH',
                    { mode: mon.mode === 'new' ? 'all' : 'new' },
                    `${mon.artist_name} set to ${mon.mode === 'new' ? 'Everything' : 'New releases'}`,
                  )
                }
              >
                {mon.mode === 'new' ? 'Switch to Everything' : 'Switch to New releases'}
              </button>
              <button
                type="button"
                className="btn btn-surface"
                disabled={busy}
                onClick={() => {
                  if (
                    window.confirm(
                      `Remove the monitor for ${mon.artist_name}? Likes and music stay.`,
                    )
                  ) {
                    void runAction(
                      `/follows/monitors/${mon.id}`,
                      'DELETE',
                      undefined,
                      `Removed monitor for ${mon.artist_name}`,
                    );
                  }
                }}
              >
                <Trash2 size={13} /> Remove
              </button>
            </div>
          </div>
        ))}
        {!loading && monitors.length === 0 && (
          <div className="ft-empty">No monitored artists yet.</div>
        )}
      </div>
    </>
  );
}
