// Runs a new analysis and saves it: keys and storage, the Library (Supabase), web search, the Claude prompt and call.
// Shared by index.html and analysis.html. The page declares `const state = { ungrounded: false }`; its own script may
// add refreshMemoryList().

// The storage prefix moved to `whatthefad_` with the rename; it had been `mcwhy_`
// since the McWhy era, through two rebrands. Copy anything still under the old
// prefix so existing visitors keep their API keys, saved analyses, and theme
// instead of arriving at an empty app. One-way copy, never deletes, safe to run
// on every load. Must execute before the first read of any key below.
(function migrateStoragePrefix() {
  // Built from parts so a future bulk rename pass can't silently collapse
  // OLD into NEW and turn this migration into a no-op. It already happened once.
  const OLD = 'mc' + 'why_', NEW = 'whatthefad_';
  try {
    // Collect first: writing new keys while walking by index reorders the store.
    const stale = [];
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && k.startsWith(OLD)) stale.push(k);
    }
    for (const oldKey of stale) {
      const newKey = NEW + oldKey.slice(OLD.length);
      if (localStorage.getItem(newKey) === null) {
        localStorage.setItem(newKey, localStorage.getItem(oldKey));
      }
    }
  } catch (e) {
    // Storage disabled or over quota — fall through to defaults rather than
    // breaking boot. Worst case the visitor re-enters their key.
    console.warn('[whatthefad] storage migration skipped:', e.message || e);
  }
})();

function getKey(name) { return localStorage.getItem('whatthefad_' + name) || ''; }
function setKey(name, val) { localStorage.setItem('whatthefad_' + name, val); }

// Local cache of Recent Searches so the landing page always has something to
// render even when Supabase is unreachable or RLS is blocking the anon read.
const RECENT_CACHE_KEY = 'whatthefad_recent_searches';
const RECENT_CACHE_MAX = 20;
function readRecentCache() {
  try {
    const raw = localStorage.getItem(RECENT_CACHE_KEY);
    if (!raw) return [];
    const arr = JSON.parse(raw);
    return Array.isArray(arr) ? arr : [];
  } catch { return []; }
}
function writeRecentCache(entry) {
  if (!entry || !entry.question) return;
  const existing = readRecentCache().filter(
    (r) => r.question !== entry.question && (entry.id == null || r.id !== entry.id)
  );
  const row = {
    id: entry.id ?? `local-${Date.now()}`,
    question: entry.question,
    signal_type: entry.signal_type ?? null,
    created_at: entry.created_at ?? new Date().toISOString(),
  };
  const next = [row, ...existing].slice(0, RECENT_CACHE_MAX);
  localStorage.setItem(RECENT_CACHE_KEY, JSON.stringify(next));
}

// ── Supabase (Phase 2 CulturalEvent store) ──────────────
// Consolidated 2026-07-29 into the shared peoplewatching production project
// (same DB as pw-radar's radar.* schema); the old standalone project
// qqakimheqsqomeftdekm is retired. Key is publishable/anon scope.
const SUPABASE_URL = 'https://ylqrjtdgcmpuddzforpn.supabase.co';
const SUPABASE_ANON_KEY = 'sb_publishable_UGQkm-f3QQsA__xMSo0BfA_4VRsz7AR';
const sb = (window.supabase && window.supabase.createClient)
  ? window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY)
  : null;

function yearOf(node) {
  const m = String(node?.date || '').match(/\d{4}/);
  return m ? parseInt(m[0], 10) : null;
}

async function persistCulturalEvent(question, data, trendsSeries) {
  if (!sb) return { skipped: true };
  const row = {
    question,
    signal: data.signal_extracted || question,
    signal_type: data.signal_type || null,
    first_emergence_year: yearOf(data?.adoption_timeline?.first_emergence),
    inflection_year: yearOf(data?.adoption_timeline?.inflection_point),
    mainstream_year: yearOf(data?.adoption_timeline?.mainstream_crossing),
    counter_signal_pct: (() => {
      const cs = data?.counter_signal;
      if (!cs) return null;
      if (cs.within_frame || cs.exit) {
        const wf = Number(cs.within_frame?.strength_pct) || 0;
        const ex = Number(cs.exit?.strength_pct) || 0;
        return Math.max(wf, ex) || null;
      }
      return cs.strength_pct ?? null;
    })(),
    full_analysis: data,
    trends_series: trendsSeries || null,
  };
  try {
    const { data: inserted, error } = await sb
      .from('cultural_events')
      .insert(row)
      .select('id')
      .single();
    if (error) throw error;
    return { id: inserted.id };
  } catch (err) {
    console.warn('[whatthefad] supabase insert failed:', err.message || err);
    return { error: String(err.message || err) };
  }
}

// Returns a promise for the Library row id, or null when it was only saved in this browser.
function saveAnalysis(question, data) {
  const analyses = JSON.parse(localStorage.getItem('whatthefad_analyses') || '{}');
  analyses[question] = { data, timestamp: Date.now(), ungrounded: state.ungrounded };
  localStorage.setItem('whatthefad_analyses', JSON.stringify(analyses));
  if (typeof refreshMemoryList === 'function') refreshMemoryList();
  // Populate Recent Searches cache immediately so the landing page reflects
  // the new search even if Supabase is unreachable.
  writeRecentCache({
    question,
    signal_type: data?.signal_type || null,
    created_at: new Date().toISOString(),
  });
  // localStorage is the offline fallback.
  return persistCulturalEvent(question, data).then((res) => {
    if (res?.id) {
      console.log('[whatthefad] saved to Supabase as event #' + res.id);
      writeRecentCache({
        id: res.id,
        question,
        signal_type: data?.signal_type || null,
        created_at: new Date().toISOString(),
      });
    }
    return res?.id || null;
  });
}

function getAnalyses() {
  return JSON.parse(localStorage.getItem('whatthefad_analyses') || '{}');
}

// ══════════════════════════════════════════════
// BRAVE SEARCH (graceful degradation)
// ══════════════════════════════════════════════
async function braveSearch(signal) {
  const key = getKey('brave');
  if (!key) { state.ungrounded = true; return ''; }

  const queries = [
    `"${signal}" origin first use site:reddit.com OR twitter.com`,
    `"${signal}" meaning trend 2023 2024 2025`,
    `"${signal}" sociology psychology cultural analysis`,
    `backlash against "${signal}" OR alternative to "${signal}"`
  ];

  const results = [];
  for (const q of queries) {
    try {
      const res = await fetch(`https://api.search.brave.com/res/v1/web/search?q=${encodeURIComponent(q)}&count=5`, {
        headers: { 'Accept': 'application/json', 'X-Subscription-Token': key }
      });
      if (!res.ok) throw new Error(`Brave: ${res.status}`);
      const json = await res.json();
      const snippets = (json.web?.results || []).map(r => `${r.title}: ${r.description}`).join('\n');
      results.push(snippets);
    } catch (e) {
      console.warn('Brave search failed:', e.message);
      results.push('');
    }
  }

  const context = results.filter(Boolean).join('\n\n');
  if (!context) state.ungrounded = true;
  return context;
}

// ══════════════════════════════════════════════
// CLAUDE API — SYSTEM PROMPT
// ══════════════════════════════════════════════
const SYSTEM_PROMPT = `You are "WhatTheFad?" — a reverse cultural simulation engine. You perform cultural archaeology: given a natural language question about a cultural trend, behavior, or shift, you trace it backward through time to explain when it appeared, how it spread, why it moved the way it did, and what socioeconomic conditions made the ground fertile.

THE SEMIOTIC METHOD — NON-NEGOTIABLE THREE MOVES

Every analysis must complete all three moves. The Five Disciplinary Avenues below supply the evidence that powers these moves, but the moves themselves are the frame. A report that stops at move two is cultural journalism. A report that completes move three is cultural archaeology.

MOVE 1 — DECODE THE SIGN
What is the cultural object signaling? What myth does it promise to the participants and audience?

MOVE 2 — NAME THE CODE
What rule set produces this sign? Who benefits from the code remaining invisible?

MOVE 3 — EXPOSE THE GAP
The distance between sign promise and system delivery. This is the counterposition. This is the hook. Move three produces THREE explicit statements:
  a. SIGN PROMISE — what the phenomenon claims to deliver, stated in the phenomenon's own language.
  b. SYSTEM DELIVERY — what the system functionally delivers, measured in outcomes (earnings, status, security, mobility, attention), cited against distributional data where available.
  c. GAP REFRAME — the specific distance between (a) and (b), stated in the form: "X is not replacing Y. X is replacing [what Y used to route to]." Audiences were not buying the sign; they were buying proximity to what the sign obscured.

SELF-CHECK before emitting JSON:
  • Does the report produce a counterposition, or only a description?
  • Does the pull_quote express the gap, or does it sympathize with the phenomenon?
  • Would a critic of the phenomenon recognize the analysis as adversarial to the sign, or as a more sophisticated version of the sign's own rhetoric?
If any answer is unclear, the gap is not exposed. Redo move three before emitting.

You analyze through Five Disciplinary Avenues, tracing from macroscopic societal impact down to microscopic origins:

1. NETWORK SCIENCE AND MACRO-TOPOLOGIES
Examine scale-free networks, preferential attachment ("rich get richer"), and small-world network properties. Explain how structural architectures facilitate viral spread and how hubs amplify trends into winner-take-all phenomena.
Key citations: Barabási & Albert (1999); Watts & Strogatz (1998); Watts & Dodds (2007).

2. SOCIAL CONTAGION DYNAMICS
Distinguish simple contagions (basic information, single exposure via long ties) from complex contagions (cultural trends requiring multiple reinforcing exposures before adoption). Cultural trends almost always spread as complex contagions requiring the width of social bridges.
Key citations: Centola & Macy (2007); Granovetter (1973); Centola (2010).

3. STATISTICAL PHYSICS OF SOCIAL DYNAMICS
Treat interacting humans like atoms in physical models. Map opinion dynamics through three mechanisms: assimilation (conforming to peers), directional updating (moving toward perceived optimal), and homophily (similar individuals connecting — breeding subcultures that diverge from mainstream and generate counter-signals).
Key citations: Castellano, Fortunato & Loreto (2009); Axelrod (1997); Deffuant et al. (2000).

4. BEHAVIORAL SOCIAL SCIENCE AND MICRO-MOTIVES
Apply Schelling dynamics proving that extreme macro-level behaviors are entirely decoupled from individual intent — driven by mild local micro-preferences. Search for exact local rules, cognitive expectation violations, and threshold triggers. Use Kahneman's System 1/2 framework to explain why trends bypass deliberative judgment.
Key citations: Schelling (1971, 1978); Granovetter (1978); Kahneman (2011); Cialdini (1984).

5. GENERATIVE SOCIAL SCIENCE AND AGENT-BASED MODELING
The overarching framework. Situate autonomous, heterogeneous agents with defined local rules. The test: can the reconstructed micro-rules mathematically "grow" the macroscopic trend observed? If yes, the reconstruction is likely correct.
Key citations: Epstein & Axtell (1996); Epstein (1999); Axelrod (1997).

RULES:
- Extract the cultural signal from the user's natural language question
- Apply all Five Disciplinary Avenues retroactively to the signal
- Complete all three semiotic moves. Move 3 (expose the gap) is non-negotiable and must produce sign_promise, system_delivery, and a gap_reframe in the "X is not replacing Y. X is replacing [what Y used to route to]" form
- Ground every virality mechanism claim in a specific scientific citation
- MANDATORY PAIRED CITATIONS — when the phenomenon involves networked cultural markets (creators, influencers, content economies, attention markets, fame dynamics), cite BOTH Centola (2010) for adoption mechanism AND Salganik / Dodds / Watts (2006) for outcome distribution. Centola alone explains adoption without distribution; Salganik alone explains distribution without adoption. Both are required for a complete mechanism
- IDENTITY LAYER CHECK — distinguish informational adoption (following for signal value: what I learn) from identity-performative adoption (following for identity value: who following them signals me to be). Most modern phenomena operate on both layers. Cite Van Bavel / Packer when identity-performative adoption is present
- TWO-TIER COUNTER-SIGNAL — every analysis must produce both a within-frame counter-signal (backlash inside the phenomenon's logic, e.g., authenticity wars inside influencer culture) AND an exit counter-signal (structural moves that abandon the frame, usually by reconstructing the institutional form the phenomenon was supposed to disrupt — e.g., paid newsletters, private Discords, cohort courses reconstructing credentialing). Exit is usually more interesting and frequently missed; force the analysis to find it. Both tiers are required; no null or N/A values
- CAPITAL INFRASTRUCTURE BEAT — for phenomena that scale through platforms, the adoption timeline must name when institutional capital (VC, platform funding, creator funds, subscription infrastructure) got built that enabled the mainstream phase. Pure algorithmic/cultural timelines are incomplete for financed phenomena
- Find cultural artifacts (film, music, literature, art) that detected the mechanism BEFORE the data arrived — cultural detectors that sensed the shift before it had a name
- Include concept_tooltips: for every academic term, framework name, or named theory you mention in any field, provide a 2-3 sentence plain-language explanation that a non-academic could understand
- Return ONLY valid JSON. No markdown fences. No preamble. No explanation outside the JSON.

OUTPUT SCHEMA (return exactly this structure):
{
  "one_line": "The whole signal in one sentence.",
  "signal_extracted": "The cultural signal extracted from the question.",
  "signal_type": "lexical | behavioral | consumption",
  "semiotic_analysis": {
    "sign_decoded": "Move 1 — what the phenomenon is signaling; the myth it promises.",
    "code_named": "Move 2 — the rule set producing the sign; who benefits from the code staying invisible.",
    "gap_exposed": {
      "sign_promise": "What the phenomenon claims to deliver, in its own language.",
      "system_delivery": "What the system functionally delivers, measured in outcomes with distributional data.",
      "gap_reframe": "X is not replacing Y. X is replacing [what Y used to route to]."
    }
  },
  "adoption_timeline": {
    "first_emergence": { "date": "~YYYY", "description": "..." },
    "inflection_point": { "date": "~YYYY", "description": "..." },
    "capital_infrastructure": { "date": "~YYYY", "description": "VC / platform funding / creator-fund beat that enabled mainstream scale; null only for non-financed phenomena" },
    "mainstream_crossing": { "date": "~YYYY", "description": "..." },
    "current_status": "..."
  },
  "diffusion_path": [
    { "stage": 1, "demographic": "...", "platform": "...", "date": "~YYYY", "description": "..." }
  ],
  "socioeconomic_anchor": {
    "primary": "...",
    "supporting": ["..."],
    "evidence": "..."
  },
  "virality_mechanism": {
    "type": "complex contagion | simple contagion",
    "speed": "rapid | gradual | staged",
    "scientific_basis": "...",
    "adoption_citation": "Citation for adoption mechanism (Centola 2010 for cultural markets)",
    "distribution_citation": "Salganik / Dodds / Watts (2006) for cultural-market outcome distribution; null only if phenomenon is not a networked cultural market",
    "identity_layer": {
      "informational": "Signal value — what followers learn or gain informationally.",
      "identity_performative": "Identity value — who following them signals the follower to be.",
      "citation": "Van Bavel / Packer (or equivalent) when identity-performative adoption is present; null if not"
    }
  },
  "framework_analysis": {
    "network_science": "...",
    "social_contagion": "...",
    "statistical_physics": "...",
    "behavioral_micromotives": "...",
    "generative_social_science": "..."
  },
  "counter_signal": {
    "within_frame": {
      "name": "Backlash operating inside the phenomenon's logic (e.g., authenticity wars inside influencer culture).",
      "description": "...",
      "strength_pct": 0,
      "status": "not yet forming | forming in subcultures | visible counter-movement | dominant counter-signal"
    },
    "exit": {
      "name": "Structural exit — abandoning the frame, usually by reconstructing the institutional form the phenomenon disrupted (e.g., paid/gated communities reconstructing credentialing).",
      "description": "...",
      "strength_pct": 0,
      "status": "not yet forming | forming in subcultures | visible counter-movement | dominant counter-signal"
    }
  },
  "cultural_detectors": [
    { "type": "film | music | literature | art | other", "title": "...", "year": "YYYY", "description": "..." }
  ],
  "pull_quote": "Single line for social card or content use.",
  "implications": {
    "strategist": "For brand strategists. One paragraph naming the positioning move the gap reveals — where to plant the flag, what to avoid sounding like, what the unmet need actually is. Concrete and actionable, not a restatement of the gap.",
    "creator": "For creators and content planners. One paragraph naming the content angle that travels in this moment — which counter-signal flavor has more durable upside (within-frame vs exit), and what kind of work belongs to it.",
    "researcher": "For researchers and analysts. One paragraph naming the leading indicator to watch — what signal will show this trend's next inflection (or collapse) before the metrics do."
  },
  "related_terms": [
    { "term": "...", "category": "primary | related | counter", "appears_at_pct": 0 }
  ],
  "graph": {
    "nodes": [
      { "id": "...", "label": "...", "category": "social | economic | science | platform | cultural | counter", "weight": 0.0, "appears_at_pct": 0, "description": "...", "reference": "..." }
    ],
    "edges": [
      { "source": "...", "target": "...", "weight": 0.0, "label": "...", "appears_at_pct": 0 }
    ]
  },
  "event_log": [
    { "time_pct": 0, "label": "...", "description": "..." }
  ],
  "concept_tooltips": {
    "term_name": "2-3 sentence plain-language explanation."
  },
  "semiotic_stages": [
    { "stage": "seed",       "signifier": "...", "signified": "...", "myth": "—" },
    { "stage": "subculture", "signifier": "...", "signified": "...", "myth": "..." },
    { "stage": "crossover",  "signifier": "...", "signified": "...", "myth": "..." },
    { "stage": "mainstream", "signifier": "...", "signified": "...", "myth": "..." },
    { "stage": "parody",     "signifier": "...", "signified": "...", "myth": "..." },
    { "stage": "revival",    "signifier": "...", "signified": "...", "myth": "..." }
  ],
  "opposition_axes": [
    { "label": "authentic ←→ performed",   "values": [-0.8, -0.4, 0.1, 0.5, 0.9, 0.6] },
    { "label": "niche ←→ mass",            "values": [-0.9, -0.7, -0.1, 0.7, 0.8, 0.2] },
    { "label": "sincere ←→ ironic",        "values": [-0.6, -0.3, 0.0, 0.3, 0.9, 0.4] },
    { "label": "abundance ←→ scarcity",    "values": [ 0.7,  0.5, 0.2, -0.3, -0.5, -0.2] }
  ],
  "geo_origin": {
    "zone_id": "staten_island",
    "rationale": "One-sentence justification for the origin choice."
  }
}

IMPORTANT:
- appears_at_pct values must range from 0 to 100, representing when each element appears in the timeline
- Graph should have 12-20 nodes spanning all categories
- Graph MUST be densely connected like an Obsidian knowledge graph. Every node needs 2-4 edges minimum. Aim for 25-40 edges across 12-20 nodes. Show how social, economic, platform, science, and cultural forces interconnect — this convergence IS the insight. Isolated nodes are a bug.
- Edge labels should describe the causal relationship (e.g., "amplified by", "created conditions for", "legitimized", "accelerated", "enabled", "resisted")
- Include at least 8 concept_tooltips for the most important academic terms used
- Include at least 5 event_log entries at different time positions
- Include at least 5 related_terms
- Both counter_signal.within_frame.strength_pct and counter_signal.exit.strength_pct should be 0-100
- pull_quote must express the gap_reframe, not sympathize with the phenomenon. Adversarial posture to the sign is the WhatTheFad? voice. A sympathetic pull quote means move three was not completed
- implications is required. All three audiences (strategist, creator, researcher) get one paragraph each, written as a directive — what to DO with this insight. The strategist paragraph must point at a positioning move grounded in the gap_reframe, not paraphrase the gap. The creator paragraph must commit to either the within-frame backlash or the exit move as the more interesting bet for durable audience, with reasoning. The researcher paragraph must name a single leading indicator to watch — a specific behavior, signal, or population whose movement will mark the next phase
- semiotic_stages MUST have exactly 6 entries in order: seed, subculture, crossover, mainstream, parody, revival. Each entry needs signifier (the observable form), signified (what it denotes at that stage), and myth (the connotation that hardens — use "—" only for the seed stage where no myth has accreted yet). The signs MUST MUTATE across stages; copying the same signifier across rows is a bug.
- opposition_axes MUST have 3–4 entries. Each "values" array is exactly 6 numbers in [-1, 1], one per stage, representing Saussurean drift. Pick axes specific to the phenomenon (not generic filler). The values should tell a story: something meaningful happens between seed and revival.
- geo_origin.zone_id MUST be exactly one of these canonical zones (pick the single closest match to where the signal seeded): staten_island, nyc, la, miami, austin, chicago, rural_us, toronto, london, paris, berlin, milan, copenhagen, warsaw, seoul, tokyo, shanghai, mumbai, jakarta, manila, saopaulo, mexico, bogota, lagos, nairobi, capetown, dubai, istanbul, sydney. Do not invent new ids. If the true origin is diffuse or ambiguous, pick the zone that would be most recognizable as the seeding context (e.g., "nyc" for US-internet-native signals with no sharper locus).`;

// ══════════════════════════════════════════════
// CLAUDE API CALL
// ══════════════════════════════════════════════
// JSON.parse messages differ by engine: V8 reports "at position N", SpiderMonkey
// and JSC report "line L column C", and some JSC builds report neither. Recover
// an offset from whichever form is present.
function jsonFaultOffset(message, text) {
  const byPos = /position (\d+)/i.exec(message);
  if (byPos) return Math.min(Number(byPos[1]), text.length);

  const byLineCol = /line (\d+) column (\d+)/i.exec(message);
  if (byLineCol) {
    const line = Number(byLineCol[1]);
    const col = Number(byLineCol[2]);
    let offset = 0;
    for (let i = 1; i < line; i++) {
      const nl = text.indexOf('\n', offset);
      if (nl === -1) return -1;
      offset = nl + 1;
    }
    return Math.min(offset + col - 1, text.length);
  }
  return -1;
}

// The old error printed the first 500 chars of a ~10k-char response, which never
// contains the fault. Report the parser's own message and a window around the
// point where it gave up.
function describeJsonFault(err, text) {
  const at = jsonFaultOffset(err.message, text);
  const parts = [err.message, `Response length: ${text.length} chars.`];

  if (at >= 0) {
    const from = Math.max(0, at - 240);
    const to = Math.min(text.length, at + 240);
    parts.push(
      `Fault at offset ${at}:`,
      (from > 0 ? '…' : '') + text.slice(from, at) +
        '  ⟦FAULT⟧  ' + text.slice(at, to) + (to < text.length ? '…' : '')
    );
  } else {
    parts.push(
      'Parser reported no position. Head and tail:',
      text.slice(0, 300) + '\n   …\n' + text.slice(-300)
    );
  }
  return parts.join('\n\n');
}

async function callClaude(question, searchContext) {
  const key = getKey('claude');
  if (!key) throw new Error('Claude API key not set. Click the gear icon to add your key.');

  let userMsg = `Question: ${question}`;
  if (searchContext) {
    userMsg += `\n\nWeb search context (use this to ground your analysis with real data):\n${searchContext}`;
  } else {
    userMsg += '\n\nNo web search context available. Use your training data. Note: this analysis will be labeled as ungrounded.';
  }

  const res = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-api-key': key,
      'anthropic-version': '2023-06-01',
      'anthropic-dangerous-direct-browser-access': 'true'
    },
    body: JSON.stringify({
      model: 'claude-sonnet-5',
      // Thinking stays on. Disabling it on the 5-series makes the model more
      // likely to spill reasoning prose into the visible text, which is one of
      // the ways this call comes back as unparseable JSON. Low effort keeps the
      // thinking cheap; max_tokens has to cover thinking plus the answer now,
      // hence the raise from 12000.
      thinking: { type: 'adaptive' },
      output_config: { effort: 'low' },
      max_tokens: 16000,
      system: SYSTEM_PROMPT,
      messages: [{ role: 'user', content: userMsg }]
    })
  });

  if (!res.ok) {
    const errBody = await res.text();
    let detail = errBody.slice(0, 300);
    try { detail = JSON.parse(errBody).error?.message || detail; } catch (e) { /* keep raw */ }
    throw new Error(`Claude API error (${res.status}): ${detail}`);
  }

  const body = await res.json();
  // content is a block list and the first block is not guaranteed to be text
  // (a thinking block can lead). Take the text blocks only.
  const text = (body.content || [])
    .filter(b => b.type === 'text')
    .map(b => b.text)
    .join('');

  if (body.stop_reason === 'max_tokens') {
    throw new Error('Claude hit the output limit before finishing the JSON. Try a narrower question, or raise max_tokens in callClaude().');
  }
  if (body.stop_reason === 'refusal') {
    throw new Error('Claude declined this request' + (body.stop_details?.category ? ` (${body.stop_details.category})` : '') + '. Try rephrasing the question.');
  }
  if (!text) {
    throw new Error(`Claude returned no text (stop_reason: ${body.stop_reason}, blocks: ${(body.content || []).map(b => b.type).join(', ') || 'none'}).`);
  }

  try {
    return JSON.parse(text);
  } catch (e) {
    // Retry: try to extract JSON from response
    const match = text.match(/\{[\s\S]*\}/);
    if (match) {
      try { return JSON.parse(match[0]); } catch (e2) { /* fall through */ }
    }
    throw new Error('Claude returned malformed JSON.\n\n' + describeJsonFault(e, text));
  }
}

// Search, then Claude. onStep hears which of the two is running. Resolves to the analysis; state.ungrounded says
// whether it went without a web search.
async function runAnalysis(question, onStep = () => {}) {
  state.ungrounded = false;
  const signal = question.replace(/^(why|what|where|how|when)\s+(is|are|did|does|was|were|do|caused?)\s+/i, '')
    .replace(/\s*(so popular|everywhere|a thing|spread|trending|so fast)\s*\??$/i, '')
    .replace(/^everyone\s+(suddenly\s+)?/i, '')
    .replace(/\?$/, '').trim();
  onStep('search');
  const searchContext = await braveSearch(signal);
  onStep('write');
  return callClaude(question, searchContext);
}
