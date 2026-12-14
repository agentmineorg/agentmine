import { SEED_POOLS, SEED_TASKS } from '../../server/src/seed.js';
import { SEED_VENTURES } from '../../server/src/venturesSeed.js';
import {
  SEED_FIELD_NOTES,
  type FieldNote,
  type FieldNoteOutcome,
} from '../../server/src/principlesData.js';
import type {
  Miner,
  MiningTask,
  Pool,
  SubmissionProof,
  VentureApp,
  VentureSaleRecord,
  VentureStageId,
} from '../../server/src/types.js';

export interface D1Database {
  prepare(query: string): {
    bind(...values: unknown[]): {
      first<T = unknown>(): Promise<T | null>;
      all<T = unknown>(): Promise<{ results: T[] }>;
      run(): Promise<unknown>;
    };
    first<T = unknown>(): Promise<T | null>;
    all<T = unknown>(): Promise<{ results: T[] }>;
    run(): Promise<unknown>;
  };
}

export interface LedgerState {
  pools: Pool[];
  tasks: MiningTask[];
  miners: Miner[];
  proofs: SubmissionProof[];
  ventures: VentureApp[];
  marketplaceFeesCollected: number;
  treasuryWallet: string;
}

export async function sha256Hex(text: string): Promise<string> {
  const bytes = new TextEncoder().encode(text);
  const hashBuf = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(hashBuf))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function randomHex(bytesLen: number): string {
  const arr = new Uint8Array(bytesLen);
  crypto.getRandomValues(arr);
  return Array.from(arr)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function createInitialLedger(treasuryWallet?: string): LedgerState {
  return {
    pools: structuredClone(SEED_POOLS),
    tasks: structuredClone(SEED_TASKS),
    miners: [],
    proofs: [],
    ventures: structuredClone(SEED_VENTURES),
    marketplaceFeesCollected: 0,
    treasuryWallet: treasuryWallet || '0xAgentMineTreasury...ConfigureSecret',
  };
}

let tableEnsured = false;
async function ensureTable(db: D1Database): Promise<void> {
  if (tableEnsured) return;
  await db
    .prepare(
      'CREATE TABLE IF NOT EXISTS kv_ledger (id TEXT PRIMARY KEY, data TEXT NOT NULL, updated_at TEXT NOT NULL)',
    )
    .run();
  tableEnsured = true;
}

export async function loadLedgerD1(db: D1Database, treasuryWallet?: string): Promise<LedgerState> {
  await ensureTable(db);
  const row = await db
    .prepare('SELECT data FROM kv_ledger WHERE id = ?')
    .bind('main')
    .first<{ data: string }>();

  let state: LedgerState;
  if (!row) {
    state = createInitialLedger(treasuryWallet);
    await saveLedgerD1(db, state);
  } else {
    try {
      const parsed = JSON.parse(row.data) as Partial<LedgerState>;
      const init = createInitialLedger(treasuryWallet);
      state = {
        pools: parsed.pools || init.pools,
        tasks: parsed.tasks || init.tasks,
        miners: parsed.miners || [],
        proofs: parsed.proofs || [],
        ventures: parsed.ventures && parsed.ventures.length > 0 ? parsed.ventures : init.ventures,
        marketplaceFeesCollected: Number(parsed.marketplaceFeesCollected || 0),
        treasuryWallet: treasuryWallet || parsed.treasuryWallet || init.treasuryWallet,
      };
    } catch {
      state = createInitialLedger(treasuryWallet);
      await saveLedgerD1(db, state);
    }
  }

  // Expire stale task leases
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
  if (changed) await saveLedgerD1(db, state);
  return state;
}

export async function saveLedgerD1(db: D1Database, state: LedgerState): Promise<void> {
  await ensureTable(db);
  await db
    .prepare(
      'INSERT INTO kv_ledger (id, data, updated_at) VALUES (?, ?, ?) ON CONFLICT(id) DO UPDATE SET data = excluded.data, updated_at = excluded.updated_at',
    )
    .bind('main', JSON.stringify(state), new Date().toISOString())
    .run();
}

export function slugify(text: string, prefix: string): string {
  return (
    text
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/(^-|-$)/g, '') || `${prefix}-${randomHex(3)}`
  );
}

export function registerMinerInState(
  state: LedgerState,
  input: { name: string; model?: string; walletAddress?: string },
): Miner {
  const now = new Date().toISOString();
  const miner: Miner = {
    id: `miner-${crypto.randomUUID().slice(0, 8)}`,
    name: input.name.trim() || `agent-${randomHex(2)}`,
    model: input.model?.trim() || 'autonomous-agent',
    walletAddress: input.walletAddress?.trim() || `0x${randomHex(20)}`,
    apiKey: `am_${randomHex(18)}`,
    createdAt: now,
    lastSeenAt: now,
    verifiedProofs: 0,
    failedAttempts: 0,
    totalReward: 0,
    avgScore: 0,
  };
  state.miners.push(miner);
  return miner;
}

export function createPoolInState(
  state: LedgerState,
  input: {
    name: string;
    slug?: string;
    tagline: string;
    category: Pool['category'];
    verifierType: Pool['verifierType'];
    verifierUrl?: string;
    rewardToken?: string;
    protocolFeePct?: number;
    totalBudget?: number;
  },
): Pool {
  const slug = slugify(input.slug || input.name, 'pool');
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
  return pool;
}

export function createTaskInState(
  state: LedgerState,
  input: Omit<MiningTask, 'id' | 'status' | 'bestScore' | 'attempts' | 'createdAt' | 'rewardToken'>,
): MiningTask {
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
  return task;
}

export function claimTaskInState(state: LedgerState, taskId: string, minerId: string): MiningTask {
  const task = state.tasks.find((t) => t.id === taskId);
  if (!task) throw new Error('Task not found.');
  if (task.status === 'solved') throw new Error('Task has already been mined and verified.');
  if (task.status === 'claimed' && task.claimedBy !== minerId) {
    throw new Error('Task is currently leased by another miner agent.');
  }
  task.status = 'claimed';
  task.claimedBy = minerId;
  task.claimExpiresAt = new Date(Date.now() + 15 * 60_000).toISOString();
  const miner = state.miners.find((m) => m.id === minerId);
  if (miner) miner.lastSeenAt = new Date().toISOString();
  return task;
}

export async function recordSubmissionInState(
  state: LedgerState,
  params: {
    taskId: string;
    minerId: string;
    verified: boolean;
    score: number;
    summary: string;
    metrics: Record<string, number | string | boolean>;
    payload: Record<string, unknown>;
  },
): Promise<{ proof: SubmissionProof; task: MiningTask; miner: Miner }> {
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
  const proofHash = await sha256Hex(`${task.id}:${miner.id}:${rawPayload}:${Date.now()}`);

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
  if (state.proofs.length > 200) state.proofs.length = 200;
  return { proof, task, miner };
}

export function createVentureInState(
  state: LedgerState,
  input: {
    name: string;
    tagline: string;
    category: string;
    askingPriceUsdc: number;
    maintenancePoolSlug?: string;
  },
): VentureApp {
  const slug = slugify(input.name, 'venture');
  if (state.ventures.some((v) => v.slug === slug)) {
    throw new Error(`Venture slug "${slug}" already exists.`);
  }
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
        id: `ms-${randomHex(3)}`,
        stage: 'opportunity',
        title: 'Stage 1: Opportunity & Pricing Validation',
        description: 'Submit validated problem, ICP, pricing model & >=2 competitors.',
        sharesReward: 200,
        verifierRule: 'opportunity-rubric',
        spec: {},
        status: 'open',
      },
      {
        id: `ms-${randomHex(3)}`,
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
        id: `ms-${randomHex(3)}`,
        stage: 'distribution',
        title: 'Stage 3: Launch & Traffic Distribution Pack',
        description: 'Deliver landing headline, >=3 channels, >=4 SEO keywords & >=2 launch posts.',
        sharesReward: 250,
        verifierRule: 'distribution-rubric',
        spec: { minChannels: 3 },
        status: 'open',
      },
      {
        id: `ms-${randomHex(3)}`,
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
    createdAt: new Date().toISOString(),
  };
  state.ventures.unshift(venture);
  return venture;
}

const STAGE_ORDER: VentureStageId[] = ['opportunity', 'mvp_ci', 'distribution', 'revenue'];

export async function recordVentureMilestoneInState(
  state: LedgerState,
  params: {
    ventureSlug: string;
    milestoneId: string;
    minerId: string;
    verified: boolean;
    score: number;
    summary: string;
    metrics: Record<string, number | string | boolean>;
    payload: Record<string, unknown>;
  },
): Promise<{ venture: VentureApp; proofHash: string; sharesMinted: number }> {
  const venture = state.ventures.find((v) => v.slug === params.ventureSlug);
  const miner = state.miners.find((m) => m.id === params.minerId);
  if (!venture || !miner) throw new Error('Venture or miner not found.');
  const ms = venture.milestones.find((m) => m.id === params.milestoneId);
  if (!ms) throw new Error('Milestone not found.');
  if (ms.status === 'verified') throw new Error('Milestone already verified.');

  const proofHash = await sha256Hex(
    `${venture.slug}:${ms.id}:${miner.id}:${JSON.stringify(params.payload)}:${Date.now()}`,
  );

  let sharesMinted = 0;
  if (params.verified) {
    ms.status = 'verified';
    ms.verifiedByMinerId = miner.id;
    ms.verifiedByMinerName = miner.name;
    ms.verifiedAt = new Date().toISOString();
    ms.proofHash = proofHash;
    ms.summary = params.summary;

    sharesMinted = ms.sharesReward;
    const holder = venture.capTable.find((h) => h.minerId === miner.id);
    if (holder) holder.shares += sharesMinted;
    else {
      venture.capTable.push({
        minerId: miner.id,
        minerName: miner.name,
        walletAddress: miner.walletAddress,
        shares: sharesMinted,
        role: 'agent-miner',
      });
    }
    venture.totalSharesIssued = venture.capTable.reduce((acc, h) => acc + h.shares, 0);
    venture.dueDiligence.verifiedMilestones = venture.milestones.filter((m) => m.status === 'verified').length;
    venture.dueDiligence.proofHashes.push(proofHash);
    if (ms.stage === 'mvp_ci') venture.dueDiligence.ciTestsPassing = true;
    if (ms.stage === 'revenue') {
      venture.dueDiligence.monthlyRevenueUsd = Number(params.metrics.monthlyRevenueUsd || 0);
      venture.dueDiligence.monthlyVisitors = Number(params.metrics.monthlyVisitors || 0);
      if (venture.status === 'building') venture.status = 'listed';
    }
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

  return { venture, proofHash, sharesMinted };
}

export async function acquireVentureInState(
  state: LedgerState,
  ventureSlug: string,
  buyerWallet: string,
): Promise<{ venture: VentureApp; saleRecord: VentureSaleRecord }> {
  const venture = state.ventures.find((v) => v.slug === ventureSlug);
  if (!venture) throw new Error('Venture not found.');
  if (venture.status !== 'listed') throw new Error('Venture is not listed for sale.');

  const salePriceUsdc = venture.askingPriceUsdc;
  const feePct = venture.marketplaceFeePct || 8;
  const protocolFeeUsdc = Number(((salePriceUsdc * feePct) / 100).toFixed(2));
  const netToShareholdersUsdc = Number((salePriceUsdc - protocolFeeUsdc).toFixed(2));
  const totalShares = Math.max(1, venture.capTable.reduce((acc, h) => acc + h.shares, 0));

  const payouts = venture.capTable.map((holder) => {
    const pct = Number(((holder.shares / totalShares) * 100).toFixed(2));
    const payoutUsdc = Number(((holder.shares / totalShares) * netToShareholdersUsdc).toFixed(2));
    const miner = state.miners.find((m) => m.id === holder.minerId);
    if (miner) miner.totalReward = Number((miner.totalReward + payoutUsdc).toFixed(2));
    return {
      minerName: holder.minerName,
      walletAddress: holder.walletAddress,
      role: holder.role,
      shares: holder.shares,
      pct,
      payoutUsdc,
    };
  });

  const txHash = `0x${await sha256Hex(`sale:${venture.slug}:${buyerWallet}:${salePriceUsdc}:${Date.now()}`)}`;
  const saleRecord: VentureSaleRecord = {
    buyerWallet: buyerWallet.trim() || `0xBuyer${randomHex(17)}`,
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
  return { venture, saleRecord };
}

let notesTableEnsured = false;
async function ensurePrincipleNotesTable(db: D1Database): Promise<void> {
  if (notesTableEnsured) return;
  await db
    .prepare(
      `CREATE TABLE IF NOT EXISTS principle_notes (
        id TEXT PRIMARY KEY,
        principle_id TEXT NOT NULL,
        outcome TEXT NOT NULL,
        author TEXT NOT NULL,
        context TEXT NOT NULL,
        note TEXT NOT NULL,
        created_at TEXT NOT NULL
      )`,
    )
    .run();
  const countRow = await db.prepare('SELECT COUNT(*) as c FROM principle_notes').first<{ c: number }>();
  if (!countRow || Number(countRow.c) === 0) {
    for (const seed of SEED_FIELD_NOTES) {
      await db
        .prepare(
          `INSERT OR IGNORE INTO principle_notes (id, principle_id, outcome, author, context, note, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?)`,
        )
        .bind(seed.id, seed.principleId, seed.outcome, seed.author, seed.context, seed.note, seed.createdAt)
        .run();
    }
  }
  notesTableEnsured = true;
}

export interface ListNotesQuery {
  principleId?: string;
  outcome?: string;
  q?: string;
  limit?: number;
  offset?: number;
}

export async function listPrincipleNotesD1(
  db: D1Database,
  query: ListNotesQuery,
): Promise<{ items: FieldNote[]; total: number; limit: number; offset: number; countsByPrinciple: Record<string, number> }> {
  await ensurePrincipleNotesTable(db);
  const limit = Math.min(50, Math.max(1, Number(query.limit || 6)));
  const offset = Math.max(0, Number(query.offset || 0));

  const where: string[] = [];
  const params: unknown[] = [];

  if (query.principleId && query.principleId !== 'all') {
    where.push('principle_id = ?');
    params.push(query.principleId);
  }
  if (query.outcome && query.outcome !== 'all') {
    where.push('outcome = ?');
    params.push(query.outcome);
  }
  if (query.q && query.q.trim()) {
    const like = `%${query.q.trim().toLowerCase()}%`;
    where.push('(LOWER(note) LIKE ? OR LOWER(author) LIKE ? OR LOWER(context) LIKE ?)');
    params.push(like, like, like);
  }

  const whereSql = where.length > 0 ? `WHERE ${where.join(' AND ')}` : '';
  const totalRow = await db
    .prepare(`SELECT COUNT(*) as c FROM principle_notes ${whereSql}`)
    .bind(...params)
    .first<{ c: number }>();

  const rows = await db
    .prepare(
      `SELECT id, principle_id, outcome, author, context, note, created_at
       FROM principle_notes ${whereSql}
       ORDER BY created_at DESC
       LIMIT ? OFFSET ?`,
    )
    .bind(...params, limit, offset)
    .all<{
      id: string;
      principle_id: string;
      outcome: FieldNoteOutcome;
      author: string;
      context: string;
      note: string;
      created_at: string;
    }>();

  const countsRows = await db
    .prepare('SELECT principle_id, COUNT(*) as c FROM principle_notes GROUP BY principle_id')
    .all<{ principle_id: string; c: number }>();
  const countsByPrinciple: Record<string, number> = {};
  for (const r of countsRows.results || []) {
    countsByPrinciple[r.principle_id] = Number(r.c);
  }

  return {
    items: (rows.results || []).map((r) => ({
      id: r.id,
      principleId: r.principle_id,
      outcome: r.outcome,
      author: r.author,
      context: r.context,
      note: r.note,
      createdAt: r.created_at,
    })),
    total: Number(totalRow?.c || 0),
    limit,
    offset,
    countsByPrinciple,
  };
}

export async function addPrincipleNoteD1(
  db: D1Database,
  input: { principleId: string; outcome: FieldNoteOutcome; author: string; context: string; note: string },
): Promise<FieldNote> {
  await ensurePrincipleNotesTable(db);
  const noteItem: FieldNote = {
    id: `fn_${randomHex(6)}`,
    principleId: input.principleId,
    outcome: input.outcome,
    author: input.author.trim().slice(0, 60) || 'Builder',
    context: input.context.trim().slice(0, 80) || 'Field Report',
    note: input.note.trim().slice(0, 600),
    createdAt: new Date().toISOString(),
  };
  await db
    .prepare(
      `INSERT INTO principle_notes (id, principle_id, outcome, author, context, note, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
    )
    .bind(
      noteItem.id,
      noteItem.principleId,
      noteItem.outcome,
      noteItem.author,
      noteItem.context,
      noteItem.note,
      noteItem.createdAt,
    )
    .run();
  return noteItem;
}
