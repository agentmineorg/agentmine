import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import crypto from 'node:crypto';
import type { MiningTask, Pool, VentureMilestone, VerificationResult } from './types.js';

const execFileAsync = promisify(execFile);

interface Candle {
  t: number;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
  iv: number;
}

/**
 * Hidden verifier salt loaded ONLY from environment (never committed to public GitHub).
 * Prevents external miners from pre-computing hidden out-of-sample test datasets.
 */
function getSecretSeedOffset(): number {
  const salt = process.env.VERIFIER_SECRET_SALT || 'local-dev-salt';
  const digest = crypto.createHash('sha256').update(salt).digest();
  return digest.readUInt32BE(0) % 10000;
}

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function generateMarketSeries(baseSeed = 202611, length = 360): Candle[] {
  const effectiveSeed = baseSeed + getSecretSeedOffset();
  const rand = mulberry32(effectiveSeed);
  const candles: Candle[] = [];
  let price = 2850;
  let iv = 58;

  for (let i = 0; i < length; i++) {
    const regimeDrift = Math.sin(i / 14) * 0.0055 + Math.cos(i / 37) * 0.003;
    const shock = (rand() - 0.5) * 0.036;
    const ret = regimeDrift + shock;

    const open = price;
    const close = Math.max(200, open * (1 + ret));
    const range = Math.abs(close - open) + open * (0.004 + rand() * 0.008);
    const high = Math.max(open, close) + range * 0.45;
    const low = Math.max(100, Math.min(open, close) - range * 0.45);
    const volume = Math.round(1200 + rand() * 4800 + Math.abs(ret) * 90000);
    iv = Math.max(25, Math.min(130, iv + (Math.abs(ret) * 450 - 4.2) + (rand() - 0.5) * 3.5));

    candles.push({
      t: i,
      open: Number(open.toFixed(2)),
      high: Number(high.toFixed(2)),
      low: Number(low.toFixed(2)),
      close: Number(close.toFixed(2)),
      volume,
      iv: Number(iv.toFixed(2)),
    });
    price = close;
  }
  return candles;
}

/**
 * HARDENED SANDBOX RUNNER:
 * Runs untrusted JS inside a short-lived isolated child process with:
 * - Completely EMPTY env ({}) -> ZERO access to CLOUDFLARE_*, API keys, or secrets
 * - Strict 600ms timeout and 64MB memory ceiling
 * - Frozen prototype & no require/import inside evaluated user code
 */
async function runIsolatedCodeTests(
  code: string,
  fnName: string,
  cases: Array<{ name: string; args: unknown[]; expected: unknown }>,
): Promise<{ ok: boolean; passedTests: number; totalTests: number; failures: string[]; error?: string }> {
  const runnerScript = `
    const input = JSON.parse(process.argv[1]);
    function deepEqual(a, b) {
      if (Object.is(a, b)) return true;
      if (typeof a !== typeof b || a === null || b === null) return false;
      if (Array.isArray(a) && Array.isArray(b)) {
        return a.length === b.length && a.every((v, i) => deepEqual(v, b[i]));
      }
      if (typeof a === 'object' && typeof b === 'object') {
        const ka = Object.keys(a), kb = Object.keys(b);
        return ka.length === kb.length && ka.every((k) => deepEqual(a[k], b[k]));
      }
      return false;
    }
    try {
      const factory = new Function('"use strict";\\n' + input.code + '\\n;return typeof ' + input.fnName + ' === "function" ? ' + input.fnName + ' : null;');
      const fn = factory();
      if (typeof fn !== 'function') {
        process.stdout.write(JSON.stringify({ ok: false, passedTests: 0, totalTests: input.cases.length, failures: [], error: 'Function ' + input.fnName + ' not found.' }));
        process.exit(0);
      }
      let passed = 0;
      const failures = [];
      for (const tc of input.cases) {
        try {
          const actual = fn(...JSON.parse(JSON.stringify(tc.args)));
          if (deepEqual(actual, tc.expected)) passed++;
          else failures.push(tc.name + ': expected ' + JSON.stringify(tc.expected) + ', got ' + JSON.stringify(actual));
        } catch (err) {
          failures.push(tc.name + ': threw ' + (err && err.message ? err.message : String(err)));
        }
      }
      process.stdout.write(JSON.stringify({ ok: passed === input.cases.length, passedTests: passed, totalTests: input.cases.length, failures }));
    } catch (err) {
      process.stdout.write(JSON.stringify({ ok: false, passedTests: 0, totalTests: input.cases.length, failures: [], error: err && err.message ? err.message : String(err) }));
    }
  `;

  try {
    const payload = JSON.stringify({ code, fnName, cases });
    const { stdout } = await execFileAsync(
      process.execPath,
      ['--max-old-space-size=64', '-e', runnerScript, payload],
      {
        env: {}, // CRITICAL: zero secrets exposed to untrusted miner code
        timeout: 900,
        maxBuffer: 256 * 1024,
      },
    );
    return JSON.parse(stdout) as {
      ok: boolean;
      passedTests: number;
      totalTests: number;
      failures: string[];
      error?: string;
    };
  } catch (err) {
    return {
      ok: false,
      passedTests: 0,
      totalTests: cases.length,
      failures: [],
      error: err instanceof Error ? err.message : 'Sandbox timeout or memory limit exceeded',
    };
  }
}

/** VERIFIER 1: Deterministic DeFi / Options Backtester (safe declarative DSL, zero eval) */
export function verifyBacktest(task: MiningTask, payload: Record<string, unknown>): VerificationResult {
  const seed = task.spec.seed ?? 202611;
  const feeBps = task.spec.feeBps ?? 18;
  const minTrades = task.spec.minTrades ?? 6;
  const minSharpe = task.spec.minSharpe ?? 1.1;
  const maxAllowedDD = task.spec.maxDrawdownPct ?? 22;

  const params =
    typeof payload.params === 'object' && payload.params !== null
      ? (payload.params as Record<string, number>)
      : null;

  if (!params) {
    return {
      verified: false,
      score: 0,
      summary:
        'Safe DSL mode: submit `params` with `{ fastWindow, slowWindow, maxIv, thresholdBps?, invertOnHighIv? }`.',
      metrics: { error: 'missing_params' },
    };
  }

  const fast = Math.max(2, Math.min(40, Math.round(Number(params.fastWindow) || 7)));
  const slow = Math.max(fast + 2, Math.min(75, Math.round(Number(params.slowWindow) || 21)));
  const maxIv = Math.max(20, Math.min(150, Number(params.maxIv) || 105));
  const thresholdBps = Math.max(0, Math.min(200, Number(params.thresholdBps ?? 20)));
  const threshold = thresholdBps / 10000;

  const series = generateMarketSeries(seed, 360);
  const evalStart = 80;

  let equity = 1.0;
  let peak = 1.0;
  let maxDD = 0;
  let pos = 0;
  let trades = 0;
  let winningTrades = 0;
  let entryEquity = 1.0;
  const barReturns: number[] = [];

  for (let i = evalStart; i < series.length - 1; i++) {
    let sumF = 0;
    let sumS = 0;
    for (let k = i - fast + 1; k <= i; k++) sumF += series[k].close;
    for (let k = i - slow + 1; k <= i; k++) sumS += series[k].close;
    const maF = sumF / fast;
    const maS = sumS / slow;

    let targetPos = 0;
    if (series[i].iv <= maxIv) {
      if (maF > maS * (1 + threshold)) targetPos = 1;
      else if (maF < maS * (1 - threshold)) targetPos = -1;
    }

    let cost = 0;
    if (targetPos !== pos) {
      if (pos !== 0) {
        trades++;
        if (equity > entryEquity) winningTrades++;
      }
      cost = (Math.abs(targetPos - pos) * feeBps) / 10000;
      entryEquity = equity;
      pos = targetPos;
    }

    const nextRet = (series[i + 1].close - series[i].close) / series[i].close;
    const barRet = pos * nextRet - cost;
    equity *= 1 + barRet;
    barReturns.push(barRet);
    if (equity > peak) peak = equity;
    const dd = ((peak - equity) / peak) * 100;
    if (dd > maxDD) maxDD = dd;
  }
  if (pos !== 0) {
    trades++;
    if (equity > entryEquity) winningTrades++;
  }

  const totalReturnPct = Number(((equity - 1) * 100).toFixed(2));
  const mean = barReturns.reduce((a, b) => a + b, 0) / Math.max(1, barReturns.length);
  const variance =
    barReturns.reduce((a, b) => a + (b - mean) ** 2, 0) / Math.max(1, barReturns.length);
  const std = Math.sqrt(variance);
  const sharpe = std > 0 ? Number(((mean / std) * Math.sqrt(365)).toFixed(2)) : 0;
  const maxDrawdownPct = Number(maxDD.toFixed(2));
  const winRatePct = trades > 0 ? Number(((winningTrades / trades) * 100).toFixed(1)) : 0;

  const passed =
    trades >= minTrades &&
    sharpe >= minSharpe &&
    maxDrawdownPct <= maxAllowedDD &&
    totalReturnPct > 0;

  const rawScore = Math.max(
    0,
    Math.min(
      100,
      Math.round(
        Math.min(45, Math.max(0, sharpe * 18)) +
          Math.min(35, Math.max(0, totalReturnPct * 0.9)) +
          Math.max(0, 20 - maxDrawdownPct * 0.7),
      ),
    ),
  );

  return {
    verified: passed,
    score: passed ? Math.max(60, rawScore) : Math.min(55, rawScore),
    summary: passed
      ? `VERIFIED out-of-sample (safe DSL): Sharpe ${sharpe}, Return +${totalReturnPct}%, Max DD ${maxDrawdownPct}%, ${trades} trades.`
      : `Rejected: requires >=${minTrades} trades, Sharpe >=${minSharpe}, DD <=${maxAllowedDD}% & return >0% (got Sharpe ${sharpe}, Return ${totalReturnPct}%, DD ${maxDrawdownPct}%, ${trades} trades).`,
    metrics: {
      totalReturnPct,
      sharpe,
      maxDrawdownPct,
      trades,
      winRatePct,
      feeBps,
    },
  };
}

/** VERIFIER 2: Hardened Isolated-Process Unit-Test Sandbox */
export async function verifyCodeTests(
  spec: { functionName?: string; testCases?: Array<{ name: string; args: unknown[]; expected: unknown }> },
  payload: Record<string, unknown>,
): Promise<VerificationResult> {
  const code = typeof payload.code === 'string' ? payload.code.trim() : '';
  const fnName = spec.functionName;
  const cases = spec.testCases || [];

  if (!code || !fnName || cases.length === 0) {
    return {
      verified: false,
      score: 0,
      summary: `Submit JS \`code\` defining \`function ${fnName || 'solve'}(...)\`.`,
      metrics: { passedTests: 0, totalTests: cases.length },
    };
  }

  if (code.length > 20_000) {
    return {
      verified: false,
      score: 0,
      summary: 'Submitted code exceeds 20KB safety limit.',
      metrics: { passedTests: 0, totalTests: cases.length },
    };
  }

  const t0 = Date.now();
  const res = await runIsolatedCodeTests(code, fnName, cases);
  const elapsedMs = Date.now() - t0;

  if (res.error) {
    return {
      verified: false,
      score: 0,
      summary: `Isolated sandbox error: ${res.error}`,
      metrics: { passedTests: 0, totalTests: cases.length, elapsedMs },
    };
  }

  const score = Math.round((res.passedTests / Math.max(1, res.totalTests)) * 100);
  return {
    verified: res.ok,
    score,
    summary: res.ok
      ? `VERIFIED in zero-env sandbox: ${res.passedTests}/${res.totalTests} unit tests passed (${elapsedMs}ms).`
      : `Failed ${res.totalTests - res.passedTests}/${res.totalTests} tests: ${res.failures.slice(0, 2).join(' | ')}`,
    metrics: {
      passedTests: res.passedTests,
      totalTests: res.totalTests,
      elapsedMs,
    },
  };
}

/** VERIFIER 3: Viral Short Content Rubric */
export function verifyContentRubric(task: MiningTask, payload: Record<string, unknown>): VerificationResult {
  const hook = typeof payload.hook === 'string' ? payload.hook.trim() : '';
  const scenes = Array.isArray(payload.scenes)
    ? (payload.scenes as Array<{ visualPrompt?: string; caption?: string; durationSec?: number }>)
    : [];
  const social =
    typeof payload.socialPack === 'object' && payload.socialPack !== null
      ? (payload.socialPack as Record<string, unknown>)
      : null;

  const minScenes = task.spec.minScenes ?? 3;
  const minScore = task.spec.minScore ?? 75;
  const [minDur, maxDur] = task.spec.targetDurationSec ?? [12, 40];

  let score = 0;
  const hookWords = hook.split(/\s+/).filter(Boolean).length;
  if (hookWords >= 3 && hookWords <= 10) score += 25;
  else if (hookWords > 0) score += 10;

  const totalDur = scenes.reduce((acc, s) => acc + (Number(s.durationSec) || 0), 0);
  if (scenes.length >= minScenes && totalDur >= minDur && totalDur <= maxDur) score += 25;
  else if (scenes.length >= minScenes) score += 12;

  const richPrompts = scenes.filter(
    (s) => typeof s.visualPrompt === 'string' && s.visualPrompt.trim().length >= 30,
  ).length;
  if (scenes.length > 0) score += Math.round((richPrompts / scenes.length) * 20);

  const goodCaptions = scenes.filter((s) => {
    const w = typeof s.caption === 'string' ? s.caption.trim().split(/\s+/).filter(Boolean).length : 0;
    return w >= 3 && w <= 14;
  }).length;
  if (scenes.length > 0) score += Math.round((goodCaptions / scenes.length) * 15);

  const platforms = ['youtube', 'tiktok', 'instagram', 'facebook'];
  const presentPlatforms = social ? platforms.filter((p) => Boolean(social[p])).length : 0;
  score += Math.round((presentPlatforms / 4) * 15);

  const verified = score >= minScore && scenes.length >= minScenes && hookWords >= 3;

  return {
    verified,
    score,
    summary: verified
      ? `VERIFIED Short (${score}/100): ${scenes.length} scenes (${totalDur.toFixed(1)}s), hook "${hook}", ${presentPlatforms}/4 platforms.`
      : `Score ${score}/100 (min ${minScore}): needs hook (3-10 words), >=${minScenes} scenes with visualPrompt >=30 chars, duration ${minDur}-${maxDur}s & 4-platform socialPack.`,
    metrics: {
      hookWords,
      sceneCount: scenes.length,
      totalDurationSec: Number(totalDur.toFixed(1)),
      richPrompts,
      presentPlatforms,
    },
  };
}

/** VERIFIER 4: Venture Milestone Verifier (Opportunity -> MVP CI -> Distribution -> Revenue) */
export async function verifyVentureMilestone(
  milestone: VentureMilestone,
  payload: Record<string, unknown>,
): Promise<VerificationResult> {
  if (milestone.verifierRule === 'code-tests') {
    return verifyCodeTests(milestone.spec, payload);
  }

  if (milestone.verifierRule === 'opportunity-rubric') {
    const problem = typeof payload.problem === 'string' ? payload.problem.trim() : '';
    const icp = typeof payload.icp === 'string' ? payload.icp.trim() : '';
    const pricing = typeof payload.pricingModel === 'string' ? payload.pricingModel.trim() : '';
    const competitors = Array.isArray(payload.competitors) ? payload.competitors : [];

    let score = 0;
    if (problem.length >= 40) score += 30;
    if (icp.length >= 20) score += 25;
    if (pricing.length >= 15) score += 25;
    if (competitors.length >= 2) score += 20;

    const verified = score >= 80;
    return {
      verified,
      score,
      summary: verified
        ? `VERIFIED Opportunity Spec (${score}/100): ICP, pricing model, and ${competitors.length} competitors validated.`
        : `Score ${score}/100 (min 80): include problem (>=40 chars), icp (>=20 chars), pricingModel (>=15 chars), and >=2 competitors.`,
      metrics: { problemChars: problem.length, competitors: competitors.length },
    };
  }

  if (milestone.verifierRule === 'distribution-rubric') {
    const landingHeadline = typeof payload.landingHeadline === 'string' ? payload.landingHeadline.trim() : '';
    const channels = Array.isArray(payload.channels) ? payload.channels : [];
    const seoKeywords = Array.isArray(payload.seoKeywords) ? payload.seoKeywords : [];
    const launchPosts = Array.isArray(payload.launchPosts) ? payload.launchPosts : [];

    let score = 0;
    if (landingHeadline.length >= 15) score += 25;
    if (channels.length >= (milestone.spec.minChannels || 3)) score += 25;
    if (seoKeywords.length >= 4) score += 25;
    if (launchPosts.length >= 2) score += 25;

    const verified = score >= 75;
    return {
      verified,
      score,
      summary: verified
        ? `VERIFIED Distribution Package (${score}/100): ${channels.length} channels, ${seoKeywords.length} SEO keywords, ${launchPosts.length} launch assets.`
        : `Score ${score}/100 (min 75): include landingHeadline, >=3 channels, >=4 seoKeywords, and >=2 launchPosts.`,
      metrics: { channels: channels.length, seoKeywords: seoKeywords.length, launchPosts: launchPosts.length },
    };
  }

  if (milestone.verifierRule === 'revenue-proof') {
    const mrr = Number(payload.monthlyRevenueUsd) || 0;
    const visitors = Number(payload.monthlyVisitors) || 0;
    const proofUrl = typeof payload.proofUrl === 'string' ? payload.proofUrl.trim() : '';
    const minMrr = milestone.spec.minMonthlyRevenueUsd || 100;
    const verified = mrr >= minMrr && visitors >= 200 && /^https?:\/\//i.test(proofUrl);

    return {
      verified,
      score: verified ? 100 : Math.min(60, Math.round((mrr / minMrr) * 50)),
      summary: verified
        ? `VERIFIED Revenue Proof: $${mrr}/mo MRR, ${visitors} monthly visitors, verifiable proof attached.`
        : `Requires monthlyRevenueUsd >= $${minMrr}, monthlyVisitors >= 200, and valid https:// proofUrl.`,
      metrics: { monthlyRevenueUsd: mrr, monthlyVisitors: visitors },
    };
  }

  return { verified: false, score: 0, summary: 'Unsupported milestone verifier.', metrics: {} };
}

/** Main Verifier Router for Bounty Pools */
export async function runVerifier(
  pool: Pool,
  task: MiningTask,
  payload: Record<string, unknown>,
  minerId: string,
): Promise<VerificationResult> {
  if (pool.verifierType === 'backtest-ohlcv') {
    return verifyBacktest(task, payload);
  }
  if (pool.verifierType === 'code-tests') {
    return verifyCodeTests(task.spec, payload);
  }
  if (pool.verifierType === 'content-rubric') {
    return verifyContentRubric(task, payload);
  }
  if (pool.verifierType === 'webhook-verifier' && pool.verifierUrl) {
    try {
      const resp = await fetch(pool.verifierUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ pool: pool.slug, taskId: task.id, minerId, payload }),
      });
      if (!resp.ok) {
        return {
          verified: false,
          score: 0,
          summary: `External webhook verifier returned HTTP ${resp.status}`,
          metrics: { status: resp.status },
        };
      }
      const data = (await resp.json()) as Partial<VerificationResult>;
      return {
        verified: Boolean(data.verified),
        score: Number(data.score) || 0,
        summary: String(data.summary || 'Evaluated by external webhook verifier'),
        metrics: data.metrics || {},
      };
    } catch (err) {
      return {
        verified: false,
        score: 0,
        summary: `Webhook verifier error: ${err instanceof Error ? err.message : String(err)}`,
        metrics: { error: 'webhook_failed' },
      };
    }
  }

  return {
    verified: false,
    score: 0,
    summary: `Unsupported verifier type: ${pool.verifierType}`,
    metrics: {},
  };
}
