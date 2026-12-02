import React, { useCallback, useEffect, useState } from 'react';
import { Activity, ExternalLink, RefreshCw, ShieldCheck, Sparkles } from 'lucide-react';

interface LiveServiceNode {
  id: string;
  name: string;
  url: string;
  api_url: string;
  online: boolean;
  latency_ms: number;
  role: string;
  metrics: Record<string, string | number | boolean | null>;
}

interface LiveEcosystemPayload {
  ok: boolean;
  checked_at: string;
  online_count: number;
  total_services: number;
  services: LiveServiceNode[];
}

function fmtMetricValue(key: string, val: string | number | boolean | null): string {
  if (val === null || val === undefined || val === '') return '—';
  if (typeof val === 'boolean') return val ? 'ON' : 'OFF';
  if (key.includes('cop') && typeof val === 'number') {
    return `$${Math.round(val).toLocaleString('es-CO')} COP`;
  }
  if (key.includes('price_per_sec_usd') && typeof val === 'number') {
    return `$${val}/s`;
  }
  if (key.includes('_pct') && typeof val === 'number') {
    return `${val}%`;
  }
  return String(val);
}

export function LiveEcosystemPanel() {
  const [payload, setPayload] = useState<LiveEcosystemPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadLive = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const r = await fetch('/api/live-ecosystem');
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      const data = (await r.json()) as LiveEcosystemPayload;
      setPayload(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to fetch live telemetry');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadLive();
  }, [loadLive]);

  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-emerald-500/30 bg-emerald-500/5 p-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-xs font-extrabold tracking-wide text-emerald-300 uppercase">
            <span className="h-2.5 w-2.5 animate-pulse rounded-full bg-emerald-400" />
            AgentMine Live 24/7 — Real-Time Autonomous Ecosystem Window
          </div>
          <p className="text-xs text-zinc-300">
            Live probes across every deployed AgentMine edge service (no mock metrics).{' '}
            {payload && (
              <span className="text-zinc-400">
                {payload.online_count}/{payload.total_services} edge nodes online · checked{' '}
                {new Date(payload.checked_at).toLocaleTimeString()}
              </span>
            )}
          </p>
        </div>

        <button
          type="button"
          onClick={() => void loadLive()}
          disabled={loading}
          className="flex items-center gap-1.5 rounded-xl border border-emerald-500/40 bg-zinc-900 px-3 py-2 text-xs font-bold text-emerald-300 hover:bg-zinc-800 disabled:opacity-50"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
          {loading ? 'Probing nodes...' : 'Refresh Live Telemetry'}
        </button>
      </div>

      {error && (
        <div className="rounded-xl border border-red-500/40 bg-red-950/40 p-3 text-xs text-red-200">
          {error}
        </div>
      )}

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        {(payload?.services || []).map((svc) => (
          <article
            key={svc.id}
            className="flex flex-col justify-between gap-3 rounded-2xl border border-zinc-800 bg-zinc-900/70 p-4"
          >
            <div>
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="flex items-center gap-2">
                    <span
                      className={`h-2 w-2 rounded-full ${svc.online ? 'bg-emerald-400' : 'bg-red-400'}`}
                    />
                    <h3 className="text-sm font-extrabold text-white">{svc.name}</h3>
                  </div>
                  <p className="mt-1 text-xs text-zinc-400">{svc.role}</p>
                </div>
                <span
                  className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-bold ${
                    svc.online
                      ? 'border border-emerald-500/30 bg-emerald-500/10 text-emerald-300'
                      : 'border border-red-500/30 bg-red-500/10 text-red-300'
                  }`}
                >
                  {svc.online ? `ONLINE · ${svc.latency_ms}ms` : 'OFFLINE'}
                </span>
              </div>

              <div className="mt-3 grid grid-cols-2 gap-2">
                {Object.entries(svc.metrics).map(([k, v]) => (
                  <div key={k} className="rounded-xl border border-zinc-800/90 bg-zinc-950/70 px-2.5 py-2">
                    <div className="text-[10px] font-semibold text-zinc-500 uppercase">
                      {k.replace(/_/g, ' ')}
                    </div>
                    <div className="mt-0.5 truncate font-mono text-xs font-bold text-zinc-100">
                      {fmtMetricValue(k, v)}
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 pt-1">
              <a
                href={svc.url}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 rounded-lg border border-zinc-700 bg-zinc-800 px-2.5 py-1.5 text-xs font-semibold text-white hover:border-emerald-400"
              >
                Open Live Site
                <ExternalLink className="h-3 w-3 text-zinc-400" />
              </a>
              <a
                href={svc.api_url}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 rounded-lg border border-zinc-800 bg-zinc-950 px-2.5 py-1.5 text-xs font-medium text-cyan-300 hover:border-cyan-400"
              >
                <Activity className="h-3 w-3" />
                JSON API
              </a>
            </div>
          </article>
        ))}

        {/* Flagship Private Studio Card */}
        <article className="flex flex-col justify-between gap-3 rounded-2xl border border-rose-500/25 bg-gradient-to-br from-rose-500/5 to-zinc-900/70 p-4 md:col-span-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="flex items-center gap-2">
                <Sparkles className="h-4 w-4 text-rose-400" />
                <h3 className="text-sm font-extrabold text-white">
                  AgentMine Shorts / Studio (Flagship Production Vertical)
                </h3>
              </div>
              <p className="mt-1 text-xs text-zinc-400">
                Autonomous multi-provider video production & 14-day Pilot KPI Scorecard — live-synced with{' '}
                <code className="text-cyan-300">models.agentmine.org/api/compare</code>,{' '}
                <code className="text-amber-300">agentmine-browser-bridge</code> IPC, and{' '}
                <code className="text-emerald-300">agentmine.org/oauth/relay</code>.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <span className="inline-flex items-center gap-1 rounded-full border border-rose-500/30 bg-rose-500/10 px-2.5 py-1 text-[10px] font-bold text-rose-300">
                <ShieldCheck className="h-3 w-3" />
                Private Commercial Vertical
              </span>
              <a
                href="https://shorts.agentmine.org"
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 rounded-lg border border-zinc-700 bg-zinc-800 px-2.5 py-1.5 text-xs font-semibold text-white hover:border-rose-400"
              >
                shorts.agentmine.org
                <ExternalLink className="h-3 w-3 text-zinc-400" />
              </a>
            </div>
          </div>
        </article>
      </div>
    </section>
  );
}
