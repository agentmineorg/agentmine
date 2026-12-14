export type PillarId = 'architecture' | 'craft' | 'autonomy' | 'shipping';

export interface PrincipleItem {
  id: string;
  number: number;
  slug: string;
  title: string;
  pillar: PillarId;
  pillarLabel: string;
  dimension: string;
  summary: string;
  rule: string;
  prevents: string;
  automatedCheck: string;
  sourceBuilder: string;
}

export interface BuilderRule {
  id: string;
  title: string;
  rule: string;
  dimension: string;
}

export interface BuilderPlaybook {
  id: string;
  name: string;
  role: string;
  focus: string;
  adopted: string;
  difference: string;
  rules: BuilderRule[];
}

export type FieldNoteOutcome = 'worked' | 'caveat' | 'edge-case';

export interface FieldNote {
  id: string;
  principleId: string;
  outcome: FieldNoteOutcome;
  author: string;
  context: string;
  note: string;
  createdAt: string;
}

export const PILLAR_LABELS: Record<PillarId, string> = {
  architecture: 'Architecture',
  craft: 'Craft & Flow',
  autonomy: 'Autonomy & Trust',
  shipping: 'Shipping & QA',
};

export const AGENTMINE_PRINCIPLES: PrincipleItem[] = [
  {
    id: 'am-01',
    number: 1,
    slug: 'one-primitive-one-word',
    title: 'One Primitive, One Word',
    pillar: 'architecture',
    pillarLabel: 'Architecture',
    dimension: 'Data & Domain Model',
    summary: 'Smallest plain-English vocabulary; delete replaced concepts completely.',
    rule: 'Keep the smallest possible dictionary of plain-English nouns and verbs (one concept = one exact phrase everywhere). When a better primitive replaces an older one (e.g., Folders replacing Workspaces), delete the old one completely. Never expose build jargon (L1/L2/L3, Tables, CRUD, Relay, P0) in user-facing UI.',
    prevents: 'Synonym drift, legacy concept clutter, and dev jargon leaking into navigation.',
    automatedCheck: 'Closed-vocabulary lint + forbidden tab-name assertion',
    sourceBuilder: 'AgentMine',
  },
  {
    id: 'am-02',
    number: 2,
    slug: 'one-product-one-surface',
    title: 'One Product, One Surface',
    pillar: 'architecture',
    pillarLabel: 'Architecture',
    dimension: 'UX & Composition',
    summary: 'Extension, mobile, and web share one UI, one auth, and composable kits.',
    rule: 'When an extension, mobile view, and web console manage the same product, they share one UI bundle, one auth session, and identical capabilities—never drifting clones. Extract solved cross-cutting plumbing once into composable Layer-1 packages instead of rebuilding per app.',
    prevents: 'Divergent extension vs. web buttons and repeated auth/table rewrites.',
    automatedCheck: 'Shared bundle parity test + kit composition check',
    sourceBuilder: 'AgentMine',
  },
  {
    id: 'am-03',
    number: 3,
    slug: 'universal-data-algebra-nm',
    title: 'Universal Data Algebra & N:M-First Modeling',
    pillar: 'architecture',
    pillarLabel: 'Architecture',
    dimension: 'Data & Domain Model',
    summary: 'Unified SQL + POSIX operations on every entity; default relationships to N:M with direct links and no loops.',
    rule: 'Every core entity supports the same complete operator set—unifying SQL (WHERE, ORDER BY, GROUP BY, LIMIT/OFFSET, JOIN, VIEW, transactions/undo) and Filesystem/POSIX (ls, cp, mv, ln, rm/unlink, chmod/chown, find, diff) with calm progressive disclosure. Default relationships to Many-to-Many (N:M) via canonical nodes + direct Links (every link points to a real item/folder; a folder can never contain itself or an ancestor). Reserve strict 1:1/1:N only for immutable identity/provenance, canonical ownership, and active runtime locks.',
    prevents: 'Costly 1:N to N:M migrations, dangling link chains, folder loops, and ad-hoc menus missing edit/delete.',
    automatedCheck: 'Cycle-rejection unit test + bounded collection contract test',
    sourceBuilder: 'AgentMine',
  },
  {
    id: 'am-04',
    number: 4,
    slug: 'structured-clarity-live-truth',
    title: 'Structured Clarity & Past / Present / Future Truth',
    pillar: 'craft',
    pillarLabel: 'Craft & Flow',
    dimension: 'UX, Ergonomics & Craft',
    summary: 'Aligned Key-Value grids and clear past/present/next visibility on every action.',
    rule: 'Display data in aligned Key-Value cards or paginated tables—never unlabeled pill-soup, middle-dot text walls, or raw machine error dumps. Every screen and action clearly answers what happened, what is running live, and what will happen next before irreversible clicks.',
    prevents: 'Unreadable metadata walls, mystery buttons, and silent async waits.',
    automatedCheck: 'Aligned KV-grid DOM check + pill-soup ceiling + click-feedback check',
    sourceBuilder: 'AgentMine',
  },
  {
    id: 'am-05',
    number: 5,
    slug: 'automate-first-calm-front-door',
    title: 'Automate First & Opinionated Calm Front Door',
    pillar: 'craft',
    pillarLabel: 'Craft & Flow',
    dimension: 'Onboarding, Auth & State',
    summary: 'Auto-detect everything possible; 1 calm CTA; explicit reversible modes that persist cleanly.',
    rule: 'Never ask humans to type what the system can detect or fetch automatically (device/OS/browser identity, live provider catalogs, AI autofill for forms > 3 fields, empty inputs with real placeholders). Favor opinionated defaults over config walls. Start screens show one calm primary CTA; every mode transition is explicit, 1-tap reversible, and persists active tab and preferences across reloads with zero ghost states or scroll jumps.',
    prevents: '4-option start screens, pre-filled dummy inputs, manual copy-paste forms, and lost tabs on reload.',
    automatedCheck: 'State-machine walkthrough (sign-in/reload/back/sign-out) + long-form gate',
    sourceBuilder: 'AgentMine',
  },
  {
    id: 'am-06',
    number: 6,
    slug: 'thumb-first-mobile-native-craft',
    title: 'Thumb-First Mobile & Native Craft',
    pillar: 'craft',
    pillarLabel: 'Craft & Flow',
    dimension: 'UX, Ergonomics & Craft',
    summary: 'One-handed mobile ergonomics, 0ms Light/Dark boot, WCAG AA, and monochrome SVGs.',
    rule: 'Design for one-handed mobile use first: slim <=48px single-row header, bottom thumb-zone primary nav and contextual sub-tabs with scroll-aware auto-hide, instant Left/Right thumb-arc flip, 0ms pre-paint Light/Dark theme boot, WCAG AA contrast across skins, crisp monochrome SVGs (zero UI emojis), fixed-slot card actions, and unmistakable staging badges.',
    prevents: 'Unreachable top tabs, dark flash on light mode, horizontal overflow, and emoji icon slop.',
    automatedCheck: '390x844 Playwright layout, contrast, scroll-reveal & handedness audit',
    sourceBuilder: 'AgentMine',
  },
  {
    id: 'am-07',
    number: 7,
    slug: 'three-layer-downward-compilation',
    title: '3-Layer Boundary & Downward Compilation',
    pillar: 'autonomy',
    pillarLabel: 'Autonomy & Trust',
    dimension: 'AI & Automation',
    summary: 'Strict L1 code / L2 non-autoregressive ML / L3 LLM boundary; compile repetition down.',
    rule: 'Use Layer 1 ($0 deterministic code) for rules, CRUD, permissions, geometry, and QA; Layer 2 (strictly non-autoregressive ML, single-pass classifiers/Decision models—never Flash LLMs) for fast typed scoring; Layer 3 (autoregressive LLMs) only for novel reasoning and creation. Solve a workflow or UI-drift repair with L3 once, then compile repeated patterns down into L2 or $0 L1 code.',
    prevents: 'Burning slow expensive LLM tokens on deterministic rules and mislabeling small LLMs as L2.',
    automatedCheck: 'Per-layer boundary audit + latency/token budget assertions',
    sourceBuilder: 'AgentMine',
  },
  {
    id: 'am-08',
    number: 8,
    slug: 'micro-behavior-sensing',
    title: 'Self-Optimizing UX via Micro-Behavior Sensing',
    pillar: 'autonomy',
    pillarLabel: 'Autonomy & Trust',
    dimension: 'AI & Automation',
    summary: 'Passively detect $0 friction/repetition signals and propose 1-click shortcuts.',
    rule: 'Do not replace fast deterministic UIs with slow chat, and do not leave UIs static. Passively log $0 Layer-1 micro-behaviors (repeated multi-click sequences, navigation pogo-sticking, frequent filters, dead clicks) and offer non-intrusive 1-click shortcut promotions.',
    prevents: 'Forcing users to repeat 6-click workflows daily or file manual UX complaints.',
    automatedCheck: 'Ring-buffer interaction tracker + repeat-sequence detector',
    sourceBuilder: 'AgentMine',
  },
  {
    id: 'am-09',
    number: 9,
    slug: 'agent-native-parity-zero-exposure',
    title: 'Agent-Native Parity & Zero-Exposure Security',
    pillar: 'autonomy',
    pillarLabel: 'Autonomy & Trust',
    dimension: 'Security & Permissions',
    summary: 'Equal APIs for humans and agents; deterministic secret proxies; owner-controlled scopes.',
    rule: 'Every action a human can take in the UI is also a clean, documented, authenticated API call for AI agents—zero arbitrary anti-AI walls. Never expose raw secrets to LLMs or web pages (enforce deterministic host-pinned proxies). Enforce safety via owner-controlled scopes, revocable leases, spend/rate budgets, and mobile-first Passkey approvals.',
    prevents: 'Prompt-injection key leaks, UI-only lock-in, and opaque platform refusals.',
    automatedCheck: 'Secret-leak scan + host-pinned proxy & scoped permission tests',
    sourceBuilder: 'AgentMine',
  },
  {
    id: 'am-10',
    number: 10,
    slug: 'resumable-multi-provider-resilience',
    title: 'Resumable, Versioned, Multi-Provider Resilience',
    pillar: 'autonomy',
    pillarLabel: 'Autonomy & Trust',
    dimension: 'Failure & Resilience',
    summary: 'Checkpoint resume, version rollback, and prioritized provider failover chains.',
    rule: 'Never destroy completed work when a mid-pipeline step fails: checkpoint progress for partial resume, preserve previous versions so users can revert if a redo is worse, and configure prioritized Provider & Model Failover Chains (#1 -> #2 -> #3) backed by live catalogs so no product dies when one vendor changes.',
    prevents: 'Lost partial renders, fragile 1-vendor wrappers, and hardcoded obsolete model lists.',
    automatedCheck: 'Mid-run fault-injection resume test + failover chain test',
    sourceBuilder: 'AgentMine',
  },
  {
    id: 'am-11',
    number: 11,
    slug: 'event-driven-featherweight',
    title: 'Event-Driven & Featherweight',
    pillar: 'shipping',
    pillarLabel: 'Shipping & QA',
    dimension: 'Performance & Resources',
    summary: 'No tight polling loops or memory leaks; bounded pagination and toggleable telemetry.',
    rule: 'Ban tight polling loops, reconnect spam, and bloated background workers that reload/evict browser tabs or spin fans. Use event-driven connections/hibernation, bounded pagination on every list and API, and built-in resource/activity telemetry (visible in dev, cleanly toggleable for public store builds).',
    prevents: 'Browser tab eviction on mobile, noisy 10-second log spam, and unbounded DOM bloat.',
    automatedCheck: 'Bounded pagination API check + idle network/memory ceiling test',
    sourceBuilder: 'AgentMine',
  },
  {
    id: 'am-12',
    number: 12,
    slug: 'glass-box-cost-engine-transparency',
    title: 'Radical Cost, Latency & Engine Transparency',
    pillar: 'shipping',
    pillarLabel: 'Shipping & QA',
    dimension: 'Observability & Cost',
    summary: 'Live layer/model, real-unit USD cost, latency, and hot-swap control on every run.',
    rule: 'Every automated or AI-driven action exposes live and logged active layer/model (L1/L2/L3), honest real-unit cost ($ USD or verified provider credits—never invented numbers), duration (ms), causal explanation, and tools called—with clean engine/model hot-swapping anytime.',
    prevents: 'Black-box credit burn, fake cost counters, and unexplained QA scores.',
    automatedCheck: 'Execution ledger schema assertion on all automated actions',
    sourceBuilder: 'AgentMine',
  },
  {
    id: 'am-13',
    number: 13,
    slug: 'multi-persona-dogfooding-qa-ratchet',
    title: 'Multi-Persona Dogfooding & Compound QA Ratchet',
    pillar: 'shipping',
    pillarLabel: 'Shipping & QA',
    dimension: 'Quality & Verification',
    summary: 'Verify real flows across every user role before handoff; turn every bug into a permanent check.',
    rule: 'Generating code is cheap; verification is the bottleneck. Nothing ships until verified end-to-end across every user persona (Spectator, Creator, Operator, Admin) on real mobile and desktop viewports—clicking visible controls, testing Reload/Back/Sign-Out and both themes with 0 console errors. Promote every newly caught defect class into a permanent Layer-1 automated check.',
    prevents: 'Broken top-bar buttons reaching the user and repeating the same UX bugs across apps.',
    automatedCheck: 'Mandatory 390x844 Playwright QA gate + visual screenshot review',
    sourceBuilder: 'AgentMine',
  },
  {
    id: 'am-14',
    number: 14,
    slug: 'global-open-core-economic-focus',
    title: 'Global Open-Core Hygiene & Real Economic Focus',
    pillar: 'shipping',
    pillarLabel: 'Shipping & QA',
    dimension: 'Distribution & Economics',
    summary: 'English-first global default, clean open-core split, live URLs early, zero app sprawl.',
    rule: 'Build in natural US English and global scope by default (never hardcode single-user or single-city assumptions). Open-source reusable protocols, SDKs, and kits only after a 0-secret audit; keep commercial apps private. Ship live URLs early to validate real economic value and compose new features into existing hubs before creating redundant standalone apps.',
    prevents: 'Secret leaks, localized dead-end defaults, and fragmented unshipped side projects.',
    automatedCheck: 'Pre-push secret & repo-visibility audit + live URL health verification',
    sourceBuilder: 'AgentMine',
  },
];

export const BUILDER_PLAYBOOKS: BuilderPlaybook[] = [
  {
    id: 'agentmine',
    name: 'AgentMine Charter',
    role: 'Autonomous Human + AI App OS',
    focus: '14 generative axioms spanning mobile ergonomics, N:M SQL/POSIX algebra, 3-layer compilation, and Glass-Box autonomy.',
    adopted: 'Baseline stack (14 principles, 9/9 product dimensions covered).',
    difference: 'Built equally for Humans and AI Agents with automated Layer-1 verification gates.',
    rules: AGENTMINE_PRINCIPLES.map((p) => ({
      id: p.id,
      title: p.title,
      rule: p.rule,
      dimension: p.dimension,
    })),
  },
  {
    id: 'karpathy',
    name: 'Andrej Karpathy',
    role: 'Software 3.0 & Agentic Engineering',
    focus: 'Natural language as compute kernel, human-as-director, and managing the verification bill.',
    adopted: 'Verification is the real bottleneck (#13); lean context files without 500-line prompt bloat.',
    difference: 'AgentMine formalizes strict L1 code vs. non-autoregressive L2 vs. L3 LLM downward compilation (#7).',
    rules: [
      {
        id: 'kp-01',
        title: 'Direct Intent, Audit Output (The Verification Bill)',
        rule: 'Treat code generation as cheap and verification as the scarce resource: keep diffs inspectable, write deterministic checks, and verify behavior before accepting.',
        dimension: 'Quality & Verification',
      },
      {
        id: 'kp-02',
        title: 'Keep Agent Context Ultra-Lean',
        rule: 'Cap project AGENTS.md files to concise, high-signal invariants and point to canonical code examples instead of pasting repetitive essays that inflate token tax.',
        dimension: 'AI & Automation',
      },
      {
        id: 'kp-03',
        title: 'Isolate Tasks & Reset Context Cleanly',
        rule: 'Split unrelated features into fresh, scoped agent sessions so stale assumptions never pollute new architectural work.',
        dimension: 'AI & Automation',
      },
    ],
  },
  {
    id: 'linear',
    name: 'The Linear Method',
    role: 'High-Craft Product Engineering',
    focus: 'Opinionated defaults, creator momentum, crisp typography, and sub-100ms interaction speed.',
    adopted: 'Opinionated sensible defaults over configuration walls (#5) and sub-250ms native feel (#6).',
    difference: 'Linear optimizes strictly for human teams; AgentMine enforces equal Agent-Native API parity (#9).',
    rules: [
      {
        id: 'ln-01',
        title: 'Opinionated Defaults Over Configuration Explosion',
        rule: 'Make clear baseline product decisions instead of forcing every user to configure complex workflows upfront; tuck edge-case knobs behind progressive disclosure.',
        dimension: 'Onboarding, Auth & State',
      },
      {
        id: 'ln-02',
        title: 'Protect Speed & Perceived Instantaneity',
        rule: 'Every tab switch, mutation, and keyboard/touch interaction should feel instantaneous via optimistic updates and minimal chrome.',
        dimension: 'UX, Ergonomics & Craft',
      },
      {
        id: 'ln-03',
        title: 'Keep Scope Small & Outcome-Shaped',
        rule: 'Define units of work as single verifiable outcomes you can state in one sentence rather than sprawling multi-layer rewrites.',
        dimension: 'Shipping & QA',
      },
    ],
  },
  {
    id: 'levels',
    name: 'Pieter Levels',
    role: 'Indie Hacker & Rapid Micro-SaaS',
    focus: 'Live URLs fast, boring reliable stacks, solo velocity, and direct revenue validation.',
    adopted: 'Ship live URLs early to validate real demand and avoid unnecessary app/service sprawl (#14).',
    difference: 'AgentMine composes reusable Layer-1 kits and N:M data models (#2, #3) instead of disposable monolith hacks.',
    rules: [
      {
        id: 'lv-01',
        title: 'Live URL Over Endless Local Polishing',
        rule: 'Ship a working, publicly reachable URL as fast as possible to get real feedback and validate economic demand before adding secondary features.',
        dimension: 'Distribution & Economics',
      },
      {
        id: 'lv-02',
        title: 'Boring, Single-Repo Plumbing',
        rule: 'Prefer simple, proven runtimes (SQLite/D1, single deployable bundle) over premature distributed microservices that slow iteration.',
        dimension: 'Performance & Resources',
      },
    ],
  },
  {
    id: 'dhh',
    name: 'DHH / 37signals',
    role: 'Shape Up & Conceptual Compression',
    focus: 'Deleting complexity, resisting dependency bloat, and owning calm independent software.',
    adopted: 'Delete replaced concepts cleanly (#1), resist unnecessary dependencies, and respect clear business boundaries (#14).',
    difference: 'AgentMine adds passive micro-behavior self-optimization (#8) and multi-provider AI failover chains (#10).',
    rules: [
      {
        id: 'dh-01',
        title: 'Compress Concepts, Never Accumulate',
        rule: 'Say no to half-used abstractions and delete legacy primitives rather than maintaining two competing mental models side-by-side.',
        dimension: 'Data & Domain Model',
      },
      {
        id: 'dh-02',
        title: 'Zero Unnecessary Dependencies',
        rule: 'Use native browser, SQL, and runtime capabilities first before pulling in heavy third-party frameworks or SDKs.',
        dimension: 'Performance & Resources',
      },
    ],
  },
  {
    id: 'rauch',
    name: 'Guillermo Rauch',
    role: 'Edge DX & Resilient Web UX',
    focus: 'Zero-config edge deploys, instant page paint, and graceful resilience when networks degrade.',
    adopted: '0ms pre-paint boot (#6), edge-first speed (#11), and graceful degraded-state recovery (#10).',
    difference: 'AgentMine pairs web UX with live execution cost, layer, and model hot-swap Glass Box visibility (#12).',
    rules: [
      {
        id: 'gr-01',
        title: 'Zero Layout Shift & Instant First Paint',
        rule: 'Boot theme, layout bounds, and primary content immediately with zero flash of wrong theme or post-load scroll jumps.',
        dimension: 'UX, Ergonomics & Craft',
      },
      {
        id: 'gr-02',
        title: 'Degrade Gracefully Under Failure',
        rule: 'When upstream APIs or networks fail, preserve local state, surface honest recovery options, and allow clean retry without data loss.',
        dimension: 'Failure & Resilience',
      },
    ],
  },
];

export const SEED_FIELD_NOTES: FieldNote[] = [
  {
    id: 'fn-01',
    principleId: 'am-01',
    outcome: 'worked',
    author: 'AgentMine Founder',
    context: 'Browser Bridge v3 Audit',
    note: 'Keeping legacy Workspaces alongside new Folders immediately caused user confusion on first open. Deleting the old primitive completely instead of layering on top eliminated half the UI controls.',
    createdAt: '2026-12-13T11:30:00Z',
  },
  {
    id: 'fn-02',
    principleId: 'am-03',
    outcome: 'worked',
    author: 'AgentMine Founder',
    context: 'Folder & Link Graph Design',
    note: 'Making every Link point directly to a real item/folder (zero Link->Link chains) plus a simple No-Loops guard gave full N:M grouping with zero dangling symlinks.',
    createdAt: '2026-12-13T16:55:00Z',
  },
  {
    id: 'fn-03',
    principleId: 'am-07',
    outcome: 'caveat',
    author: 'AgentMine Founder',
    context: 'Content Desk QA Review',
    note: 'Watch out: agents frequently misclassify lightweight autoregressive models (like Flash) as Layer 2. Layer 2 must strictly mean single-pass non-autoregressive classifiers or Decisions models.',
    createdAt: '2026-12-11T15:10:00Z',
  },
  {
    id: 'fn-04',
    principleId: 'am-06',
    outcome: 'worked',
    author: 'AgentMine Founder',
    context: 'Mobile 390x844 Ergonomics',
    note: 'Docking contextual sub-tabs directly above the bottom thumb nav (with scroll-up reveal and 1-tap Left/Right hand flip) made one-handed phone testing dramatically faster than top tabs.',
    createdAt: '2026-12-11T17:40:00Z',
  },
  {
    id: 'fn-05',
    principleId: 'am-11',
    outcome: 'edge-case',
    author: 'AgentMine Founder',
    context: 'Android Quetta / Chrome Extension',
    note: 'Tight reconnect polling and background memory pressure caused Android browsers to evict and reload sibling tabs on switch. Moving to event-driven hibernation + telemetry fixed tab reloads.',
    createdAt: '2026-12-13T09:15:00Z',
  },
  {
    id: 'fn-06',
    principleId: 'am-10',
    outcome: 'worked',
    author: 'AgentMine Founder',
    context: 'Shorts & Flow Multi-Clip Pipeline',
    note: 'Checkpointing every rendered clip and retaining v1 alongside v2 meant a mid-video failure or worse regeneration never wasted earlier credits.',
    createdAt: '2026-12-05T19:20:00Z',
  },
  {
    id: 'fn-07',
    principleId: 'am-04',
    outcome: 'caveat',
    author: 'AgentMine Founder',
    context: 'Kit & Desk Data Cards',
    note: 'Unlabeled pill clusters and middle-dot metadata lines look compact to developers but are unreadable on mobile. Switching every card to aligned Label + Value grids fixed scannability instantly.',
    createdAt: '2026-12-12T10:35:00Z',
  },
  {
    id: 'fn-08',
    principleId: 'am-13',
    outcome: 'worked',
    author: 'AgentMine Founder',
    context: 'Zero-Rabbit-Hole Ratchet',
    note: 'Unit tests alone still let broken top-bar buttons and dark-on-light flashes slip through. Requiring a real 390x844 Chromium walkthrough + screenshot inspection before handoff caught them before delivery.',
    createdAt: '2026-12-12T18:05:00Z',
  },
];

export interface RemixRuleRef {
  id: string;
  title: string;
  rule: string;
  source: string;
  dimension: string;
}

export function getAllCatalogRules(): RemixRuleRef[] {
  const seen = new Set<string>();
  const out: RemixRuleRef[] = [];
  for (const p of AGENTMINE_PRINCIPLES) {
    seen.add(p.id);
    out.push({
      id: p.id,
      title: p.title,
      rule: p.rule,
      source: 'AgentMine',
      dimension: p.dimension,
    });
  }
  for (const b of BUILDER_PLAYBOOKS) {
    if (b.id === 'agentmine') continue;
    for (const r of b.rules) {
      if (seen.has(r.id)) continue;
      seen.add(r.id);
      out.push({
        id: r.id,
        title: r.title,
        rule: r.rule,
        source: b.name,
        dimension: r.dimension,
      });
    }
  }
  return out;
}

export function buildAgentsMarkdown(
  rules: RemixRuleRef[],
  stackTitle = 'AgentMine Engineering & Product Principles',
): string {
  const lines = [
    `# ${stackTitle} (AGENTS.md)`,
    '',
    `Derive every schema, API, UI, and QA decision from these ${rules.length} principles:`,
    '',
  ];
  rules.forEach((item, idx) => {
    lines.push(`${idx + 1}. **${item.title}:** ${item.rule}`);
  });
  lines.push('');
  lines.push('---');
  lines.push('Generated & remixable at https://agentmine.org/principles');
  return lines.join('\n');
}

export function buildSkillPackMarkdown(
  rules: RemixRuleRef[],
  stackTitle = 'AgentMine Engineering & Product Principles',
): string {
  const slug =
    stackTitle
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '') || 'founder-principles';
  const lines = [
    '---',
    `name: ${slug}`,
    `description: "${stackTitle.replace(/"/g, "'")} (${rules.length} principles). Apply before designing, editing, or shipping any UI, API, or autonomous workflow."`,
    '---',
    '',
    `# ${stackTitle}`,
    '',
    '## Mandatory Principles',
    '',
  ];
  rules.forEach((item, idx) => {
    lines.push(`${idx + 1}. **${item.title}** _(${item.dimension})_: ${item.rule}`);
  });
  lines.push('');
  lines.push('## Source & Remix');
  lines.push('- Live catalog & remix hub: https://agentmine.org/principles');
  lines.push('- Machine-readable API: https://agentmine.org/api/principles');
  return lines.join('\n');
}

export function estimateTokens(text: string): number {
  return Math.max(1, Math.ceil(text.length / 4));
}
