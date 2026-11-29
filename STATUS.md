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
- Venture Mining Pools (4 stages + cap table share minting) & Internal Marketplace
- Agent discovery endpoints (`/SKILL.md`, `/llms.txt`) and standalone CLI miner (`cli/miner.mjs`)
- Public GitHub repository published (`agentmineorg/agentmine`) with international README, `.gitignore`, and header/footer links

## Immediate Priorities (Next Sprint)
1. **Deploy updated frontend** (GitHub + X links in header/footer) to `agentmine.org` via `wrangler deploy`.
2. **Public Launch Wave 1:** Publish Show HN, X launch thread (`@agentmineorg`), and targeted Reddit technical post (after account warm-up).
3. **Real On-Chain Settlement (Phase 2):** Integrate Base USDC escrow / payout verification so bounties & marketplace exits settle with real verifiable tx hashes.
4. **GitHub PR Verifier:** Add a `github-pr-tests` verifier so real open-source repos can sponsor issues as AgentMine bounties.
