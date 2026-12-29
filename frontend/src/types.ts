export type Role = 'ceo' | 'cfo' | 'exec' | 'ir' | 'analyst' | 'operator' | 'unknown'
export type Num = number | null

export interface Profile {
  ticker: string
  name: string
  exchange: string | null
  currency: string | null
  financial_currency: string | null
  sector: string | null
  industry: string | null
  country: string | null
  summary: string | null
  employees: number | null
  market_cap: Num
  price: Num
  trailing_pe: Num
  forward_pe: Num
  website: string | null
}

export interface Quarter {
  period_end: string
  label: string
  short: string
  revenue: Num
  gross_profit: Num
  operating_income: Num
  operating_expense: Num
  net_income: Num
  diluted_eps: Num
  ocf: Num
  fcf: Num
  gross_margin: Num
  op_margin: Num
  net_margin: Num
  qoq: Num
  yoy: Num
}

export type Annual = Record<string, Num | string> & { period_end: string }

export interface EarningsDate {
  date: string
  time: string
  timing: 'after' | 'before' | 'during' | 'unknown'
  eps_est: Num
  eps_actual: Num
  surprise_pct: Num
}

export interface Estimate {
  avg: Num
  low: Num
  high: Num
  analysts: Num
  year_ago: Num
}

export interface SeismoEvent {
  date: string
  timing: string
  session: string
  prior_close: number
  close: number
  move: number
  sigma: Num
  z: Num
  quake: 'tremor' | 'noticeable' | 'strong' | 'major' | null
  drift5: Num
  volume_x: Num
  eps_est: Num
  eps_actual: Num
  surprise_pct: Num
  flag: string | null
}

export interface PiotroskiTest {
  test: string
  group: string
  pass: boolean | null
  detail: string
}

export interface Forensics {
  available: boolean
  why?: string
  year?: string
  prev_year?: string | null
  piotroski: { score: Num; of?: number; tests?: PiotroskiTest[]; reading?: string | null; why?: string }
  altman: {
    applicable: boolean
    why?: string
    score?: Num
    model?: string
    zone?: 'safe' | 'grey' | 'distress'
    safe?: number
    distress?: number
    components?: { name: string; value: Num; weight: number; contrib: Num }[]
  }
  beneish: {
    score: Num
    why?: string
    threshold?: number
    flagged?: boolean
    components?: { key: string; name: string; value: Num; weight: number; contrib: Num; pressure?: number; meaning: string; assumed?: boolean }[]
    assumed_neutral?: string[]
  }
  accruals: Num
  cash_conversion: Num
  history?: { year: string; beneish: Num; piotroski: Num; altman: Num }[]
  receivables_growth?: number
  revenue_growth?: number
}

export interface Gap {
  index: number
  tone_drop: number
  hedge_rise: number
  specificity_drop: number
  certainty_drop: number
  parts: Record<string, number>
}

export interface Measure {
  words: number
  sentences: number
  counts: Record<string, number>
  hedge: number
  certainty: number
  deflect: number
  positive: number
  negative: number
  uncertain: number
  forward: number
  specificity: number
  passive: number
  tone: number
  we_i: Num
}

export interface CrossSummary {
  n: number
  evaded: number
  partial: number
  answered: number
  mean: Num
}

export interface Person {
  name: string
  title: string | null
  firm: string | null
  role: Role
  turns: number
  words: number
}

export interface CallSummary {
  id: string
  label: string
  quarter: string
  call_date: string | null
  fictional?: boolean
  source?: string
  added_at?: string
  turns: number
  pages: number
  has_qa: boolean
  gap: Gap | null
  cross: CrossSummary
  promises: number
  people: Person[]
}

export interface LedgerSummary {
  credibility: Num
  counts: Record<'kept' | 'beat' | 'broken' | 'pending' | 'unverifiable', number>
  by_metric: Record<string, { kept: number; broken: number }>
}

export interface CaseFile {
  ticker: string
  fictional: boolean
  source: string
  fetched_at: string
  profile: Profile
  quarters: Quarter[]
  annual: Annual[]
  prices: { d: string; c: number; v: number }[]
  earnings: EarningsDate[]
  estimates: { revenue?: Record<string, Estimate>; eps?: Record<string, Estimate> }
  news: { title: string; publisher: string | null; url: string; published: string | null }[]
  gaps: string[]
  forensics: Forensics
  seismograph: {
    events: SeismoEvent[]
    summary: { n: number; mean_abs_z: Num; beat_but_fell: number; beats: number; beat_reward: Num; largest: SeismoEvent | null }
    upcoming: (EarningsDate & { typical_move: Num }) | null
  }
  calls: CallSummary[]
  call_errors: { id: string; label: string; error: string }[]
  ledger: LedgerSummary | null
  watched: boolean
}

export type MarkKind = 'hedge' | 'deflect' | 'certainty' | 'positive' | 'negative' | 'number'

export interface Line {
  n: number
  page: number
  line: number
  kind: 'heading' | 'speaker' | 'text' | 'blank'
  text: string
  turn: number | null
  indent: boolean
  marks?: [number, number, MarkKind][]
}

export interface Turn {
  i: number
  speaker: string
  title: string | null
  firm: string | null
  role: Role
  section: 'prepared' | 'qa'
  cite: string
  first_line: number
  last_line: number
  words: number
  m: Measure
}

export interface Reason {
  pts: number
  why: string
  detail: string | null
}

export interface Exchange {
  n: number
  analyst: string
  firm: string | null
  follow_up: boolean
  q_turn: number
  a_turns: number[]
  answered_by: string[]
  question: string
  answer: string
  q_cite: string
  a_cite: string
  score: number
  verdict: 'evaded' | 'partial' | 'answered'
  reasons: Reason[]
  asked_number: boolean
  asked_when: boolean
  coverage: Num
  terms: string[]
  transcript?: string
  transcript_label?: string
}

export type PromiseStatus = 'kept' | 'beat' | 'broken' | 'pending' | 'unverifiable'

export interface PromiseItem {
  id: string
  metric: string
  metric_label: string
  kind: 'range' | 'approx' | 'min' | 'max' | 'flat' | 'positive' | 'inline' | 'up'
  lo?: number
  hi?: number
  target?: number
  unit?: string
  basis?: string
  ref: string | null
  text: string
  horizon: string
  horizon_kind: string
  periods: string[]
  horizon_assumed: boolean
  quote: string
  speaker: string
  role: Role
  turn: number
  cite: string
  lines: [number, number] | null
  made_in: string
  made_label: string
  call_date: string | null
  reaffirmed: { made_in: string; made_label: string; cite: string; quote: string }[]
  revises?: string
  status: PromiseStatus
  actual: Num
  actual_label: string | null
  note: string
}

export interface Ledger extends LedgerSummary {
  items: PromiseItem[]
  fy_end_month: number
}

export interface TranscriptRecord {
  meta: { id: string; label: string; quarter: string; call_date: string | null; fictional?: boolean; source?: string }
  title: string
  pages: number
  lines: Line[]
  turns: Turn[]
  people: Person[]
  lang: { prepared: Measure | null; qa: Measure | null; gap: Gap | null; speakers: SpeakerStat[] }
  cross: Exchange[]
  cross_summary: CrossSummary
  promises: PromiseItem[]
  top: Record<string, { phrase: string; n: number }[]>
}

export interface SpeakerStat {
  name: string
  role: Role
  title: string | null
  words: number
  hedge: number
  certainty: number
  deflect: number
  tone: number
  specificity: number
  passive: number
}

export interface Testimony {
  calls: {
    id: string
    label: string
    quarter: string
    call_date: string | null
    prepared: Measure | null
    qa: Measure | null
    gap: Gap | null
    speakers: SpeakerStat[]
    cross: CrossSummary
    top: Record<string, { phrase: string; n: number }[]>
  }[]
  cross: Exchange[]
  ledger: Ledger | null
  errors: { id: string; label: string; error: string }[]
}

export interface Located {
  transcript: string
  transcript_label: string
  turn: number
  speaker: string
  role: Role
  section?: string
  text: string
  cite: string
  lines: [number, number] | null
  ratio: number
}

export interface Verified extends Partial<Located> {
  status: 'verbatim' | 'close' | 'not_found'
  quote: string
  speaker_ok?: boolean
  nearest?: Located
}

export interface Fact {
  id: string
  label: string
  text: string
  value: Num
  kind: string
}

export interface Ruling {
  id: string
  text: string
  kind: 'promise' | 'exchange'
  ref: { transcript: string; cite: string; lines?: [number, number] | null; q_cite?: string }
}

export interface BriefPoint {
  point: string
  facts: Fact[]
  unknown_facts?: string[]
  quote: Verified | null
  unsupported_figures?: { figure: string; value: number }[]
}

export interface Brief {
  sig: string
  written_at: string
  provider: string
  model: string
  bull: BriefPoint[]
  bear: BriefPoint[]
  verdict: string
  verdict_unsupported?: { figure: string; value: number }[]
  questions: string[]
  stance: 'constructive' | 'neutral' | 'sceptical'
  fictional: boolean
  quotes_checked: number
  quotes_failed: number
  figures_flagged?: number
}

export interface Passage {
  transcript: string
  label: string
  quarter: string
  turn: number
  speaker: string
  role: Role
  section: string
  text: string
  cite: string
  lines: [number, number] | null
  score: number
}

export interface AskResult {
  answer: string | null
  answered?: boolean
  ai: boolean
  provider?: string
  model?: string
  note?: string
  quotes?: Verified[]
  facts?: Fact[]
  rulings?: Ruling[]
  passages: Passage[]
  unverified?: number
  unsupported_figures?: { figure: string; value: number }[]
}

export interface Snapshot {
  ticker: string
  name: string
  currency: string | null
  exchange: string | null
  country: string | null
  market_cap: Num
  price: Num
  revenue: Num
  revenue_growth: Num
  gross_margin: Num
  op_margin: Num
  net_margin: Num
  roe: Num
  trailing_pe: Num
  forward_pe: Num
  debt_to_equity: Num
  fcf: Num
  year_change: Num
  industry: string | null
}

export interface Peers {
  source: 'yahoo' | 'ai'
  note: string
  model?: string | null
  peers: Snapshot[]
  self: Snapshot | null
  dropped?: string[]
}

export interface Simulation {
  available: boolean
  why?: string
  target: string
  target_short: string
  basis: { mode: string; from: string; mean: number; sd: number; n: number; floor: number; dist: string }
  params: { growth_shift: number; vol_mult: number; margin_shift: number; n: number; seed: number }
  revenue: Record<string, number>
  op_income: Record<string, number> | null
  gross_margin: Record<string, number> | null
  p_loss: Num
  histogram: { counts: number[]; edges: number[] }
  history: { short: string; revenue: number; op_margin: Num }[]
  margins: { op_mean: Num; gm_mean: Num }
  consensus?: Estimate & { p_above: number }
  guidance?: { lo: number; hi: number; made_in: string; cite: string; p_within: number; p_below: number; p_above: number }
}

export interface SearchHit {
  symbol: string
  name: string
  exchange: string | null
  sector: string | null
  industry: string | null
}

export interface DocketRow {
  ticker: string
  name: string
  added_at: string
  error?: string
  price?: Num
  currency?: string | null
  next?: (EarningsDate & { typical_move: Num }) | null
  days_to_next?: number | null
  last?: SeismoEvent | null
  just_reported?: boolean
  beneish_flag?: boolean | null
  piotroski?: Num
  altman_zone?: string | null
  calls?: number
  credibility?: Num
  fictional?: boolean
}
