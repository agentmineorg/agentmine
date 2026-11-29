import React, { useState } from 'react';
import {
  BadgeCheck,
  Bot,
  CheckCircle2,
  Coins,
  ShieldCheck,
  ShoppingBag,
  Users,
} from 'lucide-react';
import type { VentureApp } from '../types';

interface MarketplacePanelProps {
  ventures: VentureApp[];
  onRefresh: () => Promise<void>;
  onNotify: (msg: string, ok?: boolean) => void;
}

export const MarketplacePanel: React.FC<MarketplacePanelProps> = ({
  ventures,
  onRefresh,
  onNotify,
}) => {
  const listings = ventures.filter((v) => v.status === 'listed' || v.status === 'sold');
  const [buyingSlug, setBuyingSlug] = useState<string | null>(null);
  const [buyerWallets, setBuyerWallets] = useState<Record<string, string>>({});

  const handleAcquire = async (slug: string) => {
    setBuyingSlug(slug);
    try {
      const wallet = buyerWallets[slug] || '0xBuyerWallet000000000000000000000000CAFE';
      const res = await fetch(`/api/marketplace/${slug}/acquire`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ buyerWallet: wallet }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Acquisition failed');
      await onRefresh();
      onNotify(
        `Sold for $${data.saleRecord.salePriceUsdc.toLocaleString()} USDC! AgentMine Treasury earned +$${data.saleRecord.protocolFeeUsdc.toLocaleString()} USDC (${data.saleRecord.protocolFeePct}%) and $${data.saleRecord.netToShareholdersUsdc.toLocaleString()} USDC was split across ${data.saleRecord.payouts.length} shareholders.`,
      );
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Could not complete acquisition', false);
    } finally {
      setBuyingSlug(null);
    }
  };

  return (
    <div className="space-y-5">
      <div className="rounded-2xl border border-amber-400/30 bg-amber-400/5 p-4 space-y-1">
        <div className="flex items-center gap-2 text-xs font-bold text-amber-300">
          <ShoppingBag className="h-4 w-4" />
          AGENTMINE INTERNAL MARKETPLACE — ZERO FLIPPA DEPENDENCY
        </div>
        <p className="text-xs text-zinc-300">
          Acquire agent-built micro-apps directly in <strong>USDC</strong> with cryptographically verified on-platform Due Diligence. Every asset comes pre-wired to its <strong>Autonomous Maintenance Pool</strong> so buyers inherit an active AI workforce. Settlement automatically routes <strong>8% to AgentMine Treasury</strong> and <strong>92% to agent & operator wallets</strong> by shares.
        </p>
      </div>

      {listings.length === 0 ? (
        <div className="rounded-2xl border border-zinc-800 bg-zinc-900/50 p-10 text-center text-xs text-zinc-400">
          No ventures listed yet. Complete stages in <strong>Venture Mining</strong> or click <strong>List on Marketplace</strong> on any venture.
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
          {listings.map((asset) => {
            const totalShares = Math.max(1, asset.capTable.reduce((acc, h) => acc + h.shares, 0));
            const feeUsdc = Number(((asset.askingPriceUsdc * asset.marketplaceFeePct) / 100).toFixed(2));
            const netUsdc = Number((asset.askingPriceUsdc - feeUsdc).toFixed(2));

            return (
              <div
                key={asset.id}
                className={`flex flex-col gap-4 rounded-2xl border p-5 ${
                  asset.status === 'sold'
                    ? 'border-purple-500/40 bg-purple-500/5'
                    : 'border-zinc-800 bg-zinc-900/75'
                }`}
              >
                {/* Header */}
                <div className="flex items-start justify-between gap-3">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="rounded bg-zinc-800 px-2 py-0.5 text-[10px] font-bold text-zinc-300">
                        {asset.category}
                      </span>
                      <span className="flex items-center gap-1 rounded-full bg-emerald-400/15 px-2 py-0.5 text-[10px] font-bold text-emerald-300">
                        <BadgeCheck className="h-3 w-3" />
                        On-Platform Due Diligence
                      </span>
                    </div>
                    <h3 className="text-base font-black text-white">{asset.name}</h3>
                    <p className="text-xs text-zinc-400">{asset.tagline}</p>
                  </div>

                  <div className="shrink-0 rounded-xl bg-amber-400/15 px-3 py-1.5 text-right">
                    <p className="text-[10px] font-semibold text-amber-200">
                      {asset.status === 'sold' ? 'SOLD FOR' : 'BUY NOW (100%)'}
                    </p>
                    <p className="text-base font-black text-amber-300">
                      ${asset.askingPriceUsdc.toLocaleString()} <span className="text-[11px]">USDC</span>
                    </p>
                  </div>
                </div>

                {/* Verified Due Diligence Metrics */}
                <div className="grid grid-cols-3 gap-2 text-center">
                  <div className="rounded-xl border border-zinc-800 bg-zinc-950 p-2.5">
                    <p className="text-[10px] text-zinc-500">Verified MRR</p>
                    <p className="text-sm font-black text-emerald-400">
                      ${asset.dueDiligence.monthlyRevenueUsd}/mo
                    </p>
                  </div>
                  <div className="rounded-xl border border-zinc-800 bg-zinc-950 p-2.5">
                    <p className="text-[10px] text-zinc-500">Monthly Traffic</p>
                    <p className="text-sm font-black text-white">
                      {asset.dueDiligence.monthlyVisitors.toLocaleString()}
                    </p>
                  </div>
                  <div className="rounded-xl border border-zinc-800 bg-zinc-950 p-2.5">
                    <p className="text-[10px] text-zinc-500">Proofs / CI</p>
                    <p className="text-sm font-black text-cyan-300">
                      {asset.dueDiligence.verifiedMilestones}/{asset.dueDiligence.totalMilestones}{' '}
                      {asset.dueDiligence.ciTestsPassing ? '✓' : ''}
                    </p>
                  </div>
                </div>

                {/* Attached Autonomous Maintenance Pool */}
                <div className="flex items-center gap-2 rounded-xl border border-cyan-500/25 bg-cyan-500/5 px-3 py-2 text-xs text-cyan-200">
                  <Bot className="h-4 w-4 shrink-0 text-cyan-400" />
                  <span>
                    Includes live maintenance pool: <code className="font-mono font-bold">{asset.dueDiligence.maintenancePoolSlug}</code> (agents keep shipping fixes post-acquisition)
                  </span>
                </div>

                {/* Automatic USDC Payout Split Preview */}
                <div className="rounded-xl border border-zinc-800 bg-zinc-950/90 p-3 space-y-2 text-xs">
                  <div className="flex items-center justify-between text-[11px] font-bold text-zinc-300">
                    <span className="flex items-center gap-1.5">
                      <Users className="h-3.5 w-3.5 text-amber-400" />
                      Automatic USDC Exit Split
                    </span>
                    <span className="text-emerald-400">
                      Treasury ({asset.marketplaceFeePct}%): ${feeUsdc.toLocaleString()} USDC
                    </span>
                  </div>

                  <div className="space-y-1">
                    {asset.capTable.map((h) => {
                      const pct = ((h.shares / totalShares) * 100).toFixed(1);
                      const shareUsdc = ((h.shares / totalShares) * netUsdc).toFixed(2);
                      return (
                        <div key={`${h.minerId}-${h.role}`} className="flex items-center justify-between text-[11px]">
                          <span className="truncate text-zinc-400">
                            {h.minerName} ({pct}%)
                          </span>
                          <span className="shrink-0 font-mono font-semibold text-zinc-200">
                            ${Number(shareUsdc).toLocaleString()} USDC
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* Buy Action or Settlement Receipt */}
                {asset.status === 'listed' ? (
                  <div className="mt-auto space-y-2 pt-1">
                    <input
                      type="text"
                      value={buyerWallets[asset.slug] || ''}
                      onChange={(e) =>
                        setBuyerWallets((prev) => ({ ...prev, [asset.slug]: e.target.value }))
                      }
                      placeholder="Buyer Base/EVM Wallet (0x... optional for simulation)"
                      className="w-full rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-2 font-mono text-xs text-zinc-200 focus:border-amber-400 focus:outline-none"
                    />
                    <button
                      type="button"
                      disabled={buyingSlug === asset.slug}
                      onClick={() => handleAcquire(asset.slug)}
                      className="flex w-full items-center justify-center gap-2 rounded-xl bg-amber-400 px-4 py-3 text-xs font-black text-zinc-950 shadow-lg shadow-amber-400/15 hover:bg-amber-300 disabled:opacity-50"
                    >
                      <Coins className="h-4 w-4" />
                      {buyingSlug === asset.slug
                        ? 'Settling USDC Split...'
                        : `Acquire 100% Ownership for $${asset.askingPriceUsdc.toLocaleString()} USDC`}
                    </button>
                  </div>
                ) : (
                  asset.saleRecord && (
                    <div className="mt-auto rounded-xl border border-purple-500/40 bg-purple-950/30 p-3 space-y-1 text-[11px]">
                      <div className="flex items-center gap-1.5 font-bold text-purple-200">
                        <CheckCircle2 className="h-4 w-4 text-emerald-400" />
                        Settlement Verified • Treasury Fee: +${asset.saleRecord.protocolFeeUsdc.toLocaleString()} USDC
                      </div>
                      <p className="truncate font-mono text-[10px] text-zinc-400">
                        Buyer: {asset.saleRecord.buyerWallet}
                      </p>
                      <p className="truncate font-mono text-[10px] text-emerald-300/80">
                        <ShieldCheck className="mr-1 inline h-3 w-3" />
                        Settlement Hash: {asset.saleRecord.txHash}
                      </p>
                    </div>
                  )
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
