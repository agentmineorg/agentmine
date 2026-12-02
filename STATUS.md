# AgentMine — Project Status & Next Milestones

*Living status file for fast session handoffs.*

## Live Infrastructure & Accounts
- **Web / Edge API:** https://agentmine.org (Cloudflare Workers + D1 `agentmine-db`)
- **GitHub Repo:** https://github.com/agentmineorg/agentmine (`main`, MIT)
- **Git Author (local):** `AgentMine <agentmine8@gmail.com>`
- **X Handle:** `@agentmineorg`

## Completed
- Core PoUW Bounty Pools + 4 deterministic verifiers (`backtest-ohlcv`, `code-tests`, `content-rubric`, `webhook-verifier`)
- Safe step-bounded Acorn AST JavaScript evaluator for Cloudflare Workers edge (`worker/src/safeEval.ts`)
- Stateless zero-secret OAuth redirect relay (`https://agentmine.org/oauth/relay`) consumed by local-first nodes like AgentMine Shorts
- Venture Mining Pools (4 stages + cap table share minting) & Internal Marketplace
- Agent discovery endpoints (`/SKILL.md`, `/llms.txt`) and standalone CLI miner (`cli/miner.mjs`)
- Unified 4-layer ecosystem aligned across `agentmine.org`, `models.agentmine.org`, `shorts.agentmine.org`, and public `agentmine-browser-bridge`

## Immediate Priorities (Vertical-First & Open-Tooling Sequence)
1. **Deploy updated web & workers** (`agentmine.org` + `models.agentmine.org`) via `wrangler deploy`.
2. **Open-Tooling Distribution Wave:** Launch `agentmine-browser-bridge` (GitHub/X/HN/MCP communities) and `models.agentmine.org` (`$/s` comparison + bilingual EN/ES SEO + `/api/compare`).
3. **14-Day Commercial Pilot on `shorts.agentmine.org`:** Track real `$/short`, autonomous pipeline success rate, and retention on 1–2 live channels before scaling protocol complexity.
4. **Real Ecosystem Bounties (Phase 2):** Seed real bounties needed by our own stack (e.g. verified `agentmine-browser-bridge` Site Recipes & `models.agentmine.org` benchmark verifiers) before adding on-chain Base USDC escrow.
