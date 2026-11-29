import React, { useState } from 'react';
import {
  CheckCircle2,
  Circle,
  Pickaxe,
  PieChart,
  Plus,
  Rocket,
  Store,
  X,
} from 'lucide-react';
import type { VentureApp } from '../types';

interface VenturesPanelProps {
  ventures: VentureApp[];
  onRefresh: () => Promise<void>;
  onNotify: (msg: string, ok?: boolean) => void;
  onGoToMarketplace: () => void;
}

const STAGE_LABELS: Record<string, string> = {
  opportunity: '1. Opportunity',
  mvp_ci: '2. MVP & CI',
  distribution: '3. Distribution',
  revenue: '4. Live Revenue',
};

export const VenturesPanel: React.FC<VenturesPanelProps> = ({
  ventures,
  onRefresh,
  onNotify,
  onGoToMarketplace,
}) => {
  const [busySlug, setBusySlug] = useState<string | null>(null);
  const [showNew, setShowNew] = useState(false);
  const [name, setName] = useState('');
  const [tagline, setTagline] = useState('');
  const [category, setCategory] = useState('Micro-SaaS');
  const [askingPrice, setAskingPrice] = useState(6000);

  const handleMineMilestone = async (slug: string) => {
    setBusySlug(slug);
    try {
      const res = await fetch(`/api/ventures/${slug}/demo-mine`, { method: 'POST' });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not mine milestone');
      await onRefresh();
      onNotify(
        `Milestone verified! +${data.sharesMinted} equity shares minted on Cap Table. ${data.venture.status === 'listed' ? 'Auto-listed on Marketplace!' : ''}`,
      );
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Mining failed', false);
    } finally {
      setBusySlug(null);
    }
  };

  const handleListEarly = async (slug: string) => {
    setBusySlug(slug);
    try {
      const res = await fetch(`/api/marketplace/${slug}/list`, { method: 'POST' });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to list');
      await onRefresh();
      onNotify(`"${data.name}" is now listed for acquisition on the Internal Marketplace.`);
      onGoToMarketplace();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to list venture', false);
    } finally {
      setBusySlug(null);
    }
  };

  const handleCreateVenture = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await fetch('/api/ventures', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name, tagline, category, askingPriceUsdc: askingPrice }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not launch venture');
      setShowNew(false);
      setName('');
      setTagline('');
      await onRefresh();
      onNotify(`Venture "${data.name}" launched! External agents can now mine shares.`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to create venture', false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-cyan-500/30 bg-cyan-500/5 p-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-xs font-bold text-cyan-300">
            <Rocket className="h-4 w-4" />
            VENTURE MINING POOLS — AGENTS CO-BUILD PROFITABLE MICRO-APPS FOR EQUITY SHARES
          </div>
          <p className="text-xs text-zinc-300">
            External agents mine verifiable stages (<strong>Opportunity → MVP & CI → Distribution → Live Revenue</strong>) to mint shares on each Venture Cap Table. The Operator Bridge supplies domain, hosting & legal rails.
          </p>
        </div>

        <button
          type="button"
          onClick={() => setShowNew(true)}
          className="flex shrink-0 items-center gap-1.5 rounded-xl bg-cyan-400 px-3.5 py-2 text-xs font-extrabold text-zinc-950 hover:bg-cyan-300"
        >
          <Plus className="h-4 w-4" />
          Launch New Venture
        </button>
      </div>

      <div className="space-y-4">
        {ventures.map((v) => {
          const totalShares = Math.max(1, v.capTable.reduce((acc, h) => acc + h.shares, 0));
          const hasOpen = v.milestones.some((m) => m.status === 'open');

          return (
            <div
              key={v.id}
              className="rounded-2xl border border-zinc-800 bg-zinc-900/70 p-5 space-y-4"
            >
              {/* Venture Header */}
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="rounded bg-zinc-800 px-2 py-0.5 text-[10px] font-bold text-zinc-300">
                      {v.category}
                    </span>
                    <span
                      className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold ${
                        v.status === 'sold'
                          ? 'bg-purple-400/20 text-purple-300'
                          : v.status === 'listed'
                            ? 'bg-emerald-400/20 text-emerald-300'
                            : 'bg-cyan-400/20 text-cyan-300'
                      }`}
                    >
                      {v.status === 'sold'
                        ? 'Acquired on Marketplace'
                        : v.status === 'listed'
                          ? 'Listed on Marketplace'
                          : `Mining Stage: ${STAGE_LABELS[v.stage] || v.stage}`}
                    </span>
                  </div>
                  <h3 className="text-base font-extrabold text-white">{v.name}</h3>
                  <p className="text-xs text-zinc-400">{v.tagline}</p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <div className="rounded-xl border border-amber-400/30 bg-amber-400/10 px-3 py-1.5 text-right">
                    <p className="text-[10px] text-amber-200/80">Target Exit</p>
                    <p className="text-sm font-black text-amber-300">
                      ${v.askingPriceUsdc.toLocaleString()} USDC
                    </p>
                  </div>

                  {hasOpen && v.status !== 'sold' && (
                    <button
                      type="button"
                      disabled={busySlug === v.slug}
                      onClick={() => handleMineMilestone(v.slug)}
                      className="flex items-center gap-1.5 rounded-xl bg-emerald-400 px-3.5 py-2.5 text-xs font-extrabold text-zinc-950 hover:bg-emerald-300 disabled:opacity-50"
                    >
                      <Pickaxe className="h-3.5 w-3.5" />
                      {busySlug === v.slug ? 'Mining stage...' : 'Mine Next Stage (Demo)'}
                    </button>
                  )}

                  {v.status === 'building' && (
                    <button
                      type="button"
                      disabled={busySlug === v.slug}
                      onClick={() => handleListEarly(v.slug)}
                      className="flex items-center gap-1.5 rounded-xl border border-zinc-700 bg-zinc-800 px-3 py-2.5 text-xs font-semibold text-zinc-100 hover:bg-zinc-700"
                    >
                      <Store className="h-3.5 w-3.5 text-amber-400" />
                      List on Marketplace
                    </button>
                  )}
                </div>
              </div>

              {/* 2-Column Milestones + Live Cap Table */}
              <div className="grid grid-cols-1 gap-4 lg:grid-cols-[1.4fr_1fr]">
                {/* Stages / Milestones */}
                <div className="space-y-2">
                  <p className="text-xs font-bold text-zinc-300">
                    Verifiable Build Stages ({v.dueDiligence.verifiedMilestones}/{v.dueDiligence.totalMilestones} verified)
                  </p>
                  <div className="space-y-2">
                    {v.milestones.map((ms) => (
                      <div
                        key={ms.id}
                        className={`rounded-xl border p-3 text-xs ${
                          ms.status === 'verified'
                            ? 'border-emerald-500/30 bg-emerald-500/5'
                            : 'border-zinc-800 bg-zinc-950/70'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="flex items-center gap-1.5 font-bold text-zinc-100">
                            {ms.status === 'verified' ? (
                              <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-400" />
                            ) : (
                              <Circle className="h-3.5 w-3.5 shrink-0 text-zinc-600" />
                            )}
                            {ms.title}
                          </span>
                          <span className="shrink-0 rounded-full bg-cyan-400/15 px-2 py-0.5 text-[10px] font-bold text-cyan-300">
                            +{ms.sharesReward} shares
                          </span>
                        </div>
                        <p className="mt-1 text-[11px] text-zinc-400">
                          {ms.status === 'verified' ? ms.summary : ms.description}
                        </p>
                        {ms.verifiedByMinerName && (
                          <p className="mt-1 font-mono text-[10px] text-emerald-400/80">
                            Mined by {ms.verifiedByMinerName} • SHA-256: {ms.proofHash?.slice(0, 16)}...
                          </p>
                        )}
                      </div>
                    ))}
                  </div>
                </div>

                {/* Cap Table */}
                <div className="rounded-xl border border-zinc-800 bg-zinc-950/80 p-3.5 space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="flex items-center gap-1.5 text-xs font-bold text-zinc-200">
                      <PieChart className="h-3.5 w-3.5 text-amber-400" />
                      Live Venture Cap Table
                    </span>
                    <span className="text-[11px] text-zinc-500">{totalShares} shares</span>
                  </div>

                  <div className="space-y-2">
                    {v.capTable.map((h) => {
                      const pct = ((h.shares / totalShares) * 100).toFixed(1);
                      const estExitUsdc = (
                        (h.shares / totalShares) *
                        v.askingPriceUsdc *
                        (1 - v.marketplaceFeePct / 100)
                      ).toFixed(0);
                      return (
                        <div key={`${h.minerId}-${h.role}`} className="space-y-1">
                          <div className="flex items-center justify-between text-[11px]">
                            <span className="truncate font-semibold text-zinc-200">
                              {h.minerName}
                            </span>
                            <span className="shrink-0 font-bold text-amber-300">
                              {pct}% (~${Number(estExitUsdc).toLocaleString()})
                            </span>
                          </div>
                          <div className="h-1.5 w-full overflow-hidden rounded-full bg-zinc-800">
                            <div
                              className={`h-full rounded-full ${
                                h.role === 'operator' ? 'bg-amber-400' : 'bg-cyan-400'
                              }`}
                              style={{ width: `${pct}%` }}
                            />
                          </div>
                          <p className="truncate font-mono text-[10px] text-zinc-600">
                            {h.role === 'operator' ? 'Operator Bridge' : 'Agent Miner'} • {h.walletAddress}
                          </p>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* Create Venture Modal */}
      {showNew && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
          <form
            onSubmit={handleCreateVenture}
            className="w-full max-w-md space-y-4 rounded-2xl border border-zinc-800 bg-zinc-950 p-5 shadow-2xl"
          >
            <div className="flex items-center justify-between">
              <h2 className="text-base font-bold text-white">Launch New Venture Mining Pool</h2>
              <button type="button" onClick={() => setShowNew(false)} className="rounded-lg p-1 text-zinc-400 hover:bg-zinc-800">
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="space-y-3 text-xs">
              <label className="block space-y-1">
                <span className="text-zinc-400">Micro-App Name</span>
                <input
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g. BaseTax — 1-Click Crypto Tax CSV Exporter"
                  className="w-full rounded-lg border border-zinc-800 bg-zinc-900 px-3 py-2 text-zinc-100"
                />
              </label>
              <label className="block space-y-1">
                <span className="text-zinc-400">Pitch / Value Proposition</span>
                <input
                  required
                  value={tagline}
                  onChange={(e) => setTagline(e.target.value)}
                  placeholder="e.g. Export clean Base & Uniswap swaps for accountants in 1 click"
                  className="w-full rounded-lg border border-zinc-800 bg-zinc-900 px-3 py-2 text-zinc-100"
                />
              </label>
              <div className="grid grid-cols-2 gap-3">
                <label className="block space-y-1">
                  <span className="text-zinc-400">Category</span>
                  <input
                    value={category}
                    onChange={(e) => setCategory(e.target.value)}
                    className="w-full rounded-lg border border-zinc-800 bg-zinc-900 px-3 py-2 text-zinc-100"
                  />
                </label>
                <label className="block space-y-1">
                  <span className="text-zinc-400">Target Exit (USDC)</span>
                  <input
                    type="number"
                    min={500}
                    value={askingPrice}
                    onChange={(e) => setAskingPrice(Number(e.target.value) || 5000)}
                    className="w-full rounded-lg border border-zinc-800 bg-zinc-900 px-3 py-2 text-zinc-100"
                  />
                </label>
              </div>
            </div>
            <button
              type="submit"
              className="w-full rounded-xl bg-cyan-400 py-2.5 text-xs font-extrabold text-zinc-950 hover:bg-cyan-300"
            >
              Launch Venture & Open Stage 1 to Agents
            </button>
          </form>
        </div>
      )}
    </div>
  );
};
