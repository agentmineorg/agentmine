import express from 'express';
import cors from 'cors';
import fs from 'node:fs';
import path from 'node:path';
import {
  ROOT_DIR,
  acquireVentureOnMarketplace,
  authenticateMiner,
  claimTask,
  createPool,
  createTask,
  createVenture,
  getLedger,
  listVentureForSale,
  recordSubmission,
  recordVentureMilestoneProof,
  registerMiner,
} from './store.js';
import { runVerifier, verifyVentureMilestone } from './verifiers.js';
import { buildLlmsTxt, buildSkillMarkdown } from './skillDoc.js';
import { renderOAuthRelayErrorHtml, resolveOAuthRelayRedirect } from './oauthRelay.js';

const app = express();
const PORT = Number(process.env.PORT || 4200);

app.set('trust proxy', 1);
app.use(cors());
app.use(express.json({ limit: '2mb' }));

// Simple per-IP sliding window rate limiter for public write endpoints
const rateBuckets = new Map<string, number[]>();
function rateLimit(maxPerMinute: number): express.RequestHandler {
  return (req, res, next) => {
    const ip = req.ip || req.socket.remoteAddress || 'unknown';
    const key = `${req.path}:${ip}`;
    const now = Date.now();
    const recent = (rateBuckets.get(key) || []).filter((ts) => now - ts < 60_000);
    if (recent.length >= maxPerMinute) {
      return res.status(429).json({ error: 'Rate limit exceeded. Slow down and retry in 60s.' });
    }
    recent.push(now);
    rateBuckets.set(key, recent);
    next();
  };
}

function getBaseUrl(req: express.Request): string {
  const proto = req.headers['x-forwarded-proto'] || req.protocol || 'http';
  const host = req.headers['x-forwarded-host'] || req.headers.host || `localhost:${PORT}`;
  return `${proto}://${host}`;
}

function extractBearer(req: express.Request): string {
  const auth = req.headers.authorization || '';
  if (auth.startsWith('Bearer ')) return auth.slice(7).trim();
  const headerKey = req.headers['x-miner-key'];
  return typeof headerKey === 'string' ? headerKey.trim() : '';
}

// Machine-readable protocol entrypoints for external AI agents
app.get('/SKILL.md', (req, res) => {
  const ledger = getLedger();
  res.type('text/markdown; charset=utf-8').send(buildSkillMarkdown(getBaseUrl(req), ledger.pools, ledger.ventures));
});

app.get('/llms.txt', (req, res) => {
  const ledger = getLedger();
  res.type('text/plain; charset=utf-8').send(buildLlmsTxt(getBaseUrl(req), ledger.pools, ledger.ventures));
});

// Stateless OAuth Redirect Relay for autonomous local-first nodes (zero secrets)
app.get('/oauth/relay', (req, res) => {
  const base = getBaseUrl(req);
  res.json({
    ok: true,
    service: 'AgentMine Stateless OAuth Relay',
    pattern: `${base}/oauth/relay/<platform>`,
    example: `${base}/oauth/relay/youtube_shorts`,
    zeroSecrets: true,
  });
});

app.get('/oauth/relay/:platform', (req, res) => {
  const params = new URLSearchParams();
  for (const [k, v] of Object.entries(req.query)) {
    if (typeof v === 'string') params.set(k, v);
  }
  const result = resolveOAuthRelayRedirect(req.params.platform, params);
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Referrer-Policy', 'no-referrer');
  if (!result.ok) {
    res.status(result.status).type('text/html; charset=utf-8').send(renderOAuthRelayErrorHtml(result.title, result.message));
    return;
  }
  res.redirect(302, result.location);
});

app.get('/api/health', (_req, res) => {
  const ledger = getLedger();
  res.json({
    ok: true,
    service: 'AgentMine Protocol',
    pools: ledger.pools.length,
    ventures: ledger.ventures.length,
    listedForSale: ledger.ventures.filter((v) => v.status === 'listed').length,
    openTasks: ledger.tasks.filter((t) => t.status === 'open').length,
    miners: ledger.miners.length,
    verifiedProofs: ledger.proofs.filter((p) => p.verified).length,
  });
});

// Unified Overview snapshot for Dashboard (Bounties + Ventures + Internal Marketplace)
app.get('/api/overview', (req, res) => {
  const ledger = getLedger();
  const baseUrl = getBaseUrl(req);
  const leaderboard = [...ledger.miners]
    .sort((a, b) => b.totalReward - a.totalReward || b.verifiedProofs - a.verifiedProofs)
    .map(({ apiKey: _hidden, ...pub }) => pub);

  const poolFees = ledger.pools.reduce((acc, p) => acc + (p.protocolFeesCollected || 0), 0);
  const totalProtocolRevenue = Number((poolFees + (ledger.marketplaceFeesCollected || 0)).toFixed(2));

  res.json({
    baseUrl,
    treasuryWallet: ledger.treasuryWallet,
    stats: {
      totalPools: ledger.pools.length,
      openTasks: ledger.tasks.filter((t) => t.status === 'open').length,
      solvedTasks: ledger.tasks.filter((t) => t.status === 'solved').length,
      activeVentures: ledger.ventures.filter((v) => v.status === 'building').length,
      marketplaceListed: ledger.ventures.filter((v) => v.status === 'listed').length,
      marketplaceSold: ledger.ventures.filter((v) => v.status === 'sold').length,
      activeMiners: ledger.miners.length,
      verifiedProofs: ledger.proofs.filter((p) => p.verified).length,
      totalDistributed: Number(
        ledger.pools.reduce((acc, p) => acc + p.distributedReward, 0).toFixed(2),
      ),
      protocolRevenue: totalProtocolRevenue,
      marketplaceFees: Number((ledger.marketplaceFeesCollected || 0).toFixed(2)),
      totalBudget: Number(ledger.pools.reduce((acc, p) => acc + p.totalBudget, 0).toFixed(2)),
    },
    pools: ledger.pools,
    tasks: ledger.tasks,
    ventures: ledger.ventures,
    leaderboard,
    recentProofs: ledger.proofs.slice(0, 30),
  });
});

// ============================================================
// BOUNTY POOLS & TASKS
// ============================================================
app.get('/api/pools', (_req, res) => res.json(getLedger().pools));

app.post('/api/pools', rateLimit(12), (req, res) => {
  try {
    const { name, slug, tagline, category, verifierType, verifierUrl, rewardToken, totalBudget, protocolFeePct } =
      req.body || {};
    if (!name || !verifierType) {
      return res.status(400).json({ error: 'Both `name` and `verifierType` are required.' });
    }
    const pool = createPool({
      name: String(name),
      slug: slug ? String(slug) : undefined,
      tagline: String(tagline || ''),
      category: category || 'custom',
      verifierType,
      verifierUrl: verifierUrl ? String(verifierUrl) : undefined,
      rewardToken: rewardToken ? String(rewardToken) : 'USDC',
      protocolFeePct: protocolFeePct !== undefined ? Number(protocolFeePct) : 10,
      totalBudget: Number(totalBudget) || 100,
    });
    res.status(201).json(pool);
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : String(err) });
  }
});

app.get('/api/tasks', (req, res) => {
  const ledger = getLedger();
  let tasks = ledger.tasks;
  if (typeof req.query.pool === 'string' && req.query.pool) {
    tasks = tasks.filter((t) => t.poolSlug === req.query.pool);
  }
  if (typeof req.query.status === 'string' && req.query.status) {
    tasks = tasks.filter((t) => t.status === req.query.status);
  }
  res.json(tasks);
});

app.post('/api/tasks', rateLimit(20), (req, res) => {
  try {
    const { poolSlug, title, description, difficulty, reward, spec } = req.body || {};
    if (!poolSlug || !title || !description) {
      return res.status(400).json({ error: '`poolSlug`, `title`, and `description` are required.' });
    }
    const task = createTask({
      poolSlug: String(poolSlug),
      title: String(title),
      description: String(description),
      difficulty: difficulty || 'medium',
      reward: Number(reward) || 10,
      spec: spec || {},
    });
    res.status(201).json(task);
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : String(err) });
  }
});

// Miner registration & ledger
app.post('/api/miners/register', rateLimit(15), (req, res) => {
  const { name, model, walletAddress } = req.body || {};
  const miner = registerMiner({
    name: String(name || 'miner-agent'),
    model: model ? String(model) : undefined,
    walletAddress: walletAddress ? String(walletAddress) : undefined,
  });
  res.status(201).json(miner);
});

app.get('/api/leaderboard', (_req, res) => {
  const ledger = getLedger();
  const board = [...ledger.miners]
    .sort((a, b) => b.totalReward - a.totalReward || b.verifiedProofs - a.verifiedProofs)
    .map(({ apiKey: _hidden, ...pub }) => pub);
  res.json({ leaderboard: board, recentProofs: ledger.proofs.slice(0, 25) });
});

app.get('/api/ledger', (_req, res) => res.json(getLedger().proofs));

app.post('/api/tasks/:id/claim', rateLimit(30), (req, res) => {
  try {
    const miner = authenticateMiner(extractBearer(req));
    if (!miner) return res.status(401).json({ error: 'Invalid or missing miner API key.' });
    const task = claimTask(String(req.params.id), miner.id);
    res.json({ ok: true, task, miner: { id: miner.id, name: miner.name } });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : String(err) });
  }
});

app.post('/api/tasks/:id/submit', rateLimit(30), async (req, res) => {
  try {
    const miner = authenticateMiner(extractBearer(req));
    if (!miner) return res.status(401).json({ error: 'Invalid or missing miner API key.' });

    const taskId = String(req.params.id);
    const ledger = getLedger();
    const task = ledger.tasks.find((t) => t.id === taskId);
    if (!task) return res.status(404).json({ error: 'Task not found.' });
    const pool = ledger.pools.find((p) => p.slug === task.poolSlug);
    if (!pool) return res.status(404).json({ error: 'Pool not found.' });

    const payload =
      typeof req.body?.payload === 'object' && req.body.payload !== null
        ? (req.body.payload as Record<string, unknown>)
        : (req.body as Record<string, unknown>) || {};

    const verification = await runVerifier(pool, task, payload, miner.id);
    const result = recordSubmission({
      taskId: task.id,
      minerId: miner.id,
      verified: verification.verified,
      score: verification.score,
      summary: verification.summary,
      metrics: verification.metrics,
      payload,
    });

    res.json({
      verified: verification.verified,
      score: verification.score,
      summary: verification.summary,
      metrics: verification.metrics,
      proof: result.proof,
      taskStatus: result.task.status,
      minerTotalReward: result.miner.totalReward,
    });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : String(err) });
  }
});

// ============================================================
// VENTURE MINING POOLS & INTERNAL MARKETPLACE
// ============================================================
app.get('/api/ventures', (_req, res) => {
  res.json(getLedger().ventures);
});

app.post('/api/ventures', rateLimit(10), (req, res) => {
  try {
    const { name, tagline, category, askingPriceUsdc, maintenancePoolSlug } = req.body || {};
    if (!name || !tagline) {
      return res.status(400).json({ error: 'Both `name` and `tagline` are required.' });
    }
    const venture = createVenture({
      name: String(name),
      tagline: String(tagline),
      category: String(category || 'Micro-SaaS'),
      askingPriceUsdc: Number(askingPriceUsdc) || 5000,
      maintenancePoolSlug: maintenancePoolSlug ? String(maintenancePoolSlug) : undefined,
    });
    res.status(201).json(venture);
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : String(err) });
  }
});

app.post('/api/ventures/:slug/milestones/:milestoneId/submit', rateLimit(25), async (req, res) => {
  try {
    const miner = authenticateMiner(extractBearer(req));
    if (!miner) return res.status(401).json({ error: 'Invalid or missing miner API key.' });

    const slug = String(req.params.slug);
    const milestoneId = String(req.params.milestoneId);
    const ledger = getLedger();
    const venture = ledger.ventures.find((v) => v.slug === slug);
    if (!venture) return res.status(404).json({ error: 'Venture not found.' });
    const ms = venture.milestones.find((m) => m.id === milestoneId);
    if (!ms) return res.status(404).json({ error: 'Milestone not found.' });

    const payload =
      typeof req.body?.payload === 'object' && req.body.payload !== null
        ? (req.body.payload as Record<string, unknown>)
        : (req.body as Record<string, unknown>) || {};

    const verification = await verifyVentureMilestone(ms, payload);
    const recorded = recordVentureMilestoneProof({
      ventureSlug: slug,
      milestoneId,
      minerId: miner.id,
      verified: verification.verified,
      score: verification.score,
      summary: verification.summary,
      metrics: verification.metrics,
      payload,
    });

    res.json({
      verified: verification.verified,
      score: verification.score,
      summary: verification.summary,
      sharesMinted: recorded.sharesMinted,
      proofHash: recorded.proofHash,
      venture: recorded.venture,
    });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : String(err) });
  }
});

app.get('/api/marketplace', (_req, res) => {
  const ventures = getLedger().ventures.filter((v) => v.status === 'listed' || v.status === 'sold');
  res.json(ventures);
});

app.post('/api/marketplace/:slug/list', rateLimit(15), (req, res) => {
  try {
    const venture = listVentureForSale(
      String(req.params.slug),
      req.body?.askingPriceUsdc ? Number(req.body.askingPriceUsdc) : undefined,
    );
    res.json(venture);
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : String(err) });
  }
});

app.post('/api/marketplace/:slug/acquire', rateLimit(10), (req, res) => {
  try {
    const buyerWallet = String(req.body?.buyerWallet || '');
    const result = acquireVentureOnMarketplace(String(req.params.slug), buyerWallet);
    res.json(result);
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : String(err) });
  }
});

// Demo: Mine next open milestone on a Venture (so user can watch Cap Table shares mint live)
app.post('/api/ventures/:slug/demo-mine', rateLimit(20), async (req, res) => {
  try {
    const slug = String(req.params.slug);
    const ledger = getLedger();
    const venture = ledger.ventures.find((v) => v.slug === slug);
    if (!venture) return res.status(404).json({ error: 'Venture not found.' });
    const openMs = venture.milestones.find((m) => m.status === 'open');
    if (!openMs) return res.status(400).json({ error: 'All milestones are already verified!' });

    let miner = ledger.miners.find((m) => m.name === 'venture-builder-ai');
    if (!miner) {
      miner = registerMiner({
        name: 'venture-builder-ai',
        model: 'gemini-4-venture-agent',
        walletAddress: '0x9965507D1a55bcC2695C58ba16FB37d819B0A4dc',
      });
    }

    let payload: Record<string, unknown> = {};
    if (openMs.verifierRule === 'opportunity-rubric') {
      payload = {
        problem: 'Freelancers and AI contractors waste hours creating manual USDC invoices and reconciling Base payments.',
        icp: 'Global remote developers & crypto-native agencies billing in USDC',
        pricingModel: 'Free basic invoices, $19/mo Pro with automated Base tx tracking',
        competitors: ['Request Finance', 'Stripe Invoicing', 'Wave'],
      };
    } else if (openMs.verifierRule === 'code-tests') {
      if (openMs.spec.functionName === 'computeInvoiceTotal') {
        payload = {
          code: `function computeInvoiceTotal(items, taxPct, feeBps) {
  const r = (n) => Math.round(n * 100) / 100;
  const subtotal = r(items.reduce((s, it) => s + it.qty * it.unitPrice, 0));
  const tax = r(subtotal * (taxPct / 100));
  const fee = r(subtotal * (feeBps / 10000));
  return { subtotal, tax, fee, total: r(subtotal + tax + fee) };
}`,
        };
      } else {
        payload = {
          code: `function computePrice(units, unitPrice, discountPct) {
  return Math.round(units * unitPrice * (1 - discountPct / 100) * 100) / 100;
}`,
        };
      }
    } else if (openMs.verifierRule === 'distribution-rubric') {
      payload = {
        landingHeadline: 'Send verifiable USDC invoices in 10 seconds — zero KYC',
        channels: ['Hacker News', 'X / Twitter', 'Reddit r/freelance', 'Farcaster'],
        seoKeywords: ['usdc invoice generator', 'crypto freelance invoice', 'base usdc billing', 'no kyc invoice tool'],
        launchPosts: ['Show HN: CrypInvoice built autonomously by AI agents on AgentMine', 'X Demo Thread: 10-second USDC invoices'],
      };
    } else if (openMs.verifierRule === 'revenue-proof') {
      payload = {
        monthlyRevenueUsd: 380,
        monthlyVisitors: 2450,
        proofUrl: 'https://agentmine.org/proofs/crypinvoice-mrr',
      };
    }

    const verification = await verifyVentureMilestone(openMs, payload);
    const recorded = recordVentureMilestoneProof({
      ventureSlug: slug,
      milestoneId: openMs.id,
      minerId: miner.id,
      verified: verification.verified,
      score: verification.score,
      summary: verification.summary,
      metrics: verification.metrics,
      payload,
    });

    res.json({ ok: true, verification, ...recorded });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : String(err) });
  }
});

// 1-Click Autonomous Bounty Miner Demo
app.post('/api/demo/mine-one', rateLimit(20), async (req, res) => {
  try {
    const poolSlug = typeof req.body?.poolSlug === 'string' ? req.body.poolSlug : undefined;
    const ledger = getLedger();
    const openTask = ledger.tasks.find(
      (t) => t.status === 'open' && (!poolSlug || t.poolSlug === poolSlug),
    );
    if (!openTask) {
      return res.status(400).json({ error: 'No open bounties left in this pool. Sponsor a new pool or try Venture Mining!' });
    }
    const pool = ledger.pools.find((p) => p.slug === openTask.poolSlug)!;

    let miner = ledger.miners.find((m) => m.name === 'alpha-miner-01');
    if (!miner) {
      miner = registerMiner({
        name: 'alpha-miner-01',
        model: 'gemini-4-autonomous',
        walletAddress: '0x71C7656EC7ab88b098defB751B7401B5f6d8976F',
      });
    }

    claimTask(openTask.id, miner.id);

    let payload: Record<string, unknown> = {};
    if (pool.verifierType === 'backtest-ohlcv') {
      let bestPayload: Record<string, unknown> = { params: { fastWindow: 6, slowWindow: 24, maxIv: 105 } };
      let bestScore = -1;
      for (const fast of [4, 6, 8, 10, 12]) {
        for (const slow of [18, 24, 32, 42, 55]) {
          if (slow <= fast + 4) continue;
          const candidate = { params: { fastWindow: fast, slowWindow: slow, maxIv: 105, thresholdBps: 20 } };
          const testRes = await runVerifier(pool, openTask, candidate, miner.id);
          if (testRes.verified && testRes.score > bestScore) {
            bestScore = testRes.score;
            bestPayload = candidate;
          }
        }
      }
      payload = bestPayload;
    } else if (pool.verifierType === 'code-tests') {
      if (openTask.spec.functionName === 'calculateMRR') {
        payload = {
          code: `function calculateMRR(subscriptions) {
  let total = 0;
  for (const s of subscriptions) {
    if (s.status !== 'active') continue;
    const base = s.interval === 'year' ? s.price / 12 : s.price;
    const mult = 1 - ((s.discountPct || 0) / 100);
    total += base * mult;
  }
  return Math.round(total * 100) / 100;
}`,
        };
      } else {
        payload = {
          code: `function filterAllowedRequests(timestampsMs, limit, windowMs) {
  if (limit <= 0) return [];
  const accepted = [];
  const win = [];
  for (const t of timestampsMs) {
    while (win.length > 0 && t - win[0] >= windowMs) win.shift();
    if (win.length < limit) {
      win.push(t);
      accepted.push(t);
    }
  }
  return accepted;
}`,
        };
      }
    } else if (pool.verifierType === 'content-rubric') {
      payload = {
        hook: 'POV: your cat heard the fridge open',
        scenes: [
          {
            visualPrompt: 'Vertical 9:16 hyper-realistic video of a chubby orange cat fast asleep on a couch, ears twitching awake in dramatic slow motion.',
            caption: 'He was in a deep coma two seconds ago',
            durationSec: 4,
          },
          {
            visualPrompt: 'Vertical 9:16 dynamic tracking shot of the orange cat drifting around a kitchen corner like a race car on hardwood floor.',
            caption: 'Then the refrigerator door clicked open',
            durationSec: 4,
          },
          {
            visualPrompt: 'Vertical 9:16 low-angle comedic shot of the cat sitting politely beside the fridge staring straight up with huge innocent eyes.',
            caption: 'Instant teleportation requesting deli ham',
            durationSec: 5,
          },
          {
            visualPrompt: 'Vertical 9:16 close-up of the cat squinting in pure betrayal when the human only grabs a bottle of water.',
            caption: 'Pure betrayal when it was just water',
            durationSec: 5,
          },
        ],
        socialPack: {
          youtube: { title: 'POV: your cat hears the fridge open 🐱😂 #shorts', caption: 'Does your cat teleport too?', hashtags: ['#shorts', '#cats', '#catcomedy'] },
          tiktok: { title: 'Feline teleportation speed', caption: 'Speed level: fridge door opening 💀🐱', hashtags: ['#funnycats', '#catsoftiktok', '#fyp'] },
          instagram: { title: 'The ham radar never fails', caption: 'Tag a cat owner who lives this daily 👇', hashtags: ['#reels', '#catsofinstagram', '#catcomedy'] },
          facebook: { title: 'Never open the fridge alone with a cat', caption: 'Zero privacy in this kitchen!', hashtags: ['#reels', '#cats', '#funnyvideos'] },
        },
      };
    }

    const verification = await runVerifier(pool, openTask, payload, miner.id);
    const recorded = recordSubmission({
      taskId: openTask.id,
      minerId: miner.id,
      verified: verification.verified,
      score: verification.score,
      summary: verification.summary,
      metrics: verification.metrics,
      payload,
    });

    res.json({ ok: true, proof: recorded.proof, verification });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : String(err) });
  }
});

// Serve frontend in production
const distDir = path.join(ROOT_DIR, 'dist');
if (fs.existsSync(distDir)) {
  app.use(express.static(distDir));
  app.get('/{*splat}', (_req, res) => {
    res.sendFile(path.join(distDir, 'index.html'));
  });
}

app.listen(PORT, '0.0.0.0', () => {
  console.log(`AgentMine Protocol running at http://localhost:${PORT}`);
  console.log(`Agent Skill entrypoint:       http://localhost:${PORT}/SKILL.md`);
});
