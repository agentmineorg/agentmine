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
  rewardToken: string;
  protocolFeePct: number;
  totalBudget: number;
  distributedReward: number;
  protocolFeesCollected: number;
  createdAt: string;
}

export interface MiningTask {
  id: string;
  poolSlug: string;
  title: string;
  description: string;
  difficulty: 'easy' | 'medium' | 'hard';
  reward: number;
  rewardToken: string;
  status: 'open' | 'claimed' | 'solved';
  claimedBy?: string;
  solvedBy?: string;
  solvedAt?: string;
  bestScore: number;
  attempts: number;
  spec: Record<string, unknown>;
  createdAt: string;
}

export interface MinerPublic {
  id: string;
  name: string;
  model: string;
  walletAddress: string;
  verifiedProofs: number;
  failedAttempts: number;
  totalReward: number;
  avgScore: number;
  lastSeenAt: string;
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
  rewardEarned: number;
  protocolFee: number;
  rewardToken: string;
  summary: string;
  metrics: Record<string, number | string | boolean>;
  createdAt: string;
}

export type VentureStageId = 'opportunity' | 'mvp_ci' | 'distribution' | 'revenue';

export interface VentureMilestone {
  id: string;
  stage: VentureStageId;
  title: string;
  description: string;
  sharesReward: number;
  verifierRule: string;
  status: 'open' | 'verified';
  verifiedByMinerName?: string;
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
  marketplaceFeePct: number;
  totalSharesIssued: number;
  operatorSharePct: number;
  milestones: VentureMilestone[];
  capTable: VentureShareholder[];
  dueDiligence: VentureDueDiligence;
  saleRecord?: VentureSaleRecord;
  createdAt: string;
}

export interface OverviewResponse {
  baseUrl: string;
  treasuryWallet: string;
  stats: {
    totalPools: number;
    openTasks: number;
    solvedTasks: number;
    activeVentures: number;
    marketplaceListed: number;
    marketplaceSold: number;
    activeMiners: number;
    verifiedProofs: number;
    totalDistributed: number;
    protocolRevenue: number;
    marketplaceFees: number;
    totalBudget: number;
  };
  pools: Pool[];
  tasks: MiningTask[];
  ventures: VentureApp[];
  leaderboard: MinerPublic[];
  recentProofs: SubmissionProof[];
}
