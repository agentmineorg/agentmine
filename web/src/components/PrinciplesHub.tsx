import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  BookOpen,
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  Download,
  ExternalLink,
  Hand,
  Layers,
  MessageSquare,
  Moon,
  Plus,
  RotateCcw,
  Search,
  Share2,
  SlidersHorizontal,
  Sun,
  Trash2,
  Users,
} from 'lucide-react';
import {
  AGENTMINE_PRINCIPLES,
  BUILDER_PLAYBOOKS,
  PILLAR_LABELS,
  SEED_FIELD_NOTES,
  buildAgentsMarkdown,
  buildSkillPackMarkdown,
  estimateTokens,
  getAllCatalogRules,
  type FieldNote,
  type FieldNoteOutcome,
  type PillarId,
  type RemixRuleRef,
} from '../../../server/src/principlesData';

type TabId = 'charter' | 'builders' | 'remix' | 'notes';
type ExportFormat = 'agents' | 'skill';

const PAGE_SIZE = 6;
const DEFAULT_REMIX_IDS = AGENTMINE_PRINCIPLES.map((p) => p.id);

function readInitialTab(): TabId {
  if (typeof window === 'undefined') return 'charter';
  const params = new URLSearchParams(window.location.search);
  if (params.get('remix')) return 'remix';
  const hash = window.location.hash.replace('#', '') as TabId;
  if (['charter', 'builders', 'remix', 'notes'].includes(hash)) return hash;
  const saved = localStorage.getItem('am_principles_tab') as TabId | null;
  if (saved && ['charter', 'builders', 'remix', 'notes'].includes(saved)) return saved;
  return 'charter';
}

function readInitialTheme(): 'light' | 'dark' {
  if (typeof window === 'undefined') return 'light';
  const attr = document.documentElement.getAttribute('data-theme');
  if (attr === 'dark' || attr === 'light') return attr;
  const saved = localStorage.getItem('am_principles_theme');
  if (saved === 'dark' || saved === 'light') return saved;
  return window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

function readInitialHand(): 'left' | 'right' {
  if (typeof window === 'undefined') return 'right';
  const saved = localStorage.getItem('am_principles_hand');
  return saved === 'left' ? 'left' : 'right';
}

function readInitialRemix(): { ids: string[]; title: string; custom: RemixRuleRef[] } {
  if (typeof window === 'undefined') {
    return { ids: DEFAULT_REMIX_IDS, title: 'AgentMine Engineering & Product Principles', custom: [] };
  }
  const params = new URLSearchParams(window.location.search);
  const urlIds = params.get('remix');
  const urlTitle = params.get('title');
  if (urlIds) {
    const valid = new Set(getAllCatalogRules().map((r) => r.id));
    const parsed = urlIds
      .split(',')
      .map((s) => s.trim())
      .filter((id) => valid.has(id));
    if (parsed.length > 0) {
      return {
        ids: Array.from(new Set(parsed)),
        title: urlTitle?.trim() || 'Remixed Builder Principles',
        custom: [],
      };
    }
  }
  try {
    const savedIds = JSON.parse(localStorage.getItem('am_principles_remix_ids') || 'null');
    const savedTitle = localStorage.getItem('am_principles_remix_title');
    const savedCustom = JSON.parse(localStorage.getItem('am_principles_remix_custom') || '[]');
    if (Array.isArray(savedIds) && savedIds.length > 0) {
      return {
        ids: savedIds,
        title: savedTitle || 'AgentMine Engineering & Product Principles',
        custom: Array.isArray(savedCustom) ? savedCustom : [],
      };
    }
  } catch {
    // ignore storage errors
  }
  return { ids: DEFAULT_REMIX_IDS, title: 'AgentMine Engineering & Product Principles', custom: [] };
}

function outcomeLabel(outcome: FieldNoteOutcome): string {
  if (outcome === 'worked') return 'Worked';
  if (outcome === 'caveat') return 'Caveat';
  return 'Edge Case';
}

export function PrinciplesHub({ onBackHome }: { onBackHome: () => void }) {
  const initialRemix = useMemo(() => readInitialRemix(), []);
  const allCatalog = useMemo(() => getAllCatalogRules(), []);
  const catalogById = useMemo(() => new Map(allCatalog.map((r) => [r.id, r])), [allCatalog]);

  const [tab, setTab] = useState<TabId>(readInitialTab);
  const [theme, setTheme] = useState<'light' | 'dark'>(readInitialTheme);
  const [hand, setHand] = useState<'left' | 'right'>(readInitialHand);
  const [barsHidden, setBarsHidden] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  // Charter filters & pagination
  const [charterQuery, setCharterQuery] = useState('');
  const [pillarFilter, setPillarFilter] = useState<'all' | PillarId>('all');
  const [dimensionFilter, setDimensionFilter] = useState<string>('all');
  const [charterSort, setCharterSort] = useState<'order' | 'pillar' | 'notes'>('order');
  const [charterPage, setCharterPage] = useState(1);

  // Builders filter & pagination
  const [builderQuery, setBuilderQuery] = useState('');
  const [builderPage, setBuilderPage] = useState(1);
  const [expandedBuilder, setExpandedBuilder] = useState<string | null>('karpathy');

  // Remix state
  const [remixIds, setRemixIds] = useState<string[]>(initialRemix.ids);
  const [remixTitle, setRemixTitle] = useState<string>(initialRemix.title);
  const [customRules, setCustomRules] = useState<RemixRuleRef[]>(initialRemix.custom);
  const [exportFormat, setExportFormat] = useState<ExportFormat>('agents');
  const [remixPage, setRemixPage] = useState(1);
  const [showAddCustom, setShowAddCustom] = useState(false);
  const [customTitle, setCustomTitle] = useState('');
  const [customRuleText, setCustomRuleText] = useState('');

  // Field Notes state (D1 backed + graceful fallback)
  const [notes, setNotes] = useState<FieldNote[]>(SEED_FIELD_NOTES.slice(0, PAGE_SIZE));
  const [notesTotal, setNotesTotal] = useState<number>(SEED_FIELD_NOTES.length);
  const [notesCounts, setNotesCounts] = useState<Record<string, number>>(() => {
    const m: Record<string, number> = {};
    for (const n of SEED_FIELD_NOTES) m[n.principleId] = (m[n.principleId] || 0) + 1;
    return m;
  });
  const [notesPage, setNotesPage] = useState(1);
  const [notesQuery, setNotesQuery] = useState('');
  const [notesOutcome, setNotesOutcome] = useState<'all' | FieldNoteOutcome>('all');
  const [notesPrinciple, setNotesPrinciple] = useState<string>('all');
  const [notesLoading, setNotesLoading] = useState(false);
  const [showNoteForm, setShowNoteForm] = useState(false);
  const [newNotePrinciple, setNewNotePrinciple] = useState('am-01');
  const [newNoteOutcome, setNewNoteOutcome] = useState<FieldNoteOutcome>('worked');
  const [newNoteAuthor, setNewNoteAuthor] = useState('');
  const [newNoteText, setNewNoteText] = useState('');
  const [submittingNote, setSubmittingNote] = useState(false);

  const lastScrollY = useRef(0);
  const swipeStartX = useRef<number | null>(null);

  const notify = useCallback((msg: string) => {
    setToast(msg);
    window.setTimeout(() => setToast((c) => (c === msg ? null : c)), 3200);
  }, []);

  // Sync theme & hand attributes cleanly
  useEffect(() => {
    const root = document.documentElement;
    root.setAttribute('data-principles-route', '1');
    root.setAttribute('data-theme', theme);
    root.setAttribute('data-hand', hand);
    root.classList.toggle('dark', theme === 'dark');
    localStorage.setItem('am_principles_theme', theme);
    localStorage.setItem('am_principles_hand', hand);
    document.title = 'AgentMine Principles — First-Principles Charter & Remix Hub';
    return () => {
      root.removeAttribute('data-principles-route');
      root.removeAttribute('data-theme');
      root.removeAttribute('data-hand');
      root.classList.add('dark');
    };
  }, [theme, hand]);

  // Persist tab & remix stack
  useEffect(() => {
    localStorage.setItem('am_principles_tab', tab);
    if (window.location.hash !== `#${tab}`) {
      window.history.replaceState(null, '', `${window.location.pathname}${window.location.search}#${tab}`);
    }
  }, [tab]);

  useEffect(() => {
    localStorage.setItem('am_principles_remix_ids', JSON.stringify(remixIds));
    localStorage.setItem('am_principles_remix_title', remixTitle);
    localStorage.setItem('am_principles_remix_custom', JSON.stringify(customRules));
  }, [remixIds, remixTitle, customRules]);

  // Scroll-aware auto-hide bars
  useEffect(() => {
    const onScroll = () => {
      const y = window.scrollY;
      const delta = y - lastScrollY.current;
      if (y < 40) {
        setBarsHidden(false);
      } else if (delta > 12 && y > 80) {
        setBarsHidden(true);
      } else if (delta < -6) {
        setBarsHidden(false);
      }
      lastScrollY.current = y;
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  // Fetch paginated Field Notes from D1 API
  const fetchNotes = useCallback(async () => {
    setNotesLoading(true);
    const offset = (notesPage - 1) * PAGE_SIZE;
    const qs = new URLSearchParams({
      principleId: notesPrinciple,
      outcome: notesOutcome,
      q: notesQuery,
      limit: String(PAGE_SIZE),
      offset: String(offset),
    });
    try {
      const res = await fetch(`/api/principles/notes?${qs.toString()}`);
      if (res.ok) {
        const out = await res.json();
        setNotes(out.items || []);
        setNotesTotal(Number(out.total || 0));
        if (out.countsByPrinciple) setNotesCounts(out.countsByPrinciple);
        return;
      }
    } catch {
      // fallback to local seed when running Vite standalone
    } finally {
      setNotesLoading(false);
    }

    const filtered = SEED_FIELD_NOTES.filter((n) => {
      if (notesPrinciple !== 'all' && n.principleId !== notesPrinciple) return false;
      if (notesOutcome !== 'all' && n.outcome !== notesOutcome) return false;
      if (notesQuery.trim()) {
        const hay = `${n.note} ${n.author} ${n.context}`.toLowerCase();
        if (!hay.includes(notesQuery.trim().toLowerCase())) return false;
      }
      return true;
    });
    setNotes(filtered.slice(offset, offset + PAGE_SIZE));
    setNotesTotal(filtered.length);
  }, [notesOutcome, notesPage, notesPrinciple, notesQuery]);

  useEffect(() => {
    void fetchNotes();
  }, [fetchNotes]);

  const copyText = async (key: string, text: string, label: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      notify(label);
      window.setTimeout(() => setCopiedKey((c) => (c === key ? null : c)), 1800);
    } catch {
      notify('Clipboard unavailable in this browser');
    }
  };

  const activeRemixRules: RemixRuleRef[] = useMemo(() => {
    const base = remixIds
      .map((id) => catalogById.get(id))
      .filter((r): r is RemixRuleRef => Boolean(r));
    return [...base, ...customRules];
  }, [catalogById, customRules, remixIds]);

  const defaultAgentsMd = useMemo(
    () =>
      buildAgentsMarkdown(
        AGENTMINE_PRINCIPLES.map((p) => ({
          id: p.id,
          title: p.title,
          rule: p.rule,
          source: 'AgentMine',
          dimension: p.dimension,
        })),
      ),
    [],
  );

  const exportOutput = useMemo(() => {
    const title = remixTitle.trim() || 'AgentMine Engineering & Product Principles';
    return exportFormat === 'agents'
      ? buildAgentsMarkdown(activeRemixRules, title)
      : buildSkillPackMarkdown(activeRemixRules, title);
  }, [activeRemixRules, exportFormat, remixTitle]);

  const exportLines = useMemo(() => exportOutput.split('\n').length, [exportOutput]);
  const exportTokens = useMemo(() => estimateTokens(exportOutput), [exportOutput]);

  const toggleRemixRule = (id: string, title: string) => {
    setRemixIds((prev) => {
      if (prev.includes(id)) {
        notify(`Removed "${title}" from Remix`);
        return prev.filter((x) => x !== id);
      }
      notify(`Added "${title}" to Remix`);
      return [...prev, id];
    });
  };

  const addBuilderPack = (builderId: string) => {
    const pack = BUILDER_PLAYBOOKS.find((b) => b.id === builderId);
    if (!pack) return;
    setRemixIds((prev) => {
      const next = new Set(prev);
      for (const r of pack.rules) next.add(r.id);
      return Array.from(next);
    });
    notify(`Added ${pack.name} (${pack.rules.length} principles) to Remix`);
  };

  const handleDownloadExport = () => {
    const blob = new Blob([exportOutput], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = exportFormat === 'agents' ? 'AGENTS.md' : 'SKILL.md';
    a.click();
    URL.revokeObjectURL(url);
    notify(`Downloaded ${a.download}`);
  };

  const handleShareRemix = () => {
    const qs = new URLSearchParams();
    qs.set('remix', remixIds.join(','));
    if (remixTitle.trim()) qs.set('title', remixTitle.trim());
    const shareUrl = `${window.location.origin}/principles?${qs.toString()}#remix`;
    void copyText('share-url', shareUrl, 'Shareable Remix link copied');
  };

  const handleAddCustomRule = (e: React.FormEvent) => {
    e.preventDefault();
    if (!customTitle.trim() || customRuleText.trim().length < 10) {
      notify('Enter a short title and a clear rule (10+ chars)');
      return;
    }
    const created: RemixRuleRef = {
      id: `custom_${Date.now()}`,
      title: customTitle.trim(),
      rule: customRuleText.trim(),
      source: 'Custom',
      dimension: 'Custom Principle',
    };
    setCustomRules((prev) => [...prev, created]);
    setCustomTitle('');
    setCustomRuleText('');
    setShowAddCustom(false);
    notify(`Added custom principle "${created.title}"`);
  };

  const handleSubmitNote = async (e: React.FormEvent) => {
    e.preventDefault();
    if (newNoteText.trim().length < 10) {
      notify('Write at least 10 characters for your field note');
      return;
    }
    setSubmittingNote(true);
    try {
      const res = await fetch('/api/principles/notes', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          principleId: newNotePrinciple,
          outcome: newNoteOutcome,
          author: newNoteAuthor.trim() || 'Builder',
          context: 'Community Report',
          note: newNoteText.trim(),
        }),
      });
      const out = await res.json();
      if (!res.ok) throw new Error(out.error || 'Could not save note');
      setNewNoteText('');
      setNewNoteAuthor('');
      setShowNoteForm(false);
      setNotesPage(1);
      await fetchNotes();
      notify('Field note saved');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Could not save field note');
    } finally {
      setSubmittingNote(false);
    }
  };

  // Filtered Charter items
  const allDimensions = useMemo(
    () => Array.from(new Set(AGENTMINE_PRINCIPLES.map((p) => p.dimension))),
    [],
  );

  const filteredPrinciples = useMemo(() => {
    const q = charterQuery.trim().toLowerCase();
    const list = AGENTMINE_PRINCIPLES.filter((p) => {
      if (pillarFilter !== 'all' && p.pillar !== pillarFilter) return false;
      if (dimensionFilter !== 'all' && p.dimension !== dimensionFilter) return false;
      if (q) {
        const hay = `${p.title} ${p.summary} ${p.rule} ${p.prevents} ${p.dimension}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
    if (charterSort === 'pillar') {
      return [...list].sort((a, b) => a.pillar.localeCompare(b.pillar) || a.number - b.number);
    }
    if (charterSort === 'notes') {
      return [...list].sort((a, b) => (notesCounts[b.id] || 0) - (notesCounts[a.id] || 0) || a.number - b.number);
    }
    return list;
  }, [charterQuery, charterSort, dimensionFilter, notesCounts, pillarFilter]);

  const charterTotalPages = Math.max(1, Math.ceil(filteredPrinciples.length / PAGE_SIZE));
  const pagedPrinciples = filteredPrinciples.slice((charterPage - 1) * PAGE_SIZE, charterPage * PAGE_SIZE);

  // Filtered Builders
  const filteredBuilders = useMemo(() => {
    const q = builderQuery.trim().toLowerCase();
    if (!q) return BUILDER_PLAYBOOKS;
    return BUILDER_PLAYBOOKS.filter((b) =>
      `${b.name} ${b.role} ${b.focus} ${b.adopted} ${b.difference}`.toLowerCase().includes(q),
    );
  }, [builderQuery]);

  const builderTotalPages = Math.max(1, Math.ceil(filteredBuilders.length / PAGE_SIZE));
  const pagedBuilders = filteredBuilders.slice((builderPage - 1) * PAGE_SIZE, builderPage * PAGE_SIZE);

  // Paged Remix items
  const remixTotalPages = Math.max(1, Math.ceil(activeRemixRules.length / PAGE_SIZE));
  const pagedRemix = activeRemixRules.slice((remixPage - 1) * PAGE_SIZE, remixPage * PAGE_SIZE);

  // Paged Notes
  const notesTotalPages = Math.max(1, Math.ceil(notesTotal / PAGE_SIZE));

  const switchTab = (next: TabId) => {
    if (next === tab) {
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }
    setTab(next);
    setBarsHidden(false);
    window.scrollTo({ top: 0 });
  };

  const openNotesForPrinciple = (principleId: string) => {
    setNotesPrinciple(principleId);
    setNotesOutcome('all');
    setNotesPage(1);
    setTab('notes');
    window.scrollTo({ top: 0 });
  };

  const flipHand = () => {
    setHand((prev) => {
      const next = prev === 'right' ? 'left' : 'right';
      notify(`Switched to ${next === 'left' ? 'Left-Hand' : 'Right-Hand'} controls`);
      return next;
    });
  };

  const navItems: { id: TabId; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
    { id: 'charter', label: 'Charter', icon: BookOpen },
    { id: 'builders', label: 'Builders', icon: Users },
    { id: 'remix', label: 'Remix', icon: Layers },
    { id: 'notes', label: 'Notes', icon: MessageSquare },
  ];

  return (
    <div className={`p-shell ${barsHidden ? 'p-bars-hidden' : ''}`}>
      {/* Slim <=48px Single-Row Top Bar */}
      <header className="ui-topbar">
        <div className="p-topbar-inner">
          <div className="flex min-w-0 items-center gap-2">
            <button
              type="button"
              onClick={onBackHome}
              aria-label="Back to AgentMine Hub"
              className="p-btn-secondary inline-flex h-8 items-center gap-1 rounded-lg px-2 text-xs font-semibold shrink-0"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span>Hub</span>
            </button>
            <span className="truncate text-sm font-bold tracking-tight">Principles</span>
          </div>

          <div className="flex shrink-0 items-center gap-1.5">
            <button
              type="button"
              onClick={flipHand}
              aria-label="Toggle Left or Right hand mode"
              title="Switch Left / Right hand arc"
              className="p-btn-secondary inline-flex h-8 items-center gap-1 rounded-lg px-2 text-xs font-semibold"
            >
              <Hand className="h-3.5 w-3.5" />
              <span>{hand === 'left' ? 'L' : 'R'}</span>
            </button>

            <button
              type="button"
              onClick={() => setTheme((t) => (t === 'dark' ? 'light' : 'dark'))}
              aria-label="Toggle Light or Dark theme"
              title="Switch Light / Dark theme"
              className="p-btn-secondary inline-flex h-8 w-8 items-center justify-center rounded-lg"
            >
              {theme === 'dark' ? <Sun className="h-3.5 w-3.5" /> : <Moon className="h-3.5 w-3.5" />}
            </button>

            <button
              type="button"
              onClick={() => copyText('top-agents', defaultAgentsMd, 'Copied AGENTS.md (14 principles)')}
              className="p-btn-secondary inline-flex h-8 items-center gap-1 rounded-lg px-2.5 text-xs font-semibold"
            >
              {copiedKey === 'top-agents' ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
              <span>Copy</span>
            </button>
          </div>
        </div>
      </header>

      {/* Primary Navigation (Bottom Thumb-Zone on Mobile, Inline Sticky on Desktop) */}
      <nav
        aria-label="Principles sections"
        className="ui-bottom-nav"
        onTouchStart={(e) => {
          swipeStartX.current = e.touches[0]?.clientX ?? null;
        }}
        onTouchEnd={(e) => {
          if (swipeStartX.current === null) return;
          const dx = (e.changedTouches[0]?.clientX ?? swipeStartX.current) - swipeStartX.current;
          swipeStartX.current = null;
          if (Math.abs(dx) > 48) flipHand();
        }}
      >
        <div className="mx-auto grid h-full max-w-[960px] grid-cols-4 items-center px-2">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => switchTab(item.id)}
                className={`flex h-full flex-col items-center justify-center gap-0.5 text-[11px] font-semibold transition md:flex-row md:gap-1.5 md:text-xs ${
                  active ? 'text-[var(--p-accent)]' : 'p-muted'
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </div>
      </nav>

      {/* Toast */}
      {toast && (
        <div className="fixed left-1/2 bottom-16 z-50 -translate-x-1/2 md:bottom-6">
          <div className="p-surface rounded-xl px-3.5 py-2 text-xs font-semibold shadow-lg">
            {toast}
          </div>
        </div>
      )}

      {/* Main Content */}
      <main className="p-main mx-auto max-w-[960px] space-y-4 px-3 pt-4">
        {/* TAB 1: CHARTER */}
        {tab === 'charter' && (
          <div className="space-y-4">
            {/* Calm 1-CTA Front Door */}
            <section className="p-surface rounded-2xl p-4 space-y-3">
              <div className="space-y-1">
                <h1 className="text-lg font-bold tracking-tight">AgentMine First-Principles Charter</h1>
                <p className="p-muted text-sm">
                  14 generative axioms distilled from 76 build sessions and benchmarked against top builders. Drop straight into any coding agent or remix your own stack.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => copyText('hero-agents', defaultAgentsMd, 'Copied 14-principle AGENTS.md')}
                  className="p-btn-primary inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-bold"
                >
                  {copiedKey === 'hero-agents' ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
                  <span>{copiedKey === 'hero-agents' ? 'Copied AGENTS.md' : 'Copy AGENTS.md'}</span>
                </button>

                <button
                  type="button"
                  onClick={() => switchTab('remix')}
                  className="p-btn-secondary inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-semibold"
                >
                  <Layers className="h-3.5 w-3.5" />
                  <span>Remix Stack ({activeRemixRules.length})</span>
                </button>

                <a
                  href="/AGENTS.md"
                  target="_blank"
                  rel="noreferrer"
                  className="p-btn-secondary inline-flex items-center gap-1 rounded-xl px-3 py-2 text-xs font-semibold"
                >
                  <span>Raw /AGENTS.md</span>
                  <ExternalLink className="h-3 w-3" />
                </a>
              </div>
            </section>

            {/* Search, Filter & Sort Toolbar */}
            <section className="p-surface rounded-2xl p-3 space-y-2.5">
              <div className="relative">
                <Search className="p-muted pointer-events-none absolute top-2.5 left-3 h-4 w-4" />
                <input
                  type="search"
                  value={charterQuery}
                  onChange={(e) => {
                    setCharterQuery(e.target.value);
                    setCharterPage(1);
                  }}
                  placeholder="Search principles or checks..."
                  className="p-input w-full rounded-xl py-2 pr-3 pl-9 text-sm outline-none"
                />
              </div>

              <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                <select
                  aria-label="Filter by pillar"
                  value={pillarFilter}
                  onChange={(e) => {
                    setPillarFilter(e.target.value as 'all' | PillarId);
                    setCharterPage(1);
                  }}
                  className="p-input rounded-xl px-3 py-2 text-xs font-medium"
                >
                  <option value="all">Pillar: All (14)</option>
                  {(Object.keys(PILLAR_LABELS) as PillarId[]).map((pid) => (
                    <option key={pid} value={pid}>
                      Pillar: {PILLAR_LABELS[pid]}
                    </option>
                  ))}
                </select>

                <select
                  aria-label="Filter by dimension"
                  value={dimensionFilter}
                  onChange={(e) => {
                    setDimensionFilter(e.target.value);
                    setCharterPage(1);
                  }}
                  className="p-input rounded-xl px-3 py-2 text-xs font-medium"
                >
                  <option value="all">Dimension: All (9)</option>
                  {allDimensions.map((dim) => (
                    <option key={dim} value={dim}>
                      {dim}
                    </option>
                  ))}
                </select>

                <select
                  aria-label="Sort principles"
                  value={charterSort}
                  onChange={(e) => {
                    setCharterSort(e.target.value as 'order' | 'pillar' | 'notes');
                    setCharterPage(1);
                  }}
                  className="p-input rounded-xl px-3 py-2 text-xs font-medium"
                >
                  <option value="order">Sort: Charter Order</option>
                  <option value="pillar">Sort: By Pillar</option>
                  <option value="notes">Sort: Most Field Notes</option>
                </select>
              </div>
            </section>

            {/* Paginated Principle Cards (Aligned KV Grid) */}
            <section className="space-y-3">
              {pagedPrinciples.map((p) => {
                const inRemix = remixIds.includes(p.id);
                const noteCount = notesCounts[p.id] || 0;
                return (
                  <article key={p.id} className="p-surface rounded-2xl p-4 space-y-3">
                    <div className="flex items-start justify-between gap-2">
                      <h2 className="text-sm font-bold leading-snug">
                        {p.number}. {p.title}
                      </h2>
                      <span className="p-subtle shrink-0 rounded-md px-2 py-0.5 text-[11px] font-semibold">
                        {p.pillarLabel}
                      </span>
                    </div>

                    <p className="text-sm leading-relaxed">{p.rule}</p>

                    <div className="ag-kv-grid border-t border-[var(--p-border)] pt-2.5">
                      <div className="ag-kv-label">Dimension</div>
                      <div className="ag-kv-val">{p.dimension}</div>

                      <div className="ag-kv-label">Prevents</div>
                      <div className="ag-kv-val p-muted">{p.prevents}</div>

                      <div className="ag-kv-label">Auto Check</div>
                      <div className="ag-kv-val p-muted">{p.automatedCheck}</div>
                    </div>

                    <div className="p-card-actions flex items-center justify-between gap-2 border-t border-[var(--p-border)] pt-2.5">
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() =>
                            copyText(`rule-${p.id}`, `${p.number}. **${p.title}:** ${p.rule}`, `Copied "${p.title}"`)
                          }
                          className="p-btn-secondary inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-semibold"
                        >
                          {copiedKey === `rule-${p.id}` ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                          <span>Copy</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => toggleRemixRule(p.id, p.title)}
                          className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-semibold ${
                            inRemix ? 'p-btn-active' : 'p-btn-secondary'
                          }`}
                        >
                          {inRemix ? <Check className="h-3.5 w-3.5" /> : <Plus className="h-3.5 w-3.5" />}
                          <span>{inRemix ? 'In Remix' : 'Add to Remix'}</span>
                        </button>
                      </div>

                      <button
                        type="button"
                        onClick={() => openNotesForPrinciple(p.id)}
                        className="p-btn-secondary inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-semibold"
                      >
                        <MessageSquare className="h-3.5 w-3.5" />
                        <span>Notes ({noteCount})</span>
                      </button>
                    </div>
                  </article>
                );
              })}

              {pagedPrinciples.length === 0 && (
                <div className="p-surface rounded-2xl p-6 text-center text-sm p-muted">
                  No principles match your current filter.
                </div>
              )}

              {/* Compact 6/pg Pager */}
              <Pager
                page={charterPage}
                totalPages={charterTotalPages}
                totalItems={filteredPrinciples.length}
                onChange={setCharterPage}
              />
            </section>
          </div>
        )}

        {/* TAB 2: BUILDERS BENCHMARK */}
        {tab === 'builders' && (
          <div className="space-y-4">
            <section className="p-surface rounded-2xl p-4 space-y-2">
              <h1 className="text-lg font-bold tracking-tight">Builder Playbooks & Benchmark</h1>
              <p className="p-muted text-sm">
                Compare recognized builders side-by-side to spot blind spots, adopt proven heuristics, and remix principles into your own stack.
              </p>
              <div className="relative pt-1">
                <Search className="p-muted pointer-events-none absolute top-3.5 left-3 h-4 w-4" />
                <input
                  type="search"
                  value={builderQuery}
                  onChange={(e) => {
                    setBuilderQuery(e.target.value);
                    setBuilderPage(1);
                  }}
                  placeholder="Search builders or playbooks..."
                  className="p-input w-full rounded-xl py-2 pr-3 pl-9 text-sm outline-none"
                />
              </div>
            </section>

            <section className="space-y-3">
              {pagedBuilders.map((b) => {
                const isExpanded = expandedBuilder === b.id;
                return (
                  <article key={b.id} className="p-surface rounded-2xl p-4 space-y-3">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <h2 className="text-sm font-bold">{b.name}</h2>
                        <p className="p-muted text-xs">{b.role}</p>
                      </div>
                      <span className="p-subtle shrink-0 rounded-md px-2 py-0.5 text-[11px] font-semibold">
                        {b.rules.length} rules
                      </span>
                    </div>

                    <div className="ag-kv-grid border-t border-[var(--p-border)] pt-2.5">
                      <div className="ag-kv-label">Focus</div>
                      <div className="ag-kv-val">{b.focus}</div>

                      <div className="ag-kv-label">Adopted</div>
                      <div className="ag-kv-val p-muted">{b.adopted}</div>

                      <div className="ag-kv-label">Difference</div>
                      <div className="ag-kv-val p-muted">{b.difference}</div>
                    </div>

                    {isExpanded && (
                      <div className="space-y-2 border-t border-[var(--p-border)] pt-2.5">
                        {b.rules.map((r) => {
                          const selected = remixIds.includes(r.id);
                          return (
                            <div key={r.id} className="p-subtle rounded-xl p-3 space-y-1.5">
                              <div className="flex items-center justify-between gap-2">
                                <span className="text-xs font-bold">{r.title}</span>
                                <button
                                  type="button"
                                  onClick={() => toggleRemixRule(r.id, r.title)}
                                  className={`shrink-0 rounded-lg px-2 py-1 text-[11px] font-semibold ${
                                    selected ? 'p-btn-active' : 'p-btn-secondary'
                                  }`}
                                >
                                  {selected ? 'In Remix' : '+ Remix'}
                                </button>
                              </div>
                              <p className="p-muted text-xs leading-relaxed">{r.rule}</p>
                            </div>
                          );
                        })}
                      </div>
                    )}

                    <div className="p-card-actions flex items-center justify-between gap-2 border-t border-[var(--p-border)] pt-2.5">
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => addBuilderPack(b.id)}
                          className="p-btn-primary inline-flex items-center gap-1 rounded-lg px-3 py-1.5 text-xs font-bold"
                        >
                          <Plus className="h-3.5 w-3.5" />
                          <span>Add Pack to Remix</span>
                        </button>
                      </div>

                      <button
                        type="button"
                        onClick={() => setExpandedBuilder(isExpanded ? null : b.id)}
                        className="p-btn-secondary inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-semibold"
                      >
                        <SlidersHorizontal className="h-3.5 w-3.5" />
                        <span>{isExpanded ? 'Hide Rules' : 'Inspect Rules'}</span>
                      </button>
                    </div>
                  </article>
                );
              })}

              <Pager
                page={builderPage}
                totalPages={builderTotalPages}
                totalItems={filteredBuilders.length}
                onChange={setBuilderPage}
              />
            </section>
          </div>
        )}

        {/* TAB 3: REMIX STACK & EXPORTER */}
        {tab === 'remix' && (
          <div className="space-y-4">
            <section className="p-surface rounded-2xl p-4 space-y-3">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h1 className="text-lg font-bold tracking-tight">Remix Your Stack</h1>
                  <p className="p-muted text-sm">
                    Combine principles from AgentMine and recognized builders, add custom axioms, and export a lean agent pack.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setRemixIds(DEFAULT_REMIX_IDS);
                    setCustomRules([]);
                    setRemixTitle('AgentMine Engineering & Product Principles');
                    setRemixPage(1);
                    notify('Reset Remix stack to 14 AgentMine principles');
                  }}
                  className="p-btn-secondary inline-flex shrink-0 items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-semibold"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  <span>Reset</span>
                </button>
              </div>

              <input
                type="text"
                value={remixTitle}
                onChange={(e) => setRemixTitle(e.target.value)}
                placeholder="Name your principles stack..."
                className="p-input w-full rounded-xl px-3 py-2 text-sm font-medium outline-none"
              />

              {/* Context Budget Readout (Aligned KV Grid) */}
              <div className="p-subtle rounded-xl p-3">
                <div className="ag-kv-grid">
                  <div className="ag-kv-label">Selected</div>
                  <div className="ag-kv-val font-semibold">{activeRemixRules.length} principles</div>

                  <div className="ag-kv-label">Size</div>
                  <div className="ag-kv-val">{exportLines} lines (~{exportTokens} tokens)</div>

                  <div className="ag-kv-label">Context Fit</div>
                  <div
                    className="ag-kv-val font-semibold"
                    style={{ color: exportTokens <= 1800 ? 'var(--p-accent)' : 'var(--p-warn)' }}
                  >
                    {exportTokens <= 1800 ? 'Lean (low token tax)' : 'Large (consider trimming)'}
                  </div>
                </div>
              </div>

              {/* Export Controls */}
              <div className="flex flex-wrap items-center gap-2">
                <div className="inline-flex rounded-xl border border-[var(--p-border-strong)] p-0.5">
                  <button
                    type="button"
                    onClick={() => setExportFormat('agents')}
                    className={`rounded-lg px-3 py-1.5 text-xs font-bold ${
                      exportFormat === 'agents' ? 'p-btn-primary' : 'p-muted'
                    }`}
                  >
                    AGENTS.md
                  </button>
                  <button
                    type="button"
                    onClick={() => setExportFormat('skill')}
                    className={`rounded-lg px-3 py-1.5 text-xs font-bold ${
                      exportFormat === 'skill' ? 'p-btn-primary' : 'p-muted'
                    }`}
                  >
                    SKILL.md
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() =>
                    copyText(
                      'remix-export',
                      exportOutput,
                      `Copied ${exportFormat === 'agents' ? 'AGENTS.md' : 'SKILL.md'}`,
                    )
                  }
                  className="p-btn-primary inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-bold"
                >
                  {copiedKey === 'remix-export' ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                  <span>Copy Output</span>
                </button>

                <button
                  type="button"
                  onClick={handleDownloadExport}
                  className="p-btn-secondary inline-flex items-center gap-1 rounded-xl px-3 py-2 text-xs font-semibold"
                >
                  <Download className="h-3.5 w-3.5" />
                  <span>Download</span>
                </button>

                <button
                  type="button"
                  onClick={handleShareRemix}
                  className="p-btn-secondary inline-flex items-center gap-1 rounded-xl px-3 py-2 text-xs font-semibold"
                >
                  <Share2 className="h-3.5 w-3.5" />
                  <span>Share Link</span>
                </button>
              </div>
            </section>

            {/* Add Custom Principle (2-Field Calm Form) */}
            <section className="p-surface rounded-2xl p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-sm font-bold">Included Principles ({activeRemixRules.length})</h2>
                <button
                  type="button"
                  onClick={() => setShowAddCustom((v) => !v)}
                  className="p-btn-secondary inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-semibold"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>{showAddCustom ? 'Close' : 'Add Custom'}</span>
                </button>
              </div>

              {showAddCustom && (
                <form onSubmit={handleAddCustomRule} className="p-subtle space-y-2.5 rounded-xl p-3">
                  <input
                    type="text"
                    value={customTitle}
                    onChange={(e) => setCustomTitle(e.target.value)}
                    placeholder="Principle title (e.g., Zero Hardcoded Secrets)"
                    className="p-input w-full rounded-lg px-3 py-2 text-xs"
                  />
                  <textarea
                    rows={2}
                    value={customRuleText}
                    onChange={(e) => setCustomRuleText(e.target.value)}
                    placeholder="Write the exact rule an AI agent should derive decisions from..."
                    className="p-input w-full rounded-lg px-3 py-2 text-xs"
                  />
                  <button
                    type="submit"
                    className="p-btn-primary inline-flex items-center gap-1 rounded-lg px-3 py-1.5 text-xs font-bold"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    <span>Add to Stack</span>
                  </button>
                </form>
              )}

              <div className="space-y-2">
                {pagedRemix.map((item) => (
                  <div key={item.id} className="p-subtle flex items-start justify-between gap-2 rounded-xl p-3">
                    <div className="min-w-0 space-y-0.5">
                      <div className="text-xs font-bold">{item.title}</div>
                      <div className="p-muted text-[11px]">Source: {item.source}</div>
                      <p className="p-muted text-xs leading-relaxed">{item.rule}</p>
                    </div>
                    <button
                      type="button"
                      aria-label={`Remove ${item.title}`}
                      onClick={() => {
                        if (item.id.startsWith('custom_')) {
                          setCustomRules((prev) => prev.filter((r) => r.id !== item.id));
                        } else {
                          setRemixIds((prev) => prev.filter((id) => id !== item.id));
                        }
                        notify(`Removed "${item.title}"`);
                      }}
                      className="p-btn-secondary shrink-0 rounded-lg p-1.5 text-[var(--p-danger)]"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
              </div>

              <Pager
                page={remixPage}
                totalPages={remixTotalPages}
                totalItems={activeRemixRules.length}
                onChange={setRemixPage}
              />
            </section>

            {/* Live Markdown Preview */}
            <section className="p-surface rounded-2xl p-4 space-y-2">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-bold">
                  Preview ({exportFormat === 'agents' ? 'AGENTS.md' : 'SKILL.md'})
                </h2>
                <span className="p-muted text-xs">{exportLines} lines</span>
              </div>
              <pre className="p-subtle max-h-80 overflow-auto rounded-xl p-3 font-mono text-xs leading-relaxed whitespace-pre-wrap break-words">
                {exportOutput}
              </pre>
            </section>
          </div>
        )}

        {/* TAB 4: FIELD NOTES (LIVE D1 + AGENT API) */}
        {tab === 'notes' && (
          <div className="space-y-4">
            <section className="p-surface rounded-2xl p-4 space-y-3">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h1 className="text-lg font-bold tracking-tight">Field Notes & Experiences</h1>
                  <p className="p-muted text-sm">
                    Real outcomes, caveats, and edge cases logged by builders applying these principles in production.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setShowNoteForm((v) => !v)}
                  className="p-btn-primary inline-flex shrink-0 items-center gap-1 rounded-xl px-3 py-2 text-xs font-bold"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>{showNoteForm ? 'Close' : 'Log Note'}</span>
                </button>
              </div>

              {showNoteForm && (
                <form onSubmit={handleSubmitNote} className="p-subtle space-y-2.5 rounded-xl p-3">
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    <select
                      aria-label="Choose principle"
                      value={newNotePrinciple}
                      onChange={(e) => setNewNotePrinciple(e.target.value)}
                      className="p-input rounded-lg px-3 py-2 text-xs font-medium"
                    >
                      {AGENTMINE_PRINCIPLES.map((p) => (
                        <option key={p.id} value={p.id}>
                          #{p.number} {p.title}
                        </option>
                      ))}
                    </select>

                    <select
                      aria-label="Choose outcome"
                      value={newNoteOutcome}
                      onChange={(e) => setNewNoteOutcome(e.target.value as FieldNoteOutcome)}
                      className="p-input rounded-lg px-3 py-2 text-xs font-medium"
                    >
                      <option value="worked">Outcome: Worked</option>
                      <option value="caveat">Outcome: Caveat</option>
                      <option value="edge-case">Outcome: Edge Case</option>
                    </select>
                  </div>

                  <textarea
                    rows={3}
                    value={newNoteText}
                    onChange={(e) => setNewNoteText(e.target.value)}
                    placeholder="What happened when you applied this principle in a real app?"
                    className="p-input w-full rounded-lg px-3 py-2 text-xs"
                  />

                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <input
                      type="text"
                      value={newNoteAuthor}
                      onChange={(e) => setNewNoteAuthor(e.target.value)}
                      placeholder="Your name or handle (optional)"
                      className="p-input flex-1 rounded-lg px-3 py-1.5 text-xs"
                    />
                    <button
                      type="submit"
                      disabled={submittingNote}
                      className="p-btn-primary inline-flex items-center gap-1 rounded-lg px-3.5 py-1.5 text-xs font-bold disabled:opacity-50"
                    >
                      <span>{submittingNote ? 'Saving...' : 'Save Field Note'}</span>
                    </button>
                  </div>
                </form>
              )}

              {/* Filters */}
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                <input
                  type="search"
                  value={notesQuery}
                  onChange={(e) => {
                    setNotesQuery(e.target.value);
                    setNotesPage(1);
                  }}
                  placeholder="Search field notes..."
                  className="p-input rounded-xl px-3 py-2 text-xs"
                />

                <select
                  aria-label="Filter notes by principle"
                  value={notesPrinciple}
                  onChange={(e) => {
                    setNotesPrinciple(e.target.value);
                    setNotesPage(1);
                  }}
                  className="p-input rounded-xl px-3 py-2 text-xs font-medium"
                >
                  <option value="all">Principle: All</option>
                  {AGENTMINE_PRINCIPLES.map((p) => (
                    <option key={p.id} value={p.id}>
                      #{p.number} {p.title}
                    </option>
                  ))}
                </select>

                <select
                  aria-label="Filter notes by outcome"
                  value={notesOutcome}
                  onChange={(e) => {
                    setNotesOutcome(e.target.value as 'all' | FieldNoteOutcome);
                    setNotesPage(1);
                  }}
                  className="p-input rounded-xl px-3 py-2 text-xs font-medium"
                >
                  <option value="all">Outcome: All</option>
                  <option value="worked">Worked</option>
                  <option value="caveat">Caveat</option>
                  <option value="edge-case">Edge Case</option>
                </select>
              </div>
            </section>

            {/* Notes List */}
            <section className="space-y-3">
              {notesLoading && (
                <div className="p-surface rounded-2xl p-4 text-xs p-muted">Loading field notes...</div>
              )}

              {!notesLoading &&
                notes.map((n) => {
                  const refRule = catalogById.get(n.principleId);
                  return (
                    <article key={n.id} className="p-surface rounded-2xl p-4 space-y-2.5">
                      <div className="flex items-start justify-between gap-2">
                        <h2 className="text-sm font-bold">{refRule ? refRule.title : n.principleId}</h2>
                        <span className="p-subtle shrink-0 rounded-md px-2 py-0.5 text-[11px] font-semibold">
                          {outcomeLabel(n.outcome)}
                        </span>
                      </div>

                      <p className="text-sm leading-relaxed">{n.note}</p>

                      <div className="ag-kv-grid border-t border-[var(--p-border)] pt-2">
                        <div className="ag-kv-label">Author</div>
                        <div className="ag-kv-val p-muted">{n.author}</div>

                        <div className="ag-kv-label">Context</div>
                        <div className="ag-kv-val p-muted">{n.context}</div>

                        <div className="ag-kv-label">Logged</div>
                        <div className="ag-kv-val p-muted">{n.createdAt.slice(0, 10)}</div>
                      </div>
                    </article>
                  );
                })}

              {!notesLoading && notes.length === 0 && (
                <div className="p-surface rounded-2xl p-6 text-center text-sm p-muted">
                  No field notes match this filter yet.
                </div>
              )}

              <Pager
                page={notesPage}
                totalPages={notesTotalPages}
                totalItems={notesTotal}
                onChange={setNotesPage}
              />

              {/* Agent-Native API Card */}
              <div className="p-subtle rounded-2xl p-3">
                <div className="ag-kv-grid">
                  <div className="ag-kv-label">Agent Pack</div>
                  <div className="ag-kv-val font-mono text-xs">GET /AGENTS.md</div>

                  <div className="ag-kv-label">Catalog API</div>
                  <div className="ag-kv-val font-mono text-xs">GET /api/principles</div>

                  <div className="ag-kv-label">Notes API</div>
                  <div className="ag-kv-val font-mono text-xs">GET / POST /api/principles/notes</div>
                </div>
              </div>
            </section>
          </div>
        )}
      </main>
    </div>
  );
}

function Pager({
  page,
  totalPages,
  totalItems,
  onChange,
}: {
  page: number;
  totalPages: number;
  totalItems: number;
  onChange: (next: number) => void;
}) {
  return (
    <div className="p-surface flex items-center justify-between gap-2 rounded-xl px-3 py-2 text-xs">
      <span className="p-muted">
        Page {page} of {totalPages} ({totalItems} total)
      </span>
      <div className="flex items-center gap-1.5">
        <button
          type="button"
          disabled={page <= 1}
          onClick={() => onChange(Math.max(1, page - 1))}
          className="p-btn-secondary inline-flex h-7 items-center gap-0.5 rounded-lg px-2 font-semibold disabled:opacity-40"
        >
          <ChevronLeft className="h-3.5 w-3.5" />
          <span>Prev</span>
        </button>
        <button
          type="button"
          disabled={page >= totalPages}
          onClick={() => onChange(Math.min(totalPages, page + 1))}
          className="p-btn-secondary inline-flex h-7 items-center gap-0.5 rounded-lg px-2 font-semibold disabled:opacity-40"
        >
          <span>Next</span>
          <ChevronRight className="h-3.5 w-3.5" />
        </button>
      </div>
    </div>
  );
}
