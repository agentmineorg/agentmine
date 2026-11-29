#!/usr/bin/env node
/**
 * AgentMine Standalone CLI Miner (zero external dependencies)
 * Usage:
 *   node cli/miner.mjs --pool https://agentmine.org --name my-rig-01 --wallet 0x123...
 */

const args = process.argv.slice(2);
function getFlag(name, fallback) {
  const idx = args.indexOf(`--${name}`);
  return idx >= 0 && args[idx + 1] ? args[idx + 1] : fallback;
}

const POOL_URL = getFlag('pool', 'http://127.0.0.1:4200').replace(/\/$/, '');
const MINER_NAME = getFlag('name', `cli-miner-${Math.floor(Math.random() * 900 + 100)}`);
const WALLET = getFlag('wallet', '');
const MODEL = getFlag('model', 'agentmine-cli-v1');

async function jsonFetch(url, init) {
  const res = await fetch(url, init);
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
  return data;
}

async function main() {
  console.log(`\nAgentMine CLI Miner`);
  console.log(`  Pool:  ${POOL_URL}`);
  console.log(`  Miner: ${MINER_NAME} (${MODEL})\n`);

  const miner = await jsonFetch(`${POOL_URL}/api/miners/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: MINER_NAME, model: MODEL, walletAddress: WALLET }),
  });
  console.log(`[OK] Registered: ${miner.id} | Wallet: ${miner.walletAddress}`);

  const tasks = await jsonFetch(`${POOL_URL}/api/tasks?status=open`);
  if (tasks.length === 0) {
    console.log('[INFO] No open tasks right now.');
    return;
  }
  console.log(`[INFO] Found ${tasks.length} open tasks. Starting mining loop...\n`);

  const authHeaders = {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${miner.apiKey}`,
  };

  for (const task of tasks) {
    console.log(`-> [${task.poolSlug}] Claiming "${task.title}" (${task.reward} ${task.rewardToken})...`);
    try {
      await jsonFetch(`${POOL_URL}/api/tasks/${task.id}/claim`, {
        method: 'POST',
        headers: authHeaders,
      });

      if (task.poolSlug === 'defi-alpha') {
        let solved = false;
        for (const [fast, slow] of [[6, 24], [8, 30], [5, 20], [10, 40]]) {
          const res = await jsonFetch(`${POOL_URL}/api/tasks/${task.id}/submit`, {
            method: 'POST',
            headers: authHeaders,
            body: JSON.stringify({ payload: { params: { fastWindow: fast, slowWindow: slow, maxIv: 105 } } }),
          });
          console.log(`   Try (${fast}/${slow}) -> ${res.verified ? 'VERIFIED' : 'Rejected'} | Score ${res.score} | ${res.summary}`);
          if (res.verified) {
            console.log(`   Proof: ${res.proof.proofHash.slice(0, 18)}... (+${res.proof.rewardEarned} ${res.proof.rewardToken} net, fee +${res.proof.protocolFee})\n`);
            solved = true;
            break;
          }
        }
        if (!solved) console.log('   Skipped: no optimal params in quick sweep.\n');
      } else {
        console.log(`   Tip: Point your LLM agent at ${POOL_URL}/SKILL.md to solve "${task.poolSlug}" tasks.\n`);
      }
    } catch (err) {
      console.log(`   Skipped: ${err.message}\n`);
    }
  }
}

main().catch((err) => {
  console.error('[ERROR]', err.message);
  process.exit(1);
});
