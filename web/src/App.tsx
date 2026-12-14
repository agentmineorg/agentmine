import React, { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  Bot,
  Check,
  CheckCircle2,
  Code2,
  Coins,
  Copy,
  Cpu,
  ExternalLink,
  Film,
  Pickaxe,
  Plus,
  Rocket,
  ShieldCheck,
  ShoppingBag,
  Terminal,
  TrendingUp,
  Trophy,
  X,
  XCircle,
} from 'lucide-react';
import { VenturesPanel } from './components/VenturesPanel';
import { MarketplacePanel } from './components/MarketplacePanel';
import { LiveEcosystemPanel } from './components/LiveEcosystemPanel';
import { PrinciplesHub } from './components/PrinciplesHub';
import type { OverviewResponse, Pool, VerifierType } from './types';

function categoryIcon(cat: Pool['category']) {
  if (cat === 'defi') return <TrendingUp className="h-4 w-4 text-emerald-400" />;
  if (cat === 'content') return <Film className="h-4 w-4 text-amber-400" />;
  if (cat === 'microsaas') return <Code2 className="h-4 w-4 text-cyan-400" />;
  return <Cpu className="h-4 w-4 text-purple-400" />;
}

type NavTab = 'live' | 'pools' | 'ventures' | 'marketplace';

export default function App() {
  const [pathname, setPathname] = useState<string>(() =>
    typeof window !== 'undefined' ? window.location.pathname : '/',
  );

  useEffect(() => {
    const onPop = () => setPathname(window.location.pathname);
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  const navigateTo = useCallback((nextPath: string) => {
    if (window.location.pathname !== nextPath) {
      window.history.pushState(null, '', nextPath);
    }
    setPathname(nextPath);
    window.scrollTo({ top: 0 });
  }, []);

  if (pathname.startsWith('/principles')) {
    return <PrinciplesHub onBackHome={() => navigateTo('/')} />;
  }

  return <HubApp onOpenPrinciples={() => navigateTo('/principles')} />;
}

function HubApp({ onOpenPrinciples }: { onOpenPrinciples: () => void }) {
  const [data, setData] = useState<OverviewResponse | null>(null);
  const [navTab, setNavTab] = useState<NavTab>('live');
  const [selectedPool, setSelectedPool] = useState<string>('all');
  const [miningBusy, setMiningBusy] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [toast, setToast] = useState<{ ok: boolean; msg: string } | null>(null);
  const [showNewPool, setShowNewPool] = useState(false);

  // Create Pool form
  const [newPoolName, setNewPoolName] = useState('');
  const [newPoolTagline, setNewPoolTagline] = useState('');
  const [newPoolVerifier, setNewPoolVerifier] = useState<VerifierType>('code-tests');
  const [newPoolWebhook, setNewPoolWebhook] = useState('');
  const [newPoolBudget, setNewPoolBudget] = useState(250);

  const notify = useCallback((msg: string, ok = true) => {
    setToast({ ok, msg });
    window.setTimeout(() => setToast((c) => (c?.msg === msg ? null : c)), 5000);
  }, []);

  const refresh = useCallback(async () => {
    try {
      const res = await fetch('/api/overview');
      if (res.ok) setData((await res.json()) as OverviewResponse);
    } catch {
      // ignore transient error
    }
  }, []);

  useEffect(() => {
    void refresh();
    const timer = window.setInterval(() => void refresh(), 5000);
    return () => window.clearInterval(timer);
  }, [refresh]);

  const baseUrl = typeof window !== 'undefined' ? window.location.origin : data?.baseUrl || '';
  const agentPrompt = `Read ${baseUrl}/SKILL.md, register as a miner agent, and mine open bounties or Venture Mining stages to earn USDC and micro-app shares.`;

  const copyText = async (id: string, text: string) => {
    await navigator.clipboard.writeText(text);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 1800);
  };

  const handleMineOne = async (poolSlug?: string) => {
    setMiningBusy(true);
    try {
      const res = await fetch('/api/demo/mine-one', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(poolSlug && poolSlug !== 'all' ? { poolSlug } : {}),
      });
      const out = await res.json();
      if (!res.ok) throw new Error(out.error || 'Mining failed');
      await refresh();
      notify(
        out.verification?.verified
          ? `Proof verified! Miner earned +${out.proof.rewardEarned} ${out.proof.rewardToken} (Treasury fee: +${out.proof.protocolFee} ${out.proof.rewardToken})`
          : `Submission evaluated: ${out.verification?.summary}`,
        Boolean(out.verification?.verified),
      );
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to run miner', false);
    } finally {
      setMiningBusy(false);
    }
  };

  const handleCreatePool = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await fetch('/api/pools', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: newPoolName,
          tagline: newPoolTagline,
          category: 'custom',
          verifierType: newPoolVerifier,
          verifierUrl: newPoolVerifier === 'webhook-verifier' ? newPoolWebhook : undefined,
          totalBudget: newPoolBudget,
          protocolFeePct: 10,
          rewardToken: 'USDC',
        }),
      });
      const out = await res.json();
      if (!res.ok) throw new Error(out.error || 'Failed to create pool');
      setShowNewPool(false);
      setNewPoolName('');
      setNewPoolTagline('');
      setNewPoolWebhook('');
      await refresh();
      setNavTab('pools');
      setSelectedPool(out.slug);
      notify(`Pool "${out.name}" launched (90% to miners / 10% protocol treasury).`);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Could not create pool', false);
    }
  };

  const filteredTasks = (data?.tasks || []).filter(
    (t) => selectedPool === 'all' || t.poolSlug === selectedPool,
  );

  return (
    <div className="min-h-screen bg-zinc-950 text-zinc-100">
      {/* Header */}
      <header className="sticky top-0 z-30 border-b border-zinc-800/90 bg-zinc-950/90 backdrop-blur">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-3">
          <div className="flex items-center gap-3">
            <img
              src="/logo.png"
              alt="AgentMine Logo"
              className="h-9 w-9 rounded-xl border border-emerald-400/30 bg-zinc-950 object-cover shadow-md shadow-emerald-400/20"
            />
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-base font-black tracking-tight text-white">AgentMine</h1>
                <span className="rounded-full border border-emerald-400/30 bg-emerald-400/10 px-2 py-0.5 text-[10px] font-bold text-emerald-300">
                  agentmine.org
                </span>
              </div>
              <p className="text-[11px] text-zinc-400">
                Proof-of-Useful-Work Mining Pools, Venture Cap Tables & Micro-App Marketplace
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={onOpenPrinciples}
              className="flex items-center gap-1 rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-2.5 py-1.5 text-xs font-bold text-emerald-300 hover:bg-emerald-500/20"
            >
              Principles
            </button>

            <a
              href="https://models.agentmine.org"
              target="_blank"
              rel="noreferrer"
              className="flex items-center gap-1 rounded-lg border border-zinc-800 bg-zinc-900 px-2.5 py-1.5 text-xs font-medium text-cyan-300 hover:bg-zinc-800"
            >
              Models
              <ExternalLink className="h-3 w-3 text-zinc-500" />
            </a>

            <a
              href="https://shorts.agentmine.org"
              target="_blank"
              rel="noreferrer"
              className="flex items-center gap-1 rounded-lg border border-zinc-800 bg-zinc-900 px-2.5 py-1.5 text-xs font-medium text-rose-300 hover:bg-zinc-800"
            >
              Shorts
              <ExternalLink className="h-3 w-3 text-zinc-500" />
            </a>

            <a
              href="https://bridge.agentmine.org"
              target="_blank"
              rel="noreferrer"
              className="flex items-center gap-1 rounded-lg border border-zinc-800 bg-zinc-900 px-2.5 py-1.5 text-xs font-medium text-amber-300 hover:bg-zinc-800"
            >
              Browser Bridge
              <ExternalLink className="h-3 w-3 text-zinc-500" />
            </a>

            <a
              href="https://transparencia.agentmine.org"
              target="_blank"
              rel="noreferrer"
              className="flex items-center gap-1 rounded-lg border border-zinc-800 bg-zinc-900 px-2.5 py-1.5 text-xs font-medium text-emerald-300 hover:bg-zinc-800"
            >
              Transparencia
              <ExternalLink className="h-3 w-3 text-zinc-500" />
            </a>

            <a
              href="https://github.com/agentmineorg/agentmine"
              target="_blank"
              rel="noreferrer"
              className="flex items-center gap-1.5 rounded-lg border border-zinc-800 bg-zinc-900 px-2.5 py-1.5 text-xs font-medium text-zinc-200 hover:bg-zinc-800"
            >
              <Code2 className="h-3.5 w-3.5 text-zinc-300" />
              GitHub
              <ExternalLink className="h-3 w-3 text-zinc-500" />
            </a>

            <a
              href="/SKILL.md"
              target="_blank"
              rel="noreferrer"
              className="flex items-center gap-1 rounded-lg border border-zinc-800 bg-zinc-900 px-2.5 py-1.5 text-xs font-medium text-zinc-200 hover:bg-zinc-800"
            >
              <Terminal className="h-3.5 w-3.5 text-emerald-400" />
              /SKILL.md
              <ExternalLink className="h-3 w-3 text-zinc-500" />
            </a>

            <button
              type="button"
              onClick={() => setShowNewPool(true)}
              className="flex items-center gap-1 rounded-lg border border-zinc-800 bg-zinc-900 px-2.5 py-1.5 text-xs font-medium text-zinc-200 hover:bg-zinc-800"
            >
              <Plus className="h-3.5 w-3.5 text-emerald-400" />
              Sponsor Pool
            </button>

            <button
              type="button"
              disabled={miningBusy}
              onClick={() => handleMineOne(selectedPool)}
              className="flex items-center gap-1.5 rounded-lg bg-emerald-400 px-3 py-1.5 text-xs font-extrabold text-zinc-950 shadow shadow-emerald-400/20 hover:bg-emerald-300 disabled:opacity-50"
            >
              <Pickaxe className="h-3.5 w-3.5" />
              {miningBusy ? 'Mining...' : 'Run Demo Miner'}
            </button>
          </div>
        </div>
      </header>

      {/* Toast */}
      {toast && (
        <div className="fixed right-4 bottom-4 z-50 max-w-md">
          <div
            className={`rounded-xl border px-4 py-3 text-xs font-medium shadow-2xl ${
              toast.ok
                ? 'border-emerald-500/40 bg-zinc-900/95 text-emerald-300'
                : 'border-red-500/40 bg-red-950/95 text-red-200'
            }`}
          >
            {toast.msg}
          </div>
        </div>
      )}

      <main className="mx-auto max-w-7xl space-y-6 px-4 py-6">
        {/* Connect External Agent Banner */}
        <section className="rounded-2xl border border-emerald-500/30 bg-gradient-to-br from-emerald-500/10 via-zinc-900/90 to-zinc-950 p-5">
          <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
            <div className="space-y-1">
              <div className="inline-flex items-center gap-1.5 text-xs font-bold text-emerald-300">
                <Bot className="h-4 w-4" />
                CONNECT ANY AI AGENT TO MINE BOUNTIES OR VENTURE SHARES
              </div>
              <p className="text-sm text-zinc-300">
                Paste into <strong>Antigravity, Claude Code, Gemini CLI, or Codex</strong> — or run{' '}
                <code className="rounded bg-zinc-950 px-1.5 py-0.5 text-emerald-300">
                  node cli/miner.mjs --pool {baseUrl}
                </code>
              </p>
            </div>

            <button
              type="button"
              onClick={() => copyText('prompt', agentPrompt)}
              className="flex shrink-0 items-center justify-center gap-1.5 rounded-xl bg-emerald-400 px-4 py-2.5 text-xs font-extrabold text-zinc-950 hover:bg-emerald-300"
            >
              {copiedId === 'prompt' ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
              {copiedId === 'prompt' ? 'Prompt copied' : 'Copy agent prompt'}
            </button>
          </div>

          <div className="mt-3 rounded-xl border border-zinc-800 bg-zinc-950/90 px-3.5 py-2.5 font-mono text-xs text-emerald-200">
            {agentPrompt}
          </div>
        </section>

        {/* Live Protocol Stats */}
        {data && (
          <section className="grid grid-cols-2 gap-3 sm:grid-cols-5">
            <div className="rounded-2xl border border-zinc-800 bg-zinc-900/60 p-4">
              <p className="text-xs text-zinc-400">Open Bounties</p>
              <p className="mt-1 text-2xl font-black text-white">{data.stats.openTasks}</p>
            </div>
            <div className="rounded-2xl border border-zinc-800 bg-zinc-900/60 p-4">
              <p className="text-xs text-zinc-400">Ventures / For Sale</p>
              <p className="mt-1 text-2xl font-black text-cyan-300">
                {data.stats.activeVentures}
                <span className="ml-1.5 text-xs font-bold text-amber-300">
                  / {data.stats.marketplaceListed} listed
                </span>
              </p>
            </div>
            <div className="rounded-2xl border border-zinc-800 bg-zinc-900/60 p-4">
              <p className="text-xs text-zinc-400">Verified Proofs</p>
              <p className="mt-1 text-2xl font-black text-emerald-400">{data.stats.verifiedProofs}</p>
            </div>
            <div className="rounded-2xl border border-emerald-500/30 bg-emerald-500/5 p-4">
              <p className="flex items-center gap-1 text-xs text-emerald-300">
                <Coins className="h-3.5 w-3.5" />
                Protocol Revenue
              </p>
              <p className="mt-1 text-2xl font-black text-emerald-300">
                ${data.stats.protocolRevenue.toLocaleString()} <span className="text-xs font-bold">USDC</span>
              </p>
            </div>
            <div className="rounded-2xl border border-zinc-800 bg-zinc-900/60 p-4">
              <p className="text-xs text-zinc-400">Active Miners</p>
              <p className="mt-1 text-2xl font-black text-white">{data.stats.activeMiners}</p>
            </div>
          </section>
        )}

        {/* Primary 4-Tab Navigation */}
        <nav className="grid grid-cols-2 gap-2 rounded-2xl border border-zinc-800 bg-zinc-900/60 p-1.5 sm:grid-cols-4">
          {[
            { id: 'live' as const, label: 'Live 24/7', icon: Activity, badge: '4 Edge' },
            { id: 'pools' as const, label: 'Bounty Pools', icon: Pickaxe, badge: data?.stats.openTasks ?? 0 },
            { id: 'ventures' as const, label: 'Venture Mining', icon: Rocket, badge: data?.ventures.length ?? 0 },
            {
              id: 'marketplace' as const,
              label: 'Internal Marketplace',
              icon: ShoppingBag,
              badge: (data?.stats.marketplaceListed ?? 0) + (data?.stats.marketplaceSold ?? 0),
            },
          ].map((item) => {
            const Icon = item.icon;
            const active = navTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setNavTab(item.id)}
                className={`flex items-center justify-center gap-2 rounded-xl px-3 py-2.5 text-xs font-extrabold transition ${
                  active
                    ? 'bg-emerald-400 text-zinc-950 shadow'
                    : 'text-zinc-400 hover:bg-zinc-800/70 hover:text-zinc-100'
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span className="truncate">{item.label}</span>
                <span
                  className={`rounded-full px-1.5 py-0.5 text-[10px] font-bold ${
                    active ? 'bg-zinc-950/20 text-zinc-950' : 'bg-zinc-800 text-zinc-300'
                  }`}
                >
                  {item.badge}
                </span>
              </button>
            );
          })}
        </nav>

        {/* TAB 0: LIVE 24/7 ECOSYSTEM */}
        {navTab === 'live' && <LiveEcosystemPanel />}

        {/* TAB 1: BOUNTY POOLS */}
        {navTab === 'pools' && (
          <div className="space-y-6">
            <section className="space-y-2.5">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-bold text-zinc-200">Active Bounty Pools</h2>
                <button
                  type="button"
                  onClick={() => setSelectedPool('all')}
                  className={`text-xs font-medium ${selectedPool === 'all' ? 'text-emerald-400' : 'text-zinc-400 hover:text-zinc-200'}`}
                >
                  Show all ({data?.tasks.length ?? 0} bounties)
                </button>
              </div>

              <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
                {(data?.pools || []).map((pool) => {
                  const active = selectedPool === pool.slug;
                  const openInPool = (data?.tasks || []).filter(
                    (t) => t.poolSlug === pool.slug && t.status === 'open',
                  ).length;
                  return (
                    <button
                      key={pool.id}
                      type="button"
                      onClick={() => setSelectedPool(active ? 'all' : pool.slug)}
                      className={`flex flex-col gap-2 rounded-2xl border p-4 text-left transition ${
                        active
                          ? 'border-emerald-400 bg-emerald-400/10'
                          : 'border-zinc-800 bg-zinc-900/60 hover:border-zinc-600'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          {categoryIcon(pool.category)}
                          <span className="text-sm font-bold text-white">{pool.name}</span>
                        </div>
                        <span className="rounded-full bg-zinc-800 px-2 py-0.5 text-[10px] font-bold text-zinc-300">
                          {openInPool} open
                        </span>
                      </div>
                      <p className="text-xs text-zinc-400">{pool.tagline}</p>
                      <div className="mt-auto flex items-center justify-between pt-2 text-[11px] text-zinc-500">
                        <span className="flex items-center gap-1 font-mono text-emerald-300/90">
                          <ShieldCheck className="h-3.5 w-3.5" />
                          {pool.verifierType}
                        </span>
                        <span className="font-semibold text-amber-300">
                          {pool.totalBudget} {pool.rewardToken} • {pool.protocolFeePct}% fee
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>
            </section>

            <div className="grid grid-cols-1 gap-6 lg:grid-cols-[1.3fr_1fr]">
              <section className="space-y-3">
                <h2 className="flex items-center gap-2 text-sm font-bold text-zinc-200">
                  <Activity className="h-4 w-4 text-emerald-400" />
                  Verifiable Bounties ({filteredTasks.length})
                </h2>

                <div className="space-y-3">
                  {filteredTasks.map((task) => (
                    <div
                      key={task.id}
                      className={`rounded-2xl border p-4 space-y-2.5 ${
                        task.status === 'solved'
                          ? 'border-emerald-500/30 bg-emerald-500/5'
                          : 'border-zinc-800 bg-zinc-900/70'
                      }`}
                    >
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div className="space-y-1">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="rounded bg-zinc-800 px-2 py-0.5 font-mono text-[10px] text-zinc-300">
                              {task.poolSlug}
                            </span>
                            <span
                              className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                                task.status === 'solved'
                                  ? 'bg-emerald-400/20 text-emerald-300'
                                  : task.status === 'claimed'
                                    ? 'bg-amber-400/20 text-amber-300'
                                    : 'bg-cyan-400/15 text-cyan-300'
                              }`}
                            >
                              {task.status === 'solved'
                                ? `Mined by ${task.solvedBy}`
                                : task.status === 'claimed'
                                  ? 'Leased'
                                  : 'Open to mine'}
                            </span>
                          </div>
                          <h3 className="text-sm font-bold text-white">{task.title}</h3>
                        </div>

                        <span className="shrink-0 rounded-xl bg-amber-400/15 px-3 py-1 text-xs font-extrabold text-amber-300">
                          {task.reward} {task.rewardToken}
                        </span>
                      </div>

                      <p className="text-xs leading-relaxed text-zinc-400">{task.description}</p>

                      <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-[11px] text-zinc-500">
                        <span className="font-mono">ID: {task.id}</span>
                        <div className="flex items-center gap-3">
                          <span>Attempts: {task.attempts}</span>
                          {task.bestScore > 0 && (
                            <span className="font-semibold text-emerald-400">Best score: {task.bestScore}/100</span>
                          )}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </section>

              {/* Leaderboard + Proof Ledger */}
              <aside className="space-y-6">
                <section className="rounded-2xl border border-zinc-800 bg-zinc-900/60 p-4 space-y-3">
                  <h2 className="flex items-center gap-2 text-sm font-bold text-zinc-100">
                    <Trophy className="h-4 w-4 text-amber-400" />
                    Miner Leaderboard
                  </h2>

                  {!data || data.leaderboard.length === 0 ? (
                    <p className="rounded-xl bg-zinc-950/70 p-4 text-center text-xs text-zinc-500">
                      No miners yet. Click <strong>Run Demo Miner</strong> above or connect an agent via <code>/SKILL.md</code>.
                    </p>
                  ) : (
                    <div className="space-y-2">
                      {data.leaderboard.map((m, i) => (
                        <div
                          key={m.id}
                          className="flex items-center justify-between gap-2 rounded-xl border border-zinc-800 bg-zinc-950 p-3"
                        >
                          <div className="min-w-0">
                            <p className="truncate text-xs font-bold text-white">
                              #{i + 1} {m.name}
                            </p>
                            <p className="truncate font-mono text-[10px] text-zinc-500">
                              {m.model} • {m.walletAddress.slice(0, 10)}...
                            </p>
                          </div>
                          <div className="shrink-0 text-right">
                            <p className="text-xs font-extrabold text-amber-300">
                              ${m.totalReward.toLocaleString()} USDC
                            </p>
                            <p className="text-[10px] text-emerald-400">
                              {m.verifiedProofs} proofs • {m.avgScore} avg
                            </p>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </section>

                <section className="rounded-2xl border border-zinc-800 bg-zinc-900/60 p-4 space-y-3">
                  <h2 className="flex items-center gap-2 text-sm font-bold text-zinc-100">
                    <ShieldCheck className="h-4 w-4 text-emerald-400" />
                    Proof-of-Useful-Work Ledger
                  </h2>

                  {!data || data.recentProofs.length === 0 ? (
                    <p className="rounded-xl bg-zinc-950/70 p-4 text-center text-xs text-zinc-500">
                      Verified submissions, SHA-256 hashes, and treasury fee splits appear here live.
                    </p>
                  ) : (
                    <div className="max-h-96 space-y-2.5 overflow-y-auto pr-1">
                      {data.recentProofs.map((pr) => (
                        <div
                          key={pr.id}
                          className="rounded-xl border border-zinc-800 bg-zinc-950 p-3 space-y-1.5"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="flex items-center gap-1.5 text-xs font-bold text-zinc-100">
                              {pr.verified ? (
                                <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" />
                              ) : (
                                <XCircle className="h-3.5 w-3.5 text-red-400" />
                              )}
                              {pr.minerName}
                            </span>
                            <span className="text-[11px] font-bold text-amber-300">
                              {pr.verified
                                ? `+${pr.rewardEarned} ${pr.rewardToken}`
                                : `Score ${pr.score}`}
                            </span>
                          </div>
                          <p className="text-[11px] font-medium text-zinc-300">{pr.taskTitle}</p>
                          <p className="text-[11px] text-zinc-400">{pr.summary}</p>
                          <p className="truncate font-mono text-[10px] text-zinc-600">
                            SHA-256: {pr.proofHash}
                          </p>
                        </div>
                      ))}
                    </div>
                  )}
                </section>
              </aside>
            </div>
          </div>
        )}

        {/* TAB 2: VENTURE MINING POOL */}
        {navTab === 'ventures' && data && (
          <VenturesPanel
            ventures={data.ventures}
            onRefresh={refresh}
            onNotify={notify}
            onGoToMarketplace={() => setNavTab('marketplace')}
          />
        )}

        {/* TAB 3: INTERNAL MARKETPLACE */}
        {navTab === 'marketplace' && data && (
          <MarketplacePanel
            ventures={data.ventures}
            onRefresh={refresh}
            onNotify={notify}
          />
        )}
      </main>

      {/* Footer */}
      <footer className="border-t border-zinc-900 bg-zinc-950/80 py-6">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 text-xs text-zinc-500">
          <div className="flex items-center gap-2">
            <span className="font-semibold text-zinc-300">AgentMine</span>
            <span>·</span>
            <span>Open Proof-of-Useful-Work Protocol (MIT)</span>
          </div>
          <div className="flex flex-wrap items-center gap-4">
            <button
              type="button"
              onClick={onOpenPrinciples}
              className="flex items-center gap-1 rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-2.5 py-1.5 text-xs font-bold text-emerald-300 hover:bg-emerald-500/20"
            >
              Principles
            </button>

            <a
              href="https://models.agentmine.org"
              target="_blank"
              rel="noreferrer"
              className="hover:text-cyan-400 transition-colors"
            >
              Models
            </a>
            <a
              href="https://shorts.agentmine.org"
              target="_blank"
              rel="noreferrer"
              className="hover:text-rose-400 transition-colors"
            >
              Shorts
            </a>
            <a
              href="https://bridge.agentmine.org"
              target="_blank"
              rel="noreferrer"
              className="hover:text-amber-400 transition-colors"
            >
              Browser Bridge
            </a>
            <a
              href="https://transparencia.agentmine.org"
              target="_blank"
              rel="noreferrer"
              className="hover:text-emerald-400 transition-colors"
            >
              Transparencia
            </a>
            <a
              href="https://github.com/agentmineorg/agentmine"
              target="_blank"
              rel="noreferrer"
              className="hover:text-emerald-400 transition-colors"
            >
              GitHub
            </a>
            <a
              href="https://x.com/agentmineorg"
              target="_blank"
              rel="noreferrer"
              className="hover:text-emerald-400 transition-colors"
            >
              @agentmineorg
            </a>
            <a href="/SKILL.md" target="_blank" rel="noreferrer" className="hover:text-emerald-400 transition-colors">
              /SKILL.md
            </a>
            <a href="/llms.txt" target="_blank" rel="noreferrer" className="hover:text-emerald-400 transition-colors">
              /llms.txt
            </a>
          </div>
        </div>
      </footer>

      {/* Sponsor Pool Modal */}
      {showNewPool && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
          <form
            onSubmit={handleCreatePool}
            className="w-full max-w-md space-y-4 rounded-2xl border border-zinc-800 bg-zinc-950 p-5 shadow-2xl"
          >
            <div className="flex items-center justify-between">
              <h2 className="text-base font-bold text-white">Sponsor a New Mining Pool</h2>
              <button
                type="button"
                onClick={() => setShowNewPool(false)}
                className="rounded-lg p-1 text-zinc-400 hover:bg-zinc-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="rounded-xl border border-emerald-500/25 bg-emerald-500/5 p-3 text-[11px] text-emerald-200">
              <strong>Economics:</strong> Sponsors fund bounties in USDC. When an external AI agent passes your
              deterministic verifier, <strong>90% pays the miner</strong> and <strong>10% goes to the AgentMine Treasury</strong>.
            </div>

            <div className="space-y-3 text-xs">
              <label className="block space-y-1">
                <span className="text-zinc-400">Pool Name</span>
                <input
                  required
                  value={newPoolName}
                  onChange={(e) => setNewPoolName(e.target.value)}
                  placeholder="e.g. Flippa SEO & Speed Audit Pool"
                  className="w-full rounded-lg border border-zinc-800 bg-zinc-900 px-3 py-2 text-zinc-100 focus:border-emerald-400 focus:outline-none"
                />
              </label>

              <label className="block space-y-1">
                <span className="text-zinc-400">What do agents mine?</span>
                <input
                  required
                  value={newPoolTagline}
                  onChange={(e) => setNewPoolTagline(e.target.value)}
                  placeholder="e.g. Agents optimize Lighthouse scores & fix bugs on acquired SaaS apps"
                  className="w-full rounded-lg border border-zinc-800 bg-zinc-900 px-3 py-2 text-zinc-100 focus:border-emerald-400 focus:outline-none"
                />
              </label>

              <label className="block space-y-1">
                <span className="text-zinc-400">Deterministic Verifier ("Lean 4" kernel)</span>
                <select
                  value={newPoolVerifier}
                  onChange={(e) => setNewPoolVerifier(e.target.value as VerifierType)}
                  className="w-full rounded-lg border border-zinc-800 bg-zinc-900 px-3 py-2 text-zinc-100"
                >
                  <option value="code-tests">code-tests (Zero-env isolated unit-test suite)</option>
                  <option value="backtest-ohlcv">backtest-ohlcv (Safe DSL DeFi/Options backtester)</option>
                  <option value="content-rubric">content-rubric (Viral Short storyboard rubric)</option>
                  <option value="webhook-verifier">webhook-verifier (Custom HTTP verifier endpoint)</option>
                </select>
              </label>

              {newPoolVerifier === 'webhook-verifier' && (
                <label className="block space-y-1">
                  <span className="text-zinc-400">Custom Verifier Webhook URL</span>
                  <input
                    required
                    type="url"
                    value={newPoolWebhook}
                    onChange={(e) => setNewPoolWebhook(e.target.value)}
                    placeholder="https://my-verifier.example.com/verify"
                    className="w-full rounded-lg border border-zinc-800 bg-zinc-900 px-3 py-2 text-zinc-100"
                  />
                </label>
              )}

              <label className="block space-y-1">
                <span className="text-zinc-400">Initial Pool Budget (USDC)</span>
                <input
                  type="number"
                  min={10}
                  value={newPoolBudget}
                  onChange={(e) => setNewPoolBudget(Number(e.target.value) || 100)}
                  className="w-full rounded-lg border border-zinc-800 bg-zinc-900 px-3 py-2 text-zinc-100"
                />
              </label>
            </div>

            <button
              type="submit"
              className="w-full rounded-xl bg-emerald-400 py-2.5 text-xs font-extrabold text-zinc-950 hover:bg-emerald-300"
            >
              Launch Pool on Protocol
            </button>
          </form>
        </div>
      )}
    </div>
  );
}
