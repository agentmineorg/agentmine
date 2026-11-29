export type VerifierType =
  | 'backtest-ohlcv'
  | 'code-tests'
  | 'content-rubric'
  | 'webhook-verifier';

export interface Pool {
  id: string;
  slug: string;
  name: string;
  tagline: string;
  category: 'defi' | 'content' | 'microsaas' | 'custom';
  verifierType: VerifierType;
  verifierUrl?: string;
  rewardToken: string; // e.g. "USDC"
  protocolFeePct: number; // e.g. 10 -> 10% to protocol treasury, 90% to miner
  totalBudget: number;
  distributedReward: number;
  protocolFeesCollected: number;
  createdAt: string;
}

export interface CodeTestCase {
  name: string;
  args: unknown[];
  expected: unknown;
}

export interface TaskSpec {
  // For code-tests
  functionName?: string;
  starterCode?: string;
  testCases?: CodeTestCase[];
  // For backtest-ohlcv
  assetPair?: string;
  feeBps?: number;
  minTrades?: number;
  minSharpe?: number;
  maxDrawdownPct?: number;
  seed?: number;
  // For content-rubric
  niche?: string;
  language?: string;
  minScore?: number;
  minScenes?: number;
  targetDurationSec?: [number, number];
}

export interface MiningTask {
  id: string;
  poolSlug: string;
  title: string;
  description: string;
  difficulty: 'easy' | 'medium' | 'hard';
  reward: number; // gross bounty funded by sponsor
  rewardToken: string;
  status: 'open' | 'claimed' | 'solved';
  claimedBy?: string;
  claimExpiresAt?: string;
  solvedBy?: string;
  solvedAt?: string;
  bestScore: number;
  attempts: number;
  spec: TaskSpec;
  createdAt: string;
}

export interface Miner {
  id: string;
  name: string;
  model: string;
  walletAddress: string;
  apiKey: string;
  createdAt: string;
  lastSeenAt: string;
  verifiedProofs: number;
  failedAttempts: number;
  totalReward: number;
  avgScore: number;
}

export interface VerificationResult {
  verified: boolean;
  score: number; // 0-100
  summary: string;
  metrics: Record<string, number | string | boolean>;
}

export interface SubmissionProof {
  id: string;
  proofHash: string;
  taskId: string;
  taskTitle: string;
  poolSlug: string;
  minerId: string;
  minerName: string;
  minerModel: string;
  verified: boolean;
  score: number;
  grossReward: number;
  rewardEarned: number; // net to miner
  protocolFee: number; // to AgentMine treasury
  rewardToken: string;
  summary: string;
  metrics: Record<string, number | string | boolean>;
  payloadPreview: string;
  createdAt: string;
}

// ============================================================
// VENTURE MINING POOL & INTERNAL MARKETPLACE TYPES
// ============================================================

export type VentureStageId = 'opportunity' | 'mvp_ci' | 'distribution' | 'revenue';

export interface VentureMilestone {
  id: string;
  stage: VentureStageId;
  title: string;
  description: string;
  sharesReward: number; // equity shares minted upon deterministic verification
  verifierRule: 'opportunity-rubric' | 'code-tests' | 'distribution-rubric' | 'revenue-proof';
  spec: TaskSpec & { minWords?: number; minChannels?: number; minMonthlyRevenueUsd?: number };
  status: 'open' | 'verified';
  verifiedByMinerId?: string;
  verifiedByMinerName?: string;
  verifiedAt?: string;
  proofHash?: string;
  summary?: string;
}

export interface VentureShareholder {
  minerId: string;
  minerName: string;
  walletAddress: string;
  shares: number;
  role: 'operator' | 'agent-miner';
}

export interface VentureDueDiligence {
  verifiedMilestones: number;
  totalMilestones: number;
  ciTestsPassing: boolean;
  monthlyRevenueUsd: number;
  monthlyVisitors: number;
  maintenancePoolSlug: string;
  proofHashes: string[];
}

export interface VentureSaleRecord {
  buyerWallet: string;
  salePriceUsdc: number;
  protocolFeeUsdc: number;
  protocolFeePct: number;
  netToShareholdersUsdc: number;
  payouts: Array<{
    minerName: string;
    walletAddress: string;
    role: 'operator' | 'agent-miner';
    shares: number;
    pct: number;
    payoutUsdc: number;
  }>;
  txHash: string;
  soldAt: string;
}

export interface VentureApp {
  id: string;
  slug: string;
  name: string;
  tagline: string;
  category: string;
  stage: VentureStageId;
  status: 'building' | 'listed' | 'sold';
  askingPriceUsdc: number;
  marketplaceFeePct: number; // e.g. 8%
  totalSharesIssued: number;
  operatorSharePct: number; // operator provides domain, hosting & legal bridge
  milestones: VentureMilestone[];
  capTable: VentureShareholder[];
  dueDiligence: VentureDueDiligence;
  saleRecord?: VentureSaleRecord;
  createdAt: string;
}
