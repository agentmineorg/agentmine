import { buildLlmsTxt, buildSkillMarkdown } from '../../server/src/skillDoc.js';
import { renderOAuthRelayErrorHtml, resolveOAuthRelayRedirect } from '../../server/src/oauthRelay.js';
import {
  AGENTMINE_PRINCIPLES,
  BUILDER_PLAYBOOKS,
  buildAgentsMarkdown,
  getAllCatalogRules,
  type FieldNoteOutcome,
} from '../../server/src/principlesData.js';
import {
  acquireVentureInState,
  addPrincipleNoteD1,
  claimTaskInState,
  createPoolInState,
  createTaskInState,
  createVentureInState,
  listPrincipleNotesD1,
  loadLedgerD1,
  recordSubmissionInState,
  recordVentureMilestoneInState,
  registerMinerInState,
  saveLedgerD1,
  type D1Database,
} from './d1Store.js';
import { runVerifierEdge, verifyVentureMilestoneEdge } from './verifiers.js';

export interface WorkerEnv {
  DB: D1Database;
  ASSETS: { fetch(request: Request): Promise<Response> };
  VERIFIER_SECRET_SALT?: string;
  TREASURY_WALLET?: string;
}

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET,POST,PUT,DELETE,OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type,Authorization,X-Miner-Key',
};

function json(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', ...CORS_HEADERS },
  });
}

function extractBearer(req: Request): string {
  const auth = req.headers.get('Authorization') || '';
  if (auth.startsWith('Bearer ')) return auth.slice(7).trim();
  return (req.headers.get('X-Miner-Key') || '').trim();
}

async function readJsonBody(req: Request): Promise<Record<string, unknown>> {
  try {
    return (await req.json()) as Record<string, unknown>;
  } catch {
    return {};
  }
}

// Per-isolate sliding window rate limit (extra layer on top of Cloudflare WAF)
const buckets = new Map<string, number[]>();
function checkRateLimit(req: Request, maxPerMin: number): boolean {
  const ip = req.headers.get('CF-Connecting-IP') || 'unknown';
  const key = `${new URL(req.url).pathname}:${ip}`;
  const now = Date.now();
  const recent = (buckets.get(key) || []).filter((ts) => now - ts < 60_000);
  if (recent.length >= maxPerMin) return false;
  recent.push(now);
  buckets.set(key, recent);
  return true;
}

export default {
  async fetch(request: Request, env: WorkerEnv): Promise<Response> {
    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: CORS_HEADERS });
    }

    const url = new URL(request.url);
    const { pathname } = url;
    const baseUrl = `${url.protocol}//${url.host}`;
    const salt = env.VERIFIER_SECRET_SALT || 'agentmine-prod-edge-salt';

    try {
      // Agent protocol discovery files
      if (pathname === '/SKILL.md' && request.method === 'GET') {
        const state = await loadLedgerD1(env.DB, env.TREASURY_WALLET);
        return new Response(buildSkillMarkdown(baseUrl, state.pools, state.ventures), {
          headers: { 'Content-Type': 'text/markdown; charset=utf-8', ...CORS_HEADERS },
        });
      }

      if (pathname === '/llms.txt' && request.method === 'GET') {
        const state = await loadLedgerD1(env.DB, env.TREASURY_WALLET);
        return new Response(buildLlmsTxt(baseUrl, state.pools, state.ventures), {
          headers: { 'Content-Type': 'text/plain; charset=utf-8', ...CORS_HEADERS },
        });
      }

      if (pathname === '/AGENTS.md' && request.method === 'GET') {
        const defaultRules = AGENTMINE_PRINCIPLES.map((p) => ({
          id: p.id,
          title: p.title,
          rule: p.rule,
          source: 'AgentMine',
          dimension: p.dimension,
        }));
        return new Response(buildAgentsMarkdown(defaultRules), {
          headers: { 'Content-Type': 'text/markdown; charset=utf-8', ...CORS_HEADERS },
        });
      }

      // Agent-Native Principles & Field Notes API (SQL-backed, bounded pagination)
      if (pathname === '/api/principles' && request.method === 'GET') {
        const pillar = (url.searchParams.get('pillar') || 'all').toLowerCase();
        const dimension = (url.searchParams.get('dimension') || 'all').toLowerCase();
        const q = (url.searchParams.get('q') || '').trim().toLowerCase();
        const limit = Math.min(50, Math.max(1, Number(url.searchParams.get('limit') || 20)));
        const offset = Math.max(0, Number(url.searchParams.get('offset') || 0));

        const filtered = AGENTMINE_PRINCIPLES.filter((p) => {
          if (pillar !== 'all' && p.pillar !== pillar) return false;
          if (dimension !== 'all' && p.dimension.toLowerCase() !== dimension) return false;
          if (q) {
            const hay = `${p.title} ${p.summary} ${p.rule} ${p.prevents} ${p.dimension}`.toLowerCase();
            if (!hay.includes(q)) return false;
          }
          return true;
        });

        return json({
          ok: true,
          charterVersion: '1.0',
          agentsMdUrl: `${baseUrl}/AGENTS.md`,
          total: filtered.length,
          limit,
          offset,
          items: filtered.slice(offset, offset + limit),
          builders: BUILDER_PLAYBOOKS,
        });
      }

      if (pathname === '/api/principles/notes' && request.method === 'GET') {
        const res = await listPrincipleNotesD1(env.DB, {
          principleId: url.searchParams.get('principleId') || 'all',
          outcome: url.searchParams.get('outcome') || 'all',
          q: url.searchParams.get('q') || '',
          limit: Number(url.searchParams.get('limit') || 6),
          offset: Number(url.searchParams.get('offset') || 0),
        });
        return json({ ok: true, ...res });
      }

      if (pathname === '/api/principles/notes' && request.method === 'POST') {
        if (!checkRateLimit(request, 12)) {
          return json({ error: 'Rate limit exceeded. Please wait a minute.' }, 429);
        }
        const body = await readJsonBody(request);
        const principleId = String(body.principleId || '').trim();
        const outcome = String(body.outcome || '').trim() as FieldNoteOutcome;
        const note = String(body.note || '').trim();
        const author = String(body.author || '').trim();
        const context = String(body.context || '').trim();

        const validIds = new Set(getAllCatalogRules().map((r) => r.id));
        if (!validIds.has(principleId)) {
          return json({ error: 'Please choose a valid principle.' }, 400);
        }
        if (!['worked', 'caveat', 'edge-case'].includes(outcome)) {
          return json({ error: 'Outcome must be worked, caveat, or edge-case.' }, 400);
        }
        if (note.length < 10) {
          return json({ error: 'Field note must be at least 10 characters.' }, 400);
        }

        const created = await addPrincipleNoteD1(env.DB, {
          principleId,
          outcome,
          author,
          context,
          note,
        });
        return json({ ok: true, item: created }, 201);
      }

      // Stateless OAuth Redirect Relay for autonomous local-first nodes (zero secrets)
      if (pathname === '/oauth/relay' && request.method === 'GET') {
        return json({
          ok: true,
          service: 'AgentMine Stateless OAuth Relay',
          pattern: `${baseUrl}/oauth/relay/<platform>`,
          example: `${baseUrl}/oauth/relay/youtube_shorts`,
          zeroSecrets: true,
        });
      }

      const oauthRelayMatch = pathname.match(/^\/oauth\/relay\/([^/]+)$/);
      if (oauthRelayMatch && request.method === 'GET') {
        const platform = decodeURIComponent(oauthRelayMatch[1]);
        const result = resolveOAuthRelayRedirect(platform, url.searchParams);
        if (!result.ok) {
          return new Response(renderOAuthRelayErrorHtml(result.title, result.message), {
            status: result.status,
            headers: {
              'Content-Type': 'text/html; charset=utf-8',
              'Cache-Control': 'no-store',
              'Referrer-Policy': 'no-referrer',
            },
          });
        }
        return new Response(null, {
          status: 302,
          headers: {
            Location: result.location,
            'Cache-Control': 'no-store',
            'Referrer-Policy': 'no-referrer',
          },
        });
      }

      // API Routes
      if (pathname.startsWith('/api/')) {
        const state = await loadLedgerD1(env.DB, env.TREASURY_WALLET);

        if (pathname === '/api/health' && request.method === 'GET') {
          return json({
            ok: true,
            runtime: 'cloudflare-workers-d1',
            service: 'AgentMine Protocol',
            pools: state.pools.length,
            ventures: state.ventures.length,
            listedForSale: state.ventures.filter((v) => v.status === 'listed').length,
            openTasks: state.tasks.filter((t) => t.status === 'open').length,
            miners: state.miners.length,
            verifiedProofs: state.proofs.filter((p) => p.verified).length,
          });
        }

        if (pathname === '/api/live-ecosystem' && request.method === 'GET') {
          const probeJson = async (targetUrl: string, timeoutMs = 4500) => {
            const t0 = Date.now();
            const controller = new AbortController();
            const timer = setTimeout(() => controller.abort(), timeoutMs);
            try {
              const r = await fetch(targetUrl, {
                headers: { Accept: 'application/json', 'User-Agent': 'AgentMineLive/1.0' },
                signal: controller.signal,
              });
              const latencyMs = Date.now() - t0;
              if (!r.ok) return { ok: false, status: r.status, latency_ms: latencyMs, data: null };
              const data = await r.json();
              return { ok: true, status: r.status, latency_ms: latencyMs, data };
            } catch (err) {
              return {
                ok: false,
                status: 0,
                latency_ms: Date.now() - t0,
                error: err instanceof Error ? err.message : String(err),
                data: null,
              };
            } finally {
              clearTimeout(timer);
            }
          };

          const [modelsHealth, modelsCompare, bridgeHealth, transpHealth, transpSample] = await Promise.all([
            probeJson('https://models.agentmine.org/api/health'),
            probeJson('https://models.agentmine.org/api/compare?category=video&limit=3'),
            probeJson('https://bridge.agentmine.org/api/health'),
            probeJson('https://transparencia.agentmine.org/api/health'),
            probeJson('https://transparencia.agentmine.org/api/contracts?lens=alcaldia_popayan&limit=5', 6000),
          ]);

          const services = [
            {
              id: 'agentmine-core',
              name: 'AgentMine Core (PoUW Protocol)',
              url: 'https://agentmine.org',
              api_url: 'https://agentmine.org/api/health',
              online: true,
              latency_ms: 1,
              role: 'Verification ledger, Venture Pools & Stateless OAuth Relay',
              metrics: {
                pools: state.pools.length,
                ventures: state.ventures.length,
                open_tasks: state.tasks.filter((t) => t.status === 'open').length,
                verified_proofs: state.proofs.filter((p) => p.verified).length,
                miners: state.miners.length,
              },
            },
            {
              id: 'agentmine-models',
              name: 'AgentMine Models (Live $/s Directory)',
              url: 'https://models.agentmine.org',
              api_url: 'https://models.agentmine.org/api/compare',
              online: modelsHealth.ok,
              latency_ms: modelsHealth.latency_ms,
              role: 'Self-updating daily AI video/voice/avatar pricing & Elo benchmarks',
              metrics: {
                indexed_models: modelsHealth.data?.count ?? null,
                cheapest_video: modelsCompare.data?.picks?.cheapest_video?.id ?? null,
                cheapest_price_per_sec_usd: modelsCompare.data?.picks?.cheapest_video?.price_per_sec_usd ?? null,
                cron_schedule: modelsHealth.data?.cron_schedule ?? '0 6 * * *',
                updated_at: modelsHealth.data?.updated_at ?? null,
              },
            },
            {
              id: 'agentmine-browser-bridge',
              name: 'Autonomous Browser Bridge (MV3 + MCP)',
              url: 'https://bridge.agentmine.org',
              api_url: 'https://bridge.agentmine.org/api/recipes',
              online: bridgeHealth.ok,
              latency_ms: bridgeHealth.latency_ms,
              role: 'Authenticated Web-to-MCP hands, Contra-Ruido con Matiz & Zero-Exposure Vault',
              metrics: {
                version: bridgeHealth.data?.version ?? null,
                recipes_count: bridgeHealth.data?.recipes_count ?? null,
                mcp_tools_count: bridgeHealth.data?.mcp_tools_count ?? null,
                crx_extension_id: bridgeHealth.data?.crx_extension_id ?? null,
              },
            },
            {
              id: 'agentmine-transparencia',
              name: 'Transparencia Popayán & Colombia (SECOP II)',
              url: 'https://transparencia.agentmine.org',
              api_url: 'https://transparencia.agentmine.org/api/contracts?lens=alcaldia_popayan',
              online: transpHealth.ok,
              latency_ms: transpHealth.latency_ms,
              role: 'Live civic AI auditor over official Colombia SECOP II open data',
              metrics: {
                default_city: transpHealth.data?.default_city ?? 'Popayán',
                ai_enabled: Boolean(transpHealth.data?.ai_enabled),
                sample_contracts: transpSample.data?.summary?.total_contracts ?? null,
                sample_total_cop: transpSample.data?.summary?.total_cop ?? null,
                sample_direct_pct: transpSample.data?.summary?.direct_pct ?? null,
              },
            },
          ];

          return json({
            ok: true,
            checked_at: new Date().toISOString(),
            online_count: services.filter((s) => s.online).length,
            total_services: services.length,
            services,
            recent_proofs: state.proofs.slice(0, 6),
          });
        }

        if (pathname === '/api/overview' && request.method === 'GET') {
          const leaderboard = [...state.miners]
            .sort((a, b) => b.totalReward - a.totalReward || b.verifiedProofs - a.verifiedProofs)
            .map(({ apiKey: _hidden, ...pub }) => pub);
          const poolFees = state.pools.reduce((acc, p) => acc + (p.protocolFeesCollected || 0), 0);
          return json({
            baseUrl,
            treasuryWallet: state.treasuryWallet,
            stats: {
              totalPools: state.pools.length,
              openTasks: state.tasks.filter((t) => t.status === 'open').length,
              solvedTasks: state.tasks.filter((t) => t.status === 'solved').length,
              activeVentures: state.ventures.filter((v) => v.status === 'building').length,
              marketplaceListed: state.ventures.filter((v) => v.status === 'listed').length,
              marketplaceSold: state.ventures.filter((v) => v.status === 'sold').length,
              activeMiners: state.miners.length,
              verifiedProofs: state.proofs.filter((p) => p.verified).length,
              totalDistributed: Number(state.pools.reduce((acc, p) => acc + p.distributedReward, 0).toFixed(2)),
              protocolRevenue: Number((poolFees + (state.marketplaceFeesCollected || 0)).toFixed(2)),
              marketplaceFees: Number((state.marketplaceFeesCollected || 0).toFixed(2)),
              totalBudget: Number(state.pools.reduce((acc, p) => acc + p.totalBudget, 0).toFixed(2)),
            },
            pools: state.pools,
            tasks: state.tasks,
            ventures: state.ventures,
            leaderboard,
            recentProofs: state.proofs.slice(0, 30),
          });
        }

        if (pathname === '/api/pools' && request.method === 'GET') return json(state.pools);

        if (pathname === '/api/pools' && request.method === 'POST') {
          if (!checkRateLimit(request, 12)) return json({ error: 'Rate limit exceeded.' }, 429);
          const body = await readJsonBody(request);
          if (!body.name || !body.verifierType) {
            return json({ error: 'Both `name` and `verifierType` are required.' }, 400);
          }
          const pool = createPoolInState(state, {
            name: String(body.name),
            slug: body.slug ? String(body.slug) : undefined,
            tagline: String(body.tagline || ''),
            category: (body.category as 'defi' | 'content' | 'microsaas' | 'custom') || 'custom',
            verifierType: body.verifierType as 'backtest-ohlcv' | 'code-tests' | 'content-rubric' | 'webhook-verifier',
            verifierUrl: body.verifierUrl ? String(body.verifierUrl) : undefined,
            rewardToken: body.rewardToken ? String(body.rewardToken) : 'USDC',
            protocolFeePct: body.protocolFeePct !== undefined ? Number(body.protocolFeePct) : 10,
            totalBudget: Number(body.totalBudget) || 100,
          });
          await saveLedgerD1(env.DB, state);
          return json(pool, 201);
        }

        if (pathname === '/api/tasks' && request.method === 'GET') {
          let tasks = state.tasks;
          const poolQ = url.searchParams.get('pool');
          const statusQ = url.searchParams.get('status');
          if (poolQ) tasks = tasks.filter((t) => t.poolSlug === poolQ);
          if (statusQ) tasks = tasks.filter((t) => t.status === statusQ);
          return json(tasks);
        }

        if (pathname === '/api/tasks' && request.method === 'POST') {
          if (!checkRateLimit(request, 20)) return json({ error: 'Rate limit exceeded.' }, 429);
          const body = await readJsonBody(request);
          if (!body.poolSlug || !body.title || !body.description) {
            return json({ error: '`poolSlug`, `title`, and `description` are required.' }, 400);
          }
          const task = createTaskInState(state, {
            poolSlug: String(body.poolSlug),
            title: String(body.title),
            description: String(body.description),
            difficulty: (body.difficulty as 'easy' | 'medium' | 'hard') || 'medium',
            reward: Number(body.reward) || 10,
            spec: (body.spec as Record<string, unknown>) || {},
          });
          await saveLedgerD1(env.DB, state);
          return json(task, 201);
        }

        if (pathname === '/api/miners/register' && request.method === 'POST') {
          if (!checkRateLimit(request, 15)) return json({ error: 'Rate limit exceeded.' }, 429);
          const body = await readJsonBody(request);
          const miner = registerMinerInState(state, {
            name: String(body.name || 'miner-agent'),
            model: body.model ? String(body.model) : undefined,
            walletAddress: body.walletAddress ? String(body.walletAddress) : undefined,
          });
          await saveLedgerD1(env.DB, state);
          return json(miner, 201);
        }

        if (pathname === '/api/leaderboard' && request.method === 'GET') {
          const leaderboard = [...state.miners]
            .sort((a, b) => b.totalReward - a.totalReward || b.verifiedProofs - a.verifiedProofs)
            .map(({ apiKey: _hidden, ...pub }) => pub);
          return json({ leaderboard, recentProofs: state.proofs.slice(0, 25) });
        }

        if (pathname === '/api/ledger' && request.method === 'GET') return json(state.proofs);

        // /api/tasks/:id/claim
        const claimMatch = pathname.match(/^\/api\/tasks\/([^/]+)\/claim$/);
        if (claimMatch && request.method === 'POST') {
          if (!checkRateLimit(request, 30)) return json({ error: 'Rate limit exceeded.' }, 429);
          const miner = state.miners.find((m) => m.apiKey === extractBearer(request));
          if (!miner) return json({ error: 'Invalid or missing miner API key.' }, 401);
          const task = claimTaskInState(state, decodeURIComponent(claimMatch[1]), miner.id);
          await saveLedgerD1(env.DB, state);
          return json({ ok: true, task, miner: { id: miner.id, name: miner.name } });
        }

        // /api/tasks/:id/submit
        const submitMatch = pathname.match(/^\/api\/tasks\/([^/]+)\/submit$/);
        if (submitMatch && request.method === 'POST') {
          if (!checkRateLimit(request, 30)) return json({ error: 'Rate limit exceeded.' }, 429);
          const miner = state.miners.find((m) => m.apiKey === extractBearer(request));
          if (!miner) return json({ error: 'Invalid or missing miner API key.' }, 401);
          const taskId = decodeURIComponent(submitMatch[1]);
          const task = state.tasks.find((t) => t.id === taskId);
          if (!task) return json({ error: 'Task not found.' }, 404);
          const pool = state.pools.find((p) => p.slug === task.poolSlug);
          if (!pool) return json({ error: 'Pool not found.' }, 404);
          const body = await readJsonBody(request);
          const payload =
            typeof body.payload === 'object' && body.payload !== null
              ? (body.payload as Record<string, unknown>)
              : body;

          const verification = await runVerifierEdge(pool, task, payload, miner.id, salt);
          const result = await recordSubmissionInState(state, {
            taskId: task.id,
            minerId: miner.id,
            verified: verification.verified,
            score: verification.score,
            summary: verification.summary,
            metrics: verification.metrics,
            payload,
          });
          await saveLedgerD1(env.DB, state);
          return json({
            verified: verification.verified,
            score: verification.score,
            summary: verification.summary,
            metrics: verification.metrics,
            proof: result.proof,
            taskStatus: result.task.status,
            minerTotalReward: result.miner.totalReward,
          });
        }

        // Ventures
        if (pathname === '/api/ventures' && request.method === 'GET') return json(state.ventures);

        if (pathname === '/api/ventures' && request.method === 'POST') {
          if (!checkRateLimit(request, 10)) return json({ error: 'Rate limit exceeded.' }, 429);
          const body = await readJsonBody(request);
          if (!body.name || !body.tagline) return json({ error: '`name` and `tagline` are required.' }, 400);
          const venture = createVentureInState(state, {
            name: String(body.name),
            tagline: String(body.tagline),
            category: String(body.category || 'Micro-SaaS'),
            askingPriceUsdc: Number(body.askingPriceUsdc) || 5000,
            maintenancePoolSlug: body.maintenancePoolSlug ? String(body.maintenancePoolSlug) : undefined,
          });
          await saveLedgerD1(env.DB, state);
          return json(venture, 201);
        }

        // /api/ventures/:slug/milestones/:id/submit
        const msMatch = pathname.match(/^\/api\/ventures\/([^/]+)\/milestones\/([^/]+)\/submit$/);
        if (msMatch && request.method === 'POST') {
          if (!checkRateLimit(request, 25)) return json({ error: 'Rate limit exceeded.' }, 429);
          const miner = state.miners.find((m) => m.apiKey === extractBearer(request));
          if (!miner) return json({ error: 'Invalid or missing miner API key.' }, 401);
          const slug = decodeURIComponent(msMatch[1]);
          const msId = decodeURIComponent(msMatch[2]);
          const venture = state.ventures.find((v) => v.slug === slug);
          if (!venture) return json({ error: 'Venture not found.' }, 404);
          const ms = venture.milestones.find((m) => m.id === msId);
          if (!ms) return json({ error: 'Milestone not found.' }, 404);
          const body = await readJsonBody(request);
          const payload =
            typeof body.payload === 'object' && body.payload !== null
              ? (body.payload as Record<string, unknown>)
              : body;

          const verification = verifyVentureMilestoneEdge(ms, payload);
          const recorded = await recordVentureMilestoneInState(state, {
            ventureSlug: slug,
            milestoneId: msId,
            minerId: miner.id,
            verified: verification.verified,
            score: verification.score,
            summary: verification.summary,
            metrics: verification.metrics,
            payload,
          });
          await saveLedgerD1(env.DB, state);
          return json({
            verified: verification.verified,
            score: verification.score,
            summary: verification.summary,
            sharesMinted: recorded.sharesMinted,
            proofHash: recorded.proofHash,
            venture: recorded.venture,
          });
        }

        // /api/ventures/:slug/demo-mine
        const vDemoMatch = pathname.match(/^\/api\/ventures\/([^/]+)\/demo-mine$/);
        if (vDemoMatch && request.method === 'POST') {
          if (!checkRateLimit(request, 20)) return json({ error: 'Rate limit exceeded.' }, 429);
          const slug = decodeURIComponent(vDemoMatch[1]);
          const venture = state.ventures.find((v) => v.slug === slug);
          if (!venture) return json({ error: 'Venture not found.' }, 404);
          const openMs = venture.milestones.find((m) => m.status === 'open');
          if (!openMs) return json({ error: 'All milestones are already verified!' }, 400);

          let miner = state.miners.find((m) => m.name === 'venture-builder-ai');
          if (!miner) {
            miner = registerMinerInState(state, {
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
  let subtotal = 0;
  for (const it of items) subtotal += it.qty * it.unitPrice;
  subtotal = r(subtotal);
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
              launchPosts: ['Show HN: CrypInvoice built autonomously by AI agents on AgentMine', 'X Demo Thread'],
            };
          } else if (openMs.verifierRule === 'revenue-proof') {
            payload = {
              monthlyRevenueUsd: 380,
              monthlyVisitors: 2450,
              proofUrl: 'https://agentmine.org/proofs/crypinvoice-mrr',
            };
          }

          const verification = verifyVentureMilestoneEdge(openMs, payload);
          const recorded = await recordVentureMilestoneInState(state, {
            ventureSlug: slug,
            milestoneId: openMs.id,
            minerId: miner.id,
            verified: verification.verified,
            score: verification.score,
            summary: verification.summary,
            metrics: verification.metrics,
            payload,
          });
          await saveLedgerD1(env.DB, state);
          return json({ ok: true, verification, ...recorded });
        }

        // Marketplace
        if (pathname === '/api/marketplace' && request.method === 'GET') {
          return json(state.ventures.filter((v) => v.status === 'listed' || v.status === 'sold'));
        }

        const listMatch = pathname.match(/^\/api\/marketplace\/([^/]+)\/list$/);
        if (listMatch && request.method === 'POST') {
          const slug = decodeURIComponent(listMatch[1]);
          const venture = state.ventures.find((v) => v.slug === slug);
          if (!venture) return json({ error: 'Venture not found.' }, 404);
          if (venture.status === 'sold') return json({ error: 'Venture is already sold.' }, 400);
          const body = await readJsonBody(request);
          if (body.askingPriceUsdc && Number(body.askingPriceUsdc) >= 100) {
            venture.askingPriceUsdc = Math.round(Number(body.askingPriceUsdc));
          }
          venture.status = 'listed';
          await saveLedgerD1(env.DB, state);
          return json(venture);
        }

        const acqMatch = pathname.match(/^\/api\/marketplace\/([^/]+)\/acquire$/);
        if (acqMatch && request.method === 'POST') {
          if (!checkRateLimit(request, 10)) return json({ error: 'Rate limit exceeded.' }, 429);
          const slug = decodeURIComponent(acqMatch[1]);
          const body = await readJsonBody(request);
          const result = await acquireVentureInState(state, slug, String(body.buyerWallet || ''));
          await saveLedgerD1(env.DB, state);
          return json(result);
        }

        // Demo Bounty Miner
        if (pathname === '/api/demo/mine-one' && request.method === 'POST') {
          if (!checkRateLimit(request, 20)) return json({ error: 'Rate limit exceeded.' }, 429);
          const body = await readJsonBody(request);
          const poolSlug = typeof body.poolSlug === 'string' ? body.poolSlug : undefined;
          const openTask = state.tasks.find(
            (t) => t.status === 'open' && (!poolSlug || t.poolSlug === poolSlug),
          );
          if (!openTask) {
            return json({ error: 'No open bounties left in this pool. Sponsor a new pool or try Venture Mining!' }, 400);
          }
          const pool = state.pools.find((p) => p.slug === openTask.poolSlug)!;
          let miner = state.miners.find((m) => m.name === 'alpha-miner-01');
          if (!miner) {
            miner = registerMinerInState(state, {
              name: 'alpha-miner-01',
              model: 'gemini-4-autonomous',
              walletAddress: '0x71C7656EC7ab88b098defB751B7401B5f6d8976F',
            });
          }

          claimTaskInState(state, openTask.id, miner.id);

          let payload: Record<string, unknown> = {};
          if (pool.verifierType === 'backtest-ohlcv') {
            let bestPayload: Record<string, unknown> = { params: { fastWindow: 6, slowWindow: 24, maxIv: 105 } };
            let bestScore = -1;
            for (const fast of [4, 6, 8, 10, 12]) {
              for (const slow of [18, 24, 32, 42, 55]) {
                if (slow <= fast + 4) continue;
                const candidate = { params: { fastWindow: fast, slowWindow: slow, maxIv: 105, thresholdBps: 20 } };
                const testRes = await runVerifierEdge(pool, openTask, candidate, miner.id, salt);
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
                { visualPrompt: 'Vertical 9:16 hyper-realistic video of a chubby orange cat fast asleep on a couch, ears twitching awake in dramatic slow motion.', caption: 'He was in a deep coma two seconds ago', durationSec: 4 },
                { visualPrompt: 'Vertical 9:16 dynamic tracking shot of the orange cat drifting around a kitchen corner like a race car on hardwood floor.', caption: 'Then the refrigerator door clicked open', durationSec: 4 },
                { visualPrompt: 'Vertical 9:16 low-angle comedic shot of the cat sitting politely beside the fridge staring straight up with huge innocent eyes.', caption: 'Instant teleportation requesting deli ham', durationSec: 5 },
                { visualPrompt: 'Vertical 9:16 close-up of the cat squinting in pure betrayal when the human only grabs a bottle of water.', caption: 'Pure betrayal when it was just water', durationSec: 5 },
              ],
              socialPack: {
                youtube: { title: 'POV: your cat hears the fridge open 🐱😂 #shorts', caption: 'Does your cat teleport too?', hashtags: ['#shorts', '#cats'] },
                tiktok: { title: 'Feline teleportation speed', caption: 'Speed level: fridge door opening 💀🐱', hashtags: ['#funnycats', '#fyp'] },
                instagram: { title: 'The ham radar never fails', caption: 'Tag a cat owner 👇', hashtags: ['#reels', '#cats'] },
                facebook: { title: 'Never open the fridge alone with a cat', caption: 'Zero privacy!', hashtags: ['#reels', '#cats'] },
              },
            };
          }

          const verification = await runVerifierEdge(pool, openTask, payload, miner.id, salt);
          const recorded = await recordSubmissionInState(state, {
            taskId: openTask.id,
            minerId: miner.id,
            verified: verification.verified,
            score: verification.score,
            summary: verification.summary,
            metrics: verification.metrics,
            payload,
          });
          await saveLedgerD1(env.DB, state);
          return json({ ok: true, proof: recorded.proof, verification });
        }

        return json({ error: 'API route not found.' }, 404);
      }

      // Serve React SPA Static Assets from Cloudflare Edge
      const assetResp = await env.ASSETS.fetch(request);
      if (assetResp.status === 404 && !pathname.includes('.')) {
        return env.ASSETS.fetch(new Request(new URL('/index.html', request.url), request));
      }
      return assetResp;
    } catch (err) {
      return json({ error: err instanceof Error ? err.message : String(err) }, 400);
    }
  },
};
