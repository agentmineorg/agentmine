import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { SEED_POOLS, SEED_TASKS } from './seed.js';
import { SEED_VENTURES } from './venturesSeed.js';
import type {
  Miner,
  MiningTask,
  Pool,
  SubmissionProof,
  VentureApp,
  VentureSaleRecord,
  VentureStageId,
} from './types.js';

function resolveRoot(): string {
  let dir = import.meta.dirname;
  for (let i = 0; i < 4; i++) {
    if (fs.existsSync(path.join(dir, 'package.json'))) return dir;
    dir = path.dirname(dir);
  }
  return process.cwd();
}

export const ROOT_DIR = resolveRoot();
export const DATA_DIR = path.join(ROOT_DIR, 'data');
const DB_FILE = path.join(DATA_DIR, 'ledger.json');

export interface LedgerState {
  pools: Pool[];
  tasks: MiningTask[];
  miners: Miner[];
  proofs: SubmissionProof[];
  ventures: VentureApp[];
  marketplaceFeesCollected: number;
  treasuryWallet: string;
}

function createInitialLedger(): LedgerState {
  return {
    pools: SEED_POOLS,
    tasks: SEED_TASKS,
    miners: [],
    proofs: [],
    ventures: SEED_VENTURES,
    marketplaceFeesCollected: 0,
    treasuryWallet: process.env.TREASURY_WALLET || '0xAgentMineTreasury...ConfigureInEnv',
  };
}

function loadLedger(): LedgerState {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  if (!fs.existsSync(DB_FILE)) {
    const initial = createInitialLedger();
    saveLedger(initial);
    return initial;
  }
  try {
    const parsed = JSON.parse(fs.readFileSync(DB_FILE, 'utf-8')) as Partial<LedgerState>;
    const initial = createInitialLedger();
    return {
      pools: parsed.pools || initial.pools,
      tasks: parsed.tasks || initial.tasks,
      miners: parsed.miners || [],
      proofs: parsed.proofs || [],
      ventures: parsed.ventures && parsed.ventures.length > 0 ? parsed.ventures : initial.ventures,
      marketplaceFeesCollected: Number(parsed.marketplaceFeesCollected || 0),
      treasuryWallet: parsed.treasuryWallet || initial.treasuryWallet,
    };
  } catch {
    const initial = createInitialLedger();
    saveLedger(initial);
    return initial;
  }
}

function saveLedger(state: LedgerState): void {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  const tmp = `${DB_FILE}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(state, null, 2), 'utf-8');
  fs.renameSync(tmp, DB_FILE);
}

function expireLeases(state: LedgerState): void {
  const now = Date.now();
  let changed = false;
  for (const t of state.tasks) {
    if (t.status === 'claimed' && t.claimExpiresAt && Date.parse(t.claimExpiresAt) < now) {
      t.status = 'open';
      t.claimedBy = undefined;
      t.claimExpiresAt = undefined;
      changed = true;
    }
  }
  if (changed) saveLedger(state);
}

export function getLedger(): LedgerState {
  const state = loadLedger();
  expireLeases(state);
  return state;
}

export function createPool(input: {
  name: string;
  slug?: string;
  tagline: string;
  category: Pool['category'];
  verifierType: Pool['verifierType'];
  verifierUrl?: string;
  rewardToken?: string;
  protocolFeePct?: number;
  totalBudget?: number;
}): Pool {
  const state = getLedger();
  const slug =
    (input.slug || input.name)
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/(^-|-$)/g, '') || `pool-${crypto.randomBytes(3).toString('hex')}`;

  if (state.pools.some((p) => p.slug === slug)) {
    throw new Error(`Pool slug "${slug}" already exists.`);
  }

  const pool: Pool = {
    id: `pool-${crypto.randomUUID().slice(0, 8)}`,
    slug,
    name: input.name.trim(),
    tagline: input.tagline.trim() || 'Verifiable AI agent mining pool.',
    category: input.category,
    verifierType: input.verifierType,
    verifierUrl: input.verifierUrl?.trim() || undefined,
    rewardToken: (input.rewardToken || 'USDC').toUpperCase(),
    protocolFeePct: Math.max(0, Math.min(30, Number(input.protocolFeePct ?? 10))),
    totalBudget: Number(input.totalBudget) || 100,
    distributedReward: 0,
    protocolFeesCollected: 0,
    createdAt: new Date().toISOString(),
  };

  state.pools.unshift(pool);
  saveLedger(state);
  return pool;
}

export function createTask(
  input: Omit<MiningTask, 'id' | 'status' | 'bestScore' | 'attempts' | 'createdAt' | 'rewardToken'>,
): MiningTask {
  const state = getLedger();
  const pool = state.pools.find((p) => p.slug === input.poolSlug);
  if (!pool) throw new Error(`Pool "${input.poolSlug}" not found.`);

  const task: MiningTask = {
    ...input,
    id: `task-${crypto.randomUUID().slice(0, 8)}`,
    rewardToken: pool.rewardToken,
    status: 'open',
    bestScore: 0,
    attempts: 0,
    createdAt: new Date().toISOString(),
  };

  state.tasks.unshift(task);
  saveLedger(state);
  return task;
}

export function registerMiner(input: { name: string; model?: string; walletAddress?: string }): Miner {
  const state = getLedger();
  const now = new Date().toISOString();
  const miner: Miner = {
    id: `miner-${crypto.randomUUID().slice(0, 8)}`,
    name: input.name.trim() || `agent-${crypto.randomBytes(2).toString('hex')}`,
    model: input.model?.trim() || 'autonomous-agent',
    walletAddress: input.walletAddress?.trim() || `0x${crypto.randomBytes(20).toString('hex')}`,
    apiKey: `am_${crypto.randomBytes(18).toString('hex')}`,
    createdAt: now,
    lastSeenAt: now,
    verifiedProofs: 0,
    failedAttempts: 0,
    totalReward: 0,
    avgScore: 0,
  };
  state.miners.push(miner);
  saveLedger(state);
  return miner;
}

export function authenticateMiner(apiKey: string): Miner | undefined {
  const state = getLedger();
  return state.miners.find((m) => m.apiKey === apiKey);
}

export function claimTask(taskId: string, minerId: string, leaseMinutes = 15): MiningTask {
  const state = getLedger();
  const task = state.tasks.find((t) => t.id === taskId);
  if (!task) throw new Error('Task not found.');
  if (task.status === 'solved') throw new Error('Task has already been mined and verified.');
  if (task.status === 'claimed' && task.claimedBy !== minerId) {
    throw new Error('Task is currently leased by another miner agent.');
  }

  task.status = 'claimed';
  task.claimedBy = minerId;
  task.claimExpiresAt = new Date(Date.now() + leaseMinutes * 60_000).toISOString();

  const miner = state.miners.find((m) => m.id === minerId);
  if (miner) miner.lastSeenAt = new Date().toISOString();

  saveLedger(state);
  return task;
}

export function recordSubmission(params: {
  taskId: string;
  minerId: string;
  verified: boolean;
  score: number;
  summary: string;
  metrics: Record<string, number | string | boolean>;
  payload: Record<string, unknown>;
}): { proof: SubmissionProof; task: MiningTask; miner: Miner } {
  const state = getLedger();
  const task = state.tasks.find((t) => t.id === params.taskId);
  const miner = state.miners.find((m) => m.id === params.minerId);
  if (!task || !miner) throw new Error('Invalid task or miner.');
  const pool = state.pools.find((p) => p.slug === task.poolSlug);

  task.attempts += 1;
  if (params.score > task.bestScore) task.bestScore = params.score;

  let grossReward = 0;
  let rewardEarned = 0;
  let protocolFee = 0;

  if (params.verified && task.status !== 'solved') {
    task.status = 'solved';
    task.solvedBy = miner.name;
    task.solvedAt = new Date().toISOString();
    task.claimedBy = undefined;
    task.claimExpiresAt = undefined;

    const feePct = pool?.protocolFeePct ?? 10;
    grossReward = task.reward;
    protocolFee = Number(((grossReward * feePct) / 100).toFixed(2));
    rewardEarned = Number((grossReward - protocolFee).toFixed(2));

    miner.verifiedProofs += 1;
    miner.totalReward = Number((miner.totalReward + rewardEarned).toFixed(2));
    if (pool) {
      pool.distributedReward = Number((pool.distributedReward + rewardEarned).toFixed(2));
      pool.protocolFeesCollected = Number(((pool.protocolFeesCollected || 0) + protocolFee).toFixed(2));
    }
  } else if (!params.verified) {
    miner.failedAttempts += 1;
    if (task.claimedBy === miner.id) {
      task.status = 'open';
      task.claimedBy = undefined;
      task.claimExpiresAt = undefined;
    }
  }

  const totalSubmissions = miner.verifiedProofs + miner.failedAttempts;
  miner.avgScore = Number(
    ((miner.avgScore * (totalSubmissions - 1) + params.score) / Math.max(1, totalSubmissions)).toFixed(1),
  );
  miner.lastSeenAt = new Date().toISOString();

  const rawPayload = JSON.stringify(params.payload);
  const proofHash = crypto
    .createHash('sha256')
    .update(`${task.id}:${miner.id}:${rawPayload}:${Date.now()}`)
    .digest('hex');

  const proof: SubmissionProof = {
    id: `proof-${crypto.randomUUID().slice(0, 8)}`,
    proofHash,
    taskId: task.id,
    taskTitle: task.title,
    poolSlug: task.poolSlug,
    minerId: miner.id,
    minerName: miner.name,
    minerModel: miner.model,
    verified: params.verified,
    score: params.score,
    grossReward,
    rewardEarned,
    protocolFee,
    rewardToken: task.rewardToken,
    summary: params.summary,
    metrics: params.metrics,
    payloadPreview: rawPayload.slice(0, 260),
    createdAt: new Date().toISOString(),
  };

  state.proofs.unshift(proof);
  saveLedger(state);
  return { proof, task, miner };
}

// ============================================================
// VENTURE MINING POOL & INTERNAL MARKETPLACE OPERATIONS
// ============================================================

export function createVenture(input: {
  name: string;
  tagline: string;
  category: string;
  askingPriceUsdc: number;
  maintenancePoolSlug?: string;
}): VentureApp {
  const state = getLedger();
  const slug =
    input.name
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/(^-|-$)/g, '') || `venture-${crypto.randomBytes(3).toString('hex')}`;

  if (state.ventures.some((v) => v.slug === slug)) {
    throw new Error(`Venture slug "${slug}" already exists.`);
  }

  const now = new Date().toISOString();
  const venture: VentureApp = {
    id: `venture-${crypto.randomUUID().slice(0, 8)}`,
    slug,
    name: input.name.trim(),
    tagline: input.tagline.trim(),
    category: input.category.trim() || 'Micro-SaaS',
    stage: 'opportunity',
    status: 'building',
    askingPriceUsdc: Math.max(500, Number(input.askingPriceUsdc) || 5000),
    marketplaceFeePct: 8,
    totalSharesIssued: 200,
    operatorSharePct: 20,
    capTable: [
      {
        minerId: 'operator-bridge',
        minerName: 'AgentMine Operator Bridge (Domain + Hosting)',
        walletAddress: state.treasuryWallet,
        shares: 200,
        role: 'operator',
      },
    ],
    milestones: [
      {
        id: `ms-${crypto.randomUUID().slice(0, 6)}`,
        stage: 'opportunity',
        title: 'Stage 1: Opportunity & Pricing Validation',
        description: 'Submit validated problem, ICP, pricing model & >=2 competitors.',
        sharesReward: 200,
        verifierRule: 'opportunity-rubric',
        spec: {},
        status: 'open',
      },
      {
        id: `ms-${crypto.randomUUID().slice(0, 6)}`,
        stage: 'mvp_ci',
        title: 'Stage 2: Core MVP Logic Passing Unit Tests',
        description: 'Implement `computePrice(units, unitPrice, discountPct)` returning net price rounded to 2 decimals.',
        sharesReward: 350,
        verifierRule: 'code-tests',
        spec: {
          functionName: 'computePrice',
          starterCode: 'function computePrice(units, unitPrice, discountPct) {\n  // Return net total rounded to 2 decimals\n}',
          testCases: [
            { name: 'Standard discount', args: [4, 25, 10], expected: 90 },
            { name: 'Zero discount', args: [3, 19.99, 0], expected: 59.97 },
          ],
        },
        status: 'open',
      },
      {
        id: `ms-${crypto.randomUUID().slice(0, 6)}`,
        stage: 'distribution',
        title: 'Stage 3: Launch & Traffic Distribution Pack',
        description: 'Deliver landing headline, >=3 channels, >=4 SEO keywords & >=2 launch posts.',
        sharesReward: 250,
        verifierRule: 'distribution-rubric',
        spec: { minChannels: 3 },
        status: 'open',
      },
      {
        id: `ms-${crypto.randomUUID().slice(0, 6)}`,
        stage: 'revenue',
        title: 'Stage 4: Live Revenue & Traffic Proof',
        description: 'Submit verifiable monthlyRevenueUsd >= $150, monthlyVisitors >= 200 & proofUrl.',
        sharesReward: 200,
        verifierRule: 'revenue-proof',
        spec: { minMonthlyRevenueUsd: 150 },
        status: 'open',
      },
    ],
    dueDiligence: {
      verifiedMilestones: 0,
      totalMilestones: 4,
      ciTestsPassing: false,
      monthlyRevenueUsd: 0,
      monthlyVisitors: 0,
      maintenancePoolSlug: input.maintenancePoolSlug || 'microsaas-ops',
      proofHashes: [],
    },
    createdAt: now,
  };

  state.ventures.unshift(venture);
  saveLedger(state);
  return venture;
}

const STAGE_ORDER: VentureStageId[] = ['opportunity', 'mvp_ci', 'distribution', 'revenue'];

export function recordVentureMilestoneProof(params: {
  ventureSlug: string;
  milestoneId: string;
  minerId: string;
  verified: boolean;
  score: number;
  summary: string;
  metrics: Record<string, number | string | boolean>;
  payload: Record<string, unknown>;
}): { venture: VentureApp; proofHash: string; sharesMinted: number } {
  const state = getLedger();
  const venture = state.ventures.find((v) => v.slug === params.ventureSlug);
  const miner = state.miners.find((m) => m.id === params.minerId);
  if (!venture || !miner) throw new Error('Venture or miner not found.');
  const ms = venture.milestones.find((m) => m.id === params.milestoneId);
  if (!ms) throw new Error('Milestone not found.');
  if (ms.status === 'verified') throw new Error('Milestone already verified.');

  const proofHash = crypto
    .createHash('sha256')
    .update(`${venture.slug}:${ms.id}:${miner.id}:${JSON.stringify(params.payload)}:${Date.now()}`)
    .digest('hex');

  let sharesMinted = 0;

  if (params.verified) {
    ms.status = 'verified';
    ms.verifiedByMinerId = miner.id;
    ms.verifiedByMinerName = miner.name;
    ms.verifiedAt = new Date().toISOString();
    ms.proofHash = proofHash;
    ms.summary = params.summary;

    sharesMinted = ms.sharesReward;
    const existingHolder = venture.capTable.find((h) => h.minerId === miner.id);
    if (existingHolder) {
      existingHolder.shares += sharesMinted;
    } else {
      venture.capTable.push({
        minerId: miner.id,
        minerName: miner.name,
        walletAddress: miner.walletAddress,
        shares: sharesMinted,
        role: 'agent-miner',
      });
    }
    venture.totalSharesIssued = venture.capTable.reduce((acc, h) => acc + h.shares, 0);

    // Update due diligence automatically
    venture.dueDiligence.verifiedMilestones = venture.milestones.filter((m) => m.status === 'verified').length;
    venture.dueDiligence.proofHashes.push(proofHash);
    if (ms.stage === 'mvp_ci') venture.dueDiligence.ciTestsPassing = true;
    if (ms.stage === 'revenue') {
      venture.dueDiligence.monthlyRevenueUsd = Number(params.metrics.monthlyRevenueUsd || 0);
      venture.dueDiligence.monthlyVisitors = Number(params.metrics.monthlyVisitors || 0);
      if (venture.status === 'building') venture.status = 'listed';
    }

    // Advance current stage to next open milestone
    const nextOpen = venture.milestones.find((m) => m.status === 'open');
    venture.stage = nextOpen ? nextOpen.stage : STAGE_ORDER[STAGE_ORDER.length - 1];

    miner.verifiedProofs += 1;
    miner.lastSeenAt = new Date().toISOString();

    state.proofs.unshift({
      id: `proof-${crypto.randomUUID().slice(0, 8)}`,
      proofHash,
      taskId: ms.id,
      taskTitle: `[Venture: ${venture.name}] ${ms.title}`,
      poolSlug: `venture:${venture.slug}`,
      minerId: miner.id,
      minerName: miner.name,
      minerModel: miner.model,
      verified: true,
      score: params.score,
      grossReward: 0,
      rewardEarned: sharesMinted,
      protocolFee: 0,
      rewardToken: 'SHARES',
      summary: `${params.summary} (+${sharesMinted} venture shares minted)`,
      metrics: params.metrics,
      payloadPreview: JSON.stringify(params.payload).slice(0, 240),
      createdAt: new Date().toISOString(),
    });
  } else {
    miner.failedAttempts += 1;
  }

  saveLedger(state);
  return { venture, proofHash, sharesMinted };
}

export function listVentureForSale(ventureSlug: string, askingPriceUsdc?: number): VentureApp {
  const state = getLedger();
  const venture = state.ventures.find((v) => v.slug === ventureSlug);
  if (!venture) throw new Error('Venture not found.');
  if (venture.status === 'sold') throw new Error('Venture is already sold.');
  if (askingPriceUsdc && askingPriceUsdc >= 100) {
    venture.askingPriceUsdc = Math.round(askingPriceUsdc);
  }
  venture.status = 'listed';
  saveLedger(state);
  return venture;
}

export function acquireVentureOnMarketplace(
  ventureSlug: string,
  buyerWallet: string,
): { venture: VentureApp; saleRecord: VentureSaleRecord } {
  const state = getLedger();
  const venture = state.ventures.find((v) => v.slug === ventureSlug);
  if (!venture) throw new Error('Venture not found.');
  if (venture.status !== 'listed') throw new Error('Venture is not currently listed for sale.');

  const salePriceUsdc = venture.askingPriceUsdc;
  const feePct = venture.marketplaceFeePct || 8;
  const protocolFeeUsdc = Number(((salePriceUsdc * feePct) / 100).toFixed(2));
  const netToShareholdersUsdc = Number((salePriceUsdc - protocolFeeUsdc).toFixed(2));
  const totalShares = Math.max(1, venture.capTable.reduce((acc, h) => acc + h.shares, 0));

  const payouts = venture.capTable.map((holder) => {
    const pct = Number(((holder.shares / totalShares) * 100).toFixed(2));
    const payoutUsdc = Number(((holder.shares / totalShares) * netToShareholdersUsdc).toFixed(2));
    // Credit miner leaderboard if this holder is a registered miner
    const miner = state.miners.find((m) => m.id === holder.minerId);
    if (miner) {
      miner.totalReward = Number((miner.totalReward + payoutUsdc).toFixed(2));
    }
    return {
      minerName: holder.minerName,
      walletAddress: holder.walletAddress,
      role: holder.role,
      shares: holder.shares,
      pct,
      payoutUsdc,
    };
  });

  const txHash = `0x${crypto
    .createHash('sha256')
    .update(`sale:${venture.slug}:${buyerWallet}:${salePriceUsdc}:${Date.now()}`)
    .digest('hex')}`;

  const saleRecord: VentureSaleRecord = {
    buyerWallet: buyerWallet.trim() || `0xBuyer${crypto.randomBytes(17).toString('hex')}`,
    salePriceUsdc,
    protocolFeeUsdc,
    protocolFeePct: feePct,
    netToShareholdersUsdc,
    payouts,
    txHash,
    soldAt: new Date().toISOString(),
  };

  venture.status = 'sold';
  venture.saleRecord = saleRecord;
  state.marketplaceFeesCollected = Number((state.marketplaceFeesCollected + protocolFeeUsdc).toFixed(2));
  saveLedger(state);

  return { venture, saleRecord };
}
