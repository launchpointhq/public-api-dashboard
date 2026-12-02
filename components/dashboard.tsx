"use client";

import {
  Activity,
  ArrowDownToLine,
  ArrowRight,
  BadgeDollarSign,
  BookOpen,
  Check,
  ChevronRight,
  CircleAlert,
  CircleCheck,
  Code2,
  Copy,
  ExternalLink,
  FileText,
  Gauge,
  Layers3,
  Link2,
  LoaderCircle,
  Menu,
  Network,
  Play,
  RefreshCw,
  Search,
  Send,
  Sparkles,
  Users,
  Video,
  WalletCards,
  X,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { ENDPOINTS, type Endpoint } from "@/lib/endpoints";
import { MEDIA_REJECTION_PROMPTS, type MediaRejectionReason } from "@/lib/media-rejection";
import { LATEST_AUDIT } from "@/lib/audit-snapshot";

type Json = Record<string, any>;
type View = "overview" | "content" | "network" | "money" | "programs" | "lab";
type ResourceKey =
  | "programs"
  | "posts"
  | "kpis"
  | "videos"
  | "accounts"
  | "overview"
  | "recruitment"
  | "payouts"
  | "payoutStats"
  | "pending"
  | "creators"
  | "collections"
  | "contracts";

type Resource = {
  status: "idle" | "loading" | "ready" | "error";
  data?: Json;
  error?: string;
  latencyMs?: number;
  rateRemaining?: string | null;
};

const EMPTY_RESOURCE: Resource = { status: "idle" };

const RESOURCE_PATHS: Record<ResourceKey, string> = {
  programs: "/programs?page=1&limit=50",
  posts: "/posts?page=1&limit=500",
  kpis: "/analytics/kpis",
  videos: "/analytics/videos?page=1&limit=50&sortBy=views&sortOrder=desc",
  accounts: "/analytics/accounts?page=1&limit=50&sortBy=totalViews&sortOrder=desc",
  overview: "/analytics/overview",
  recruitment: "/analytics/recruitment",
  payouts: "/payouts?page=1&limit=50",
  payoutStats: "/payouts/stats",
  pending: "/payouts/pending?page=1&limit=50&sortBy=amount&sortOrder=desc",
  creators: "/creators?page=1&limit=50",
  collections: "/creators/collections",
  contracts: "/contracts?page=1&limit=50",
};

const VIEW_RESOURCES: Record<View, ResourceKey[]> = {
  overview: ["kpis", "videos", "overview", "recruitment", "programs"],
  content: ["posts", "videos"],
  network: ["accounts", "creators", "collections"],
  money: ["payoutStats", "pending", "payouts"],
  programs: ["programs", "contracts"],
  lab: [],
};

const NAV: Array<{ id: View; label: string; eyebrow: string; icon: typeof Gauge }> = [
  { id: "overview", label: "Signal", eyebrow: "Portfolio pulse", icon: Gauge },
  { id: "content", label: "Content", eyebrow: "Posts & growth", icon: Video },
  { id: "network", label: "Network", eyebrow: "Creators & accounts", icon: Network },
  { id: "money", label: "Money", eyebrow: "Wallet & payouts", icon: WalletCards },
  { id: "programs", label: "Programs", eyebrow: "Campaign operations", icon: Layers3 },
  { id: "lab", label: "API lab", eyebrow: `${ENDPOINTS.length} live endpoints`, icon: Code2 },
];

const compact = new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 1 });
const whole = new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 });
const usd = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 2 });

function number(value: unknown) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

/** CPM is dollars paid per 1,000 views. The API sends null when it has no views or no money yet. */
function cpmLabel(value: unknown) {
  const parsed = Number(value);
  return value === null || value === undefined || !Number.isFinite(parsed) ? "—" : `${usd.format(parsed)} CPM`;
}

function viewTrend(post: Json) {
  const delta = number(post.deltaFromPrevDay?.views);
  const previousViews = number(post.views) - delta;
  const percent = previousViews > 0 ? (delta / previousViews) * 100 : null;
  const sign = delta > 0 ? "+" : "";
  return {
    delta,
    deltaLabel: `${sign}${compact.format(delta)}`,
    percentLabel: percent === null ? "new" : `${percent > 0 ? "+" : ""}${percent.toFixed(1)}%`,
  };
}

function rows(resource: Resource | undefined) {
  const data = resource?.data;
  if (!data) return [];
  if (Array.isArray(data)) return data;
  if (Array.isArray(data.data)) return data.data;
  return [];
}

function payload(resource: Resource | undefined) {
  const data = resource?.data;
  if (!data) return {};
  return data.data && !Array.isArray(data.data) ? data.data : data;
}

function formatDate(value: unknown, withTime = false) {
  if (!value) return "—";
  const raw = typeof value === "number" && value < 10_000_000_000 ? value * 1000 : value;
  const date = new Date(raw as string | number);
  if (Number.isNaN(date.getTime())) return String(value);
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    year: date.getFullYear() === new Date().getFullYear() ? undefined : "numeric",
    ...(withTime ? { hour: "numeric", minute: "2-digit" } : {}),
  }).format(date);
}

function shortId(value: unknown) {
  const text = String(value ?? "");
  return text.length > 18 ? `${text.slice(0, 9)}…${text.slice(-6)}` : text || "—";
}

async function callApi(path: string, init?: RequestInit) {
  const started = performance.now();
  const response = await fetch(`/api/launchpoint${path}`, { ...init, cache: "no-store" });
  const contentType = response.headers.get("content-type") ?? "";
  const data = contentType.includes("application/json") ? await response.json() : await response.text();
  const result = {
    ok: response.ok,
    status: response.status,
    data,
    latencyMs: Math.round(performance.now() - started),
    rateRemaining: response.headers.get("x-ratelimit-remaining"),
    contentType,
  };
  if (!response.ok) {
    const error = new Error(data?.error ?? `Request failed with ${response.status}`) as Error & { result?: typeof result };
    error.result = result;
    throw error;
  }
  return result;
}

function StatusDot({ status }: { status: Resource["status"] }) {
  return <span className={`status-dot status-${status}`} aria-hidden="true" />;
}

function Badge({ children, tone = "neutral" }: { children: React.ReactNode; tone?: "neutral" | "good" | "bad" | "violet" | "warm" }) {
  return <span className={`badge badge-${tone}`}>{children}</span>;
}

function Empty({ title, body }: { title: string; body: string }) {
  return (
    <div className="empty-state">
      <Sparkles size={18} />
      <strong>{title}</strong>
      <span>{body}</span>
    </div>
  );
}

function ErrorState({ title, body, onRetry }: { title: string; body: string; onRetry?: () => void }) {
  return (
    <div className="error-state">
      <CircleAlert size={18} />
      <div>
        <strong>{title}</strong>
        <p>{body}</p>
      </div>
      {onRetry ? (
        <button className="text-button" onClick={onRetry}>
          Retry
        </button>
      ) : null}
    </div>
  );
}

function SectionTitle({ kicker, title, action }: { kicker: string; title: string; action?: React.ReactNode }) {
  return (
    <div className="section-title">
      <div>
        <span>{kicker}</span>
        <h2>{title}</h2>
      </div>
      {action}
    </div>
  );
}

function Metric({ label, value, note, tone }: { label: string; value: string; note: string; tone?: "violet" | "ink" | "coral" }) {
  return (
    <div className={`metric metric-${tone ?? "violet"}`}>
      <span>{label}</span>
      <strong>{value}</strong>
      <small>{note}</small>
    </div>
  );
}

function PlatformMark({ platform }: { platform: string }) {
  const normalized = platform?.toLowerCase() || "other";
  const labels: Record<string, string> = {
    facebook: "FB",
    instagram: "IG",
    snapchat: "SC",
    tiktok: "TT",
    youtube: "YT",
  };
  const label = labels[normalized] ?? normalized.slice(0, 2).toUpperCase();
  return <span className={`platform-mark platform-${normalized}`}>{label}</span>;
}

export function Dashboard() {
  const [view, setView] = useState<View>("overview");
  const [mobileMenu, setMobileMenu] = useState(false);
  const [resources, setResources] = useState<Record<ResourceKey, Resource>>(() =>
    Object.fromEntries(Object.keys(RESOURCE_PATHS).map((key) => [key, EMPTY_RESOURCE])) as Record<ResourceKey, Resource>,
  );
  const [lastRefresh, setLastRefresh] = useState<Date | null>(null);
  const started = useRef(false);

  const loadResource = useCallback(async (key: ResourceKey) => {
    setResources((current) => ({ ...current, [key]: { ...current[key], status: "loading", error: undefined } }));
    try {
      const result = await callApi(RESOURCE_PATHS[key]);
      setResources((current) => ({
        ...current,
        [key]: { status: "ready", data: result.data, latencyMs: result.latencyMs, rateRemaining: result.rateRemaining },
      }));
    } catch (caught) {
      const error = caught as Error & { result?: { latencyMs: number; rateRemaining: string | null } };
      setResources((current) => ({
        ...current,
        [key]: {
          status: "error",
          error: error.message,
          latencyMs: error.result?.latencyMs,
          rateRemaining: error.result?.rateRemaining,
        },
      }));
    }
  }, []);

  const loadKeys = useCallback(async (keys: ResourceKey[]) => {
    for (let index = 0; index < keys.length; index += 2) {
      await Promise.allSettled(keys.slice(index, index + 2).map(loadResource));
    }
    setLastRefresh(new Date());
  }, [loadResource]);

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    void loadKeys(VIEW_RESOURCES.overview);
  }, [loadKeys]);

  const readyCount = Object.values(resources).filter((resource) => resource.status === "ready").length;
  const errorCount = Object.values(resources).filter((resource) => resource.status === "error").length;
  const isLoading = Object.values(resources).some((resource) => resource.status === "loading");
  const currentNav = NAV.find((item) => item.id === view) ?? NAV[0];

  const chooseView = (next: View) => {
    setView(next);
    setMobileMenu(false);
    const unloaded = VIEW_RESOURCES[next].filter((key) => resources[key].status === "idle");
    if (unloaded.length) void loadKeys(unloaded);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  return (
    <div className="app-shell">
      <aside className={`sidebar ${mobileMenu ? "sidebar-open" : ""}`}>
        <div className="brand-lockup">
          <span className="brand-mark">L</span>
          <div>
            <strong>Launchpoint</strong>
            <small>Signal room</small>
          </div>
          <button className="sidebar-close" onClick={() => setMobileMenu(false)} aria-label="Close menu">
            <X size={18} />
          </button>
        </div>

        <nav aria-label="Dashboard sections">
          {NAV.map((item, index) => {
            const Icon = item.icon;
            return (
              <button key={item.id} className={view === item.id ? "active" : ""} onClick={() => chooseView(item.id)}>
                <span className="nav-index">0{index + 1}</span>
                <Icon size={17} />
                <span>
                  <strong>{item.label}</strong>
                  <small>{item.eyebrow}</small>
                </span>
                <ChevronRight size={15} />
              </button>
            );
          })}
        </nav>

        <div className="sidebar-foot">
          <div className="connection-card">
            <span className={errorCount ? "connection-warn" : "connection-live"} />
            <div>
              <strong>{isLoading ? "Reading live data" : `${readyCount} live views ready`}</strong>
              <small>{errorCount ? `${errorCount} API issues found` : "Server-held test key"}</small>
            </div>
          </div>
          <a href="https://docs.launchpointhq.com/api-reference/v1/analytics/get-comprehensive-kpis" target="_blank" rel="noreferrer">
            <BookOpen size={15} /> API docs <ExternalLink size={13} />
          </a>
        </div>
      </aside>

      {mobileMenu ? <button className="scrim" onClick={() => setMobileMenu(false)} aria-label="Close menu" /> : null}

      <main>
        <header className="topbar">
          <button className="menu-button" onClick={() => setMobileMenu(true)} aria-label="Open menu">
            <Menu size={20} />
          </button>
          <div className="page-heading">
            <span>{currentNav.eyebrow}</span>
            <h1>{currentNav.label}</h1>
          </div>
          <div className="topbar-actions">
            <div className="live-pill">
              <StatusDot status={errorCount ? "error" : isLoading ? "loading" : "ready"} />
              <span>{isLoading ? "Syncing" : errorCount ? "Live · issues found" : "Live API"}</span>
            </div>
            <button className="icon-button" onClick={() => void loadKeys(VIEW_RESOURCES[view])} disabled={isLoading} aria-label="Refresh live data">
              <RefreshCw size={17} className={isLoading ? "spin" : ""} />
            </button>
          </div>
        </header>

        <div className="page-canvas">
          {view === "overview" ? <Overview resources={resources} loadResource={loadResource} /> : null}
          {view === "content" ? <Content resources={resources} loadResource={loadResource} /> : null}
          {view === "network" ? <NetworkView resources={resources} loadResource={loadResource} /> : null}
          {view === "money" ? <Money resources={resources} loadResource={loadResource} /> : null}
          {view === "programs" ? <Programs resources={resources} loadResource={loadResource} /> : null}
          {view === "lab" ? <ApiLab resources={resources} /> : null}
        </div>

        <footer>
          <span>Launchpoint Public API v1</span>
          <span>{lastRefresh ? `Last read ${formatDate(lastRefresh.toISOString(), true)}` : "Connecting…"}</span>
          <span>Key stays on this server</span>
        </footer>
      </main>
    </div>
  );
}

function Overview({ resources, loadResource }: { resources: Record<ResourceKey, Resource>; loadResource: (key: ResourceKey) => Promise<void> }) {
  const kpis = payload(resources.kpis);
  const overview = payload(resources.overview);
  const videosPayload = resources.videos.data ?? {};
  const videos = rows(resources.videos);
  const summary = overview.summary ?? videosPayload.summary ?? {};
  const posts = kpis.posts ?? {};
  const programs = kpis.programs ?? {};
  const contracts = kpis.contracts ?? {};
  const creators = kpis.creators ?? {};
  const recruitment = payload(resources.recruitment);
  const recruitmentDaily = Array.isArray(recruitment.daily) ? recruitment.daily : [];
  const chartVideos = videos.slice(0, 7).map((video: Json) => ({
    name: String(video.title || "Untitled").slice(0, 17),
    views: number(video.views),
    platform: video.platform,
  }));

  return (
    <div className="view-stack enter">
      <section className="hero-grid">
        <div className="hero-main">
          <div className="hero-kicker"><Activity size={15} /> Live portfolio signal</div>
          <h2>See the work<br /><em>move people.</em></h2>
          <p>Every program, creator, post, and dollar—read straight from the Launchpoint API.</p>
          <div className="hero-total">
            <span>Total measured reach</span>
            <strong>{compact.format(number(posts.totalViews || summary.totalViews))}</strong>
            <small>across {whole.format(number(posts.total || summary.totalPosts))} tracked posts</small>
            <small>{cpmLabel(summary.cpm)} · paid per 1,000 views</small>
          </div>
        </div>
        <div className="metric-stack">
          <Metric label="Active programs" value={whole.format(number(programs.active))} note={`${whole.format(number(programs.total))} total programs`} tone="violet" />
          <Metric label="Creator network" value={whole.format(number(creators.total || summary.uniqueCreators))} note={`${whole.format(number(creators.withActiveContracts))} on active contracts`} tone="coral" />
          <Metric label="Active contracts" value={whole.format(number(contracts.active || summary.activeContracts))} note={`${whole.format(number(contracts.pending))} waiting`} tone="ink" />
        </div>
      </section>

      <section className="overview-grid">
        <div className="chart-panel span-two">
          <SectionTitle kicker="Content velocity" title="What’s carrying the reach" action={<Badge tone="violet">Top by views</Badge>} />
          {resources.videos.status === "error" ? (
            <ErrorState title="Videos could not load" body={resources.videos.error ?? "Unknown error"} onRetry={() => void loadResource("videos")} />
          ) : chartVideos.length ? (
            <div className="bar-chart" aria-label="Top videos by views">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={chartVideos} margin={{ top: 8, right: 8, left: -20, bottom: 4 }}>
                  <CartesianGrid strokeDasharray="2 6" vertical={false} stroke="#d9d2c7" />
                  <XAxis dataKey="name" tickLine={false} axisLine={false} tick={{ fill: "#625b6d", fontSize: 11 }} />
                  <YAxis tickFormatter={(value) => compact.format(value)} tickLine={false} axisLine={false} tick={{ fill: "#8e8795", fontSize: 11 }} />
                  <Tooltip cursor={{ fill: "#eee8f7" }} formatter={(value) => [whole.format(number(value)), "Views"]} />
                  <Bar dataKey="views" radius={[7, 7, 2, 2]}>
                    {chartVideos.map((entry, index) => <Cell key={`${entry.name}-${index}`} fill={index === 0 ? "#7733e1" : index < 3 ? "#a477ea" : "#d9c8f2"} />)}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <Empty title="No tracked videos yet" body="Imported posts will become the first bars in this view." />
          )}
        </div>

        <div className="score-panel">
          <SectionTitle kicker="Engagement" title="People did more than watch" />
          <div className="engagement-score">
            <strong>{number(summary.engagementRate || videosPayload.summary?.averageEngagementRate).toFixed(1)}%</strong>
            <span>portfolio engagement rate</span>
          </div>
          <div className="mini-stats">
            <div><span>Likes</span><strong>{compact.format(number(posts.totalLikes || summary.totalLikes))}</strong></div>
            <div><span>Comments</span><strong>{compact.format(number(posts.totalComments || summary.totalComments))}</strong></div>
            <div><span>Shares</span><strong>{compact.format(number(posts.totalShares || summary.totalShares))}</strong></div>
          </div>
        </div>
      </section>

      <section className="overview-grid">
        <div className="recruitment-panel">
          <SectionTitle kicker="Recruitment" title="Thirty days of outreach" action={<Badge tone="warm">UTC daily</Badge>} />
          {recruitmentDaily.length ? (
            <div className="area-chart">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={recruitmentDaily} margin={{ top: 12, right: 4, left: -28, bottom: 0 }}>
                  <defs>
                    <linearGradient id="inviteFill" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#7733e1" stopOpacity={0.28} />
                      <stop offset="100%" stopColor="#7733e1" stopOpacity={0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="2 6" vertical={false} stroke="#d9d2c7" />
                  <XAxis dataKey="date" tickFormatter={(value) => formatDate(value)} tickLine={false} axisLine={false} tick={{ fill: "#8e8795", fontSize: 10 }} minTickGap={32} />
                  <YAxis tickLine={false} axisLine={false} tick={{ fill: "#8e8795", fontSize: 10 }} />
                  <Tooltip />
                  <Area type="monotone" dataKey="invitesSent" stroke="#7733e1" strokeWidth={2.5} fill="url(#inviteFill)" />
                  <Area type="monotone" dataKey="responsesReceived" stroke="#e06a48" strokeWidth={2} fill="transparent" />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <Empty title="A quiet recruitment window" body="No invites or responses landed in this date range." />
          )}
          <div className="recruitment-summary">
            <span><i className="dot-violet" /> {whole.format(number(recruitment.summary?.totalInvitesSent))} invites</span>
            <span><i className="dot-coral" /> {whole.format(number(recruitment.summary?.totalResponsesReceived))} responses</span>
            <strong>{number(recruitment.summary?.responseRate).toFixed(1)}% response rate</strong>
          </div>
        </div>

        <div className="health-panel">
          <SectionTitle kicker="API coverage" title="The contract, tested" />
          <div className="health-score">
            <strong>{LATEST_AUDIT.passed}<span>/{LATEST_AUDIT.total}</span></strong>
            <p>feature checks passed</p>
          </div>
          <div className="health-line"><span style={{ width: `${(LATEST_AUDIT.passed / LATEST_AUDIT.total) * 100}%` }} /></div>
          <div className="health-facts">
            <span><CircleCheck size={15} /> {LATEST_AUDIT.authGuardsPassed}/{LATEST_AUDIT.authGuardsTotal} auth guards</span>
            {LATEST_AUDIT.failed ? <span><CircleAlert size={15} /> {LATEST_AUDIT.failed} failing routes</span> : <span className="health-clear"><CircleCheck size={15} /> No failing routes</span>}
          </div>
        </div>
      </section>
    </div>
  );
}

function PostAdCode({ code }: { code?: string | null }) {
  const [copyState, setCopyState] = useState<"idle" | "copied" | "failed">("idle");

  const copyCode = async () => {
    if (!code) return;
    try {
      await navigator.clipboard.writeText(code);
      setCopyState("copied");
    } catch {
      setCopyState("failed");
    }
  };

  if (!code) return <span className="ad-code-empty">Not available</span>;

  return (
    <div className="ad-code-control">
      <code>{code}</code>
      <button className="row-button" onClick={() => void copyCode()} aria-label="Copy ad code" title="Copy ad code">{copyState === "copied" ? <Check size={14} /> : <Copy size={14} />}</button>
      <span className="ad-code-feedback" role="status">{copyState === "copied" ? "Copied" : copyState === "failed" ? "Could not copy. Select the code to copy it manually." : ""}</span>
    </div>
  );
}

type Actor = { id: string; type: "person" | "api_key" | "system"; name: string | null };
type Confirmation = { confirmedAt: number; confirmedViews: number | null; confirmedBy: Actor | null };

function ActorLabel({ actor }: { actor: Actor | null | undefined }) {
  if (!actor) return <span>Actor not recorded</span>;
  return <div className="review-actor"><strong>{actor.name || (actor.type === "api_key" ? "API key" : actor.type === "system" ? "System" : "Name unavailable")}</strong><small>{actor.type.replaceAll("_", " ")}</small><details><summary>Actor ID</summary><code>{actor.id}</code></details></div>;
}

function PostConfirmation({ confirmation }: { confirmation: Confirmation | null | undefined }) {
  if (confirmation === undefined) return <span>Review data not returned</span>;
  if (confirmation === null) return <span>No confirmation</span>;
  return <div className="post-confirmation">
    <span>{formatDate(confirmation.confirmedAt, true)}</span>
    <span>{confirmation.confirmedViews === null ? "Views not recorded" : `${whole.format(confirmation.confirmedViews)} highest-platform views`}</span>
    <ActorLabel actor={confirmation.confirmedBy} />
  </div>;
}

function ReviewAuditResult({ endpoint, response }: { endpoint: string; response: Json }) {
  const body = response.data ?? response;
  const list = Array.isArray(body) ? body : Array.isArray(body.data) ? body.data : [];
  if (endpoint === "/onboarding/proofs") {
    return <section className="table-panel review-audit"><SectionTitle kicker="Account checks" title="Proof decisions" />
      <p>Only returned proofs are shown. Use the query's page and status to read another set.</p>
      {list.length ? <div className="data-table-wrap"><table className="data-table"><thead><tr><th>Requirement / account</th><th>Status</th><th>Reviewed</th><th>Reviewer</th></tr></thead><tbody>{list.map((proof: Json) => <tr key={proof.id}><td><strong>{proof.requirement?.label || "Account proof"}</strong><div>{proof.account?.platform} · {proof.account?.username || "Account hidden"}</div><code>{proof.id}</code></td><td>{proof.status}</td><td>{formatDate(proof.reviewedAt, true)}</td><td><ActorLabel actor={proof.reviewedBy} /></td></tr>)}</tbody></table></div> : <Empty title="No proofs in this page" body="Try another status or program." />}
    </section>;
  }
  if (endpoint === "/posts/excluded") {
    return <section className="table-panel review-audit"><SectionTitle kicker="Removed content" title="Exclusion records" />
      <p>Views are the post's last observed count at exclusion, not live views. Old records can have no actor or view snapshot.</p>
      {list.length ? <div className="data-table-wrap"><table className="data-table"><thead><tr><th>Post</th><th>Excluded</th><th>Source / workspace</th><th>Actor</th><th>Views at exclusion</th></tr></thead><tbody>{list.map((post: Json) => <tr key={post.id}><td>{post.url ? <a href={post.url} target="_blank" rel="noreferrer">{post.platform || "Original post"} <ExternalLink size={11} /></a> : <span>{post.platform || "Post"}</span>}<code>{post.id}</code><div>{post.exclusion?.disposition}</div>{post.exclusion?.message ? <p>{post.exclusion.message}</p> : null}</td><td>{formatDate(post.exclusion?.excludedAt, true)}</td><td>{post.exclusion?.source || "Not recorded"}<code>{post.exclusion?.actorWorkspaceId || "Workspace not recorded"}</code></td><td><ActorLabel actor={post.exclusion?.excludedBy} /></td><td>{post.exclusion?.viewsAtExclusion == null ? "Not recorded" : whole.format(post.exclusion.viewsAtExclusion)}</td></tr>)}</tbody></table></div> : <Empty title="No exclusions in this page" body="Choose another program or page. Active posts remain in the Content view." />}
    </section>;
  }
  if (endpoint !== "/onboarding/{creatorId}") return null;
  const decisions = [
    ...(body.accounts ?? []).flatMap((account: Json, accountIndex: number) => (account.requirements ?? []).map((requirement: Json) => ({ ...requirement, key: `account-${accountIndex}-${requirement.id}`, context: `${account.platform} · ${account.username || "Account hidden"}` }))),
    ...(body.checklist ?? []).map((item: Json) => ({ ...item, key: `checklist-${item.id}`, context: "Creator checklist" })),
  ];
  return <section className="table-panel review-audit"><SectionTitle kicker="Onboarding" title="Saved decisions" /><p>These are the latest saved decisions, not a complete review history. An automatic check is not a human review.</p>
    {decisions.length ? <div className="data-table-wrap"><table className="data-table"><thead><tr><th>Requirement / account</th><th>Source</th><th>Decided</th><th>Reviewer</th></tr></thead><tbody>{decisions.map((item: Json) => <tr key={item.key}><td><strong>{item.label}</strong><div>{item.context}</div></td><td>{item.decision?.source || "No saved source"}</td><td>{formatDate(item.decision?.decidedAt, true)}</td><td><ActorLabel actor={item.decision?.decidedBy} /></td></tr>)}</tbody></table></div> : <Empty title="No requirements returned" body="Check the creator and program IDs." />}
  </section>;
}

function Content({ resources, loadResource }: { resources: Record<ResourceKey, Resource>; loadResource: (key: ResourceKey) => Promise<void> }) {
  const videos = rows(resources.videos);
  const posts = rows(resources.posts);
  const [query, setQuery] = useState("");
  const [platform, setPlatform] = useState("all");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [detail, setDetail] = useState<Resource>({ status: "idle" });
  const [history, setHistory] = useState<Resource>({ status: "idle" });
  const [exporting, setExporting] = useState(false);

  const catalog = useMemo(
    () => [...(posts.length ? posts : videos)].sort((left: Json, right: Json) => number(right.views) - number(left.views)),
    [posts, videos],
  );

  const filtered = useMemo(() => catalog.filter((video: Json) => {
    const matchesText = `${video.title} ${video.contractorName}`.toLowerCase().includes(query.toLowerCase());
    return matchesText && (platform === "all" || video.platform?.toLowerCase() === platform);
  }), [catalog, query, platform]);

  const selectPost = async (id: string) => {
    setSelectedId(id);
    setDetail({ status: "loading" });
    setHistory({ status: "loading" });
    const [detailResult, historyResult] = await Promise.allSettled([
      callApi(`/posts/${encodeURIComponent(id)}`),
      callApi(`/posts/${encodeURIComponent(id)}/metrics-history?days=30&limit=30`),
    ]);
    setDetail(detailResult.status === "fulfilled" ? { status: "ready", data: detailResult.value.data } : { status: "error", error: detailResult.reason.message });
    setHistory(historyResult.status === "fulfilled" ? { status: "ready", data: historyResult.value.data } : { status: "error", error: historyResult.reason.message });
  };

  const exportPosts = async () => {
    setExporting(true);
    try {
      const response = await fetch("/api/launchpoint/posts/export", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ filters: platform === "all" ? {} : { platform: [platform] } }),
      });
      if (!response.ok) throw new Error((await response.json()).error ?? "Export failed");
      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = `launchpoint-posts-${new Date().toISOString().slice(0, 10)}.csv`;
      anchor.click();
      URL.revokeObjectURL(url);
    } finally {
      setExporting(false);
    }
  };

  const postDetail = payload(detail);
  const metricHistory = payload(history);
  const selectedPost = catalog.find((post: Json) => post.id === selectedId);

  return (
    <div className="view-stack enter">
      <section className="content-intro">
        <div>
          <span className="eyebrow">The content ledger</span>
          <h2>Every post has a pulse.</h2>
          <p>Filter the portfolio, copy saved ad codes, export the raw ledger, or open any post to see its daily growth.</p>
        </div>
        <div className="content-totals">
          <strong>{whole.format(number(resources.videos.data?.summary?.totalVideos ?? resources.posts.data?.total))}</strong>
          <span>tracked posts</span>
          <small>{compact.format(number(resources.videos.data?.summary?.totalViews))} combined views · {cpmLabel(resources.videos.data?.summary?.cpm)}</small>
        </div>
      </section>

      <section className="table-panel">
        <div className="table-toolbar">
          <div className="search-field"><Search size={16} /><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search title or creator" aria-label="Search content" /></div>
          <div className="filter-pills" aria-label="Filter by platform">
            {["all", "instagram", "tiktok", "youtube", "facebook", "snapchat"].map((item) => <button key={item} className={platform === item ? "active" : ""} onClick={() => setPlatform(item)}>{item}</button>)}
          </div>
          <button className="secondary-button" onClick={() => void exportPosts()} disabled={exporting}>
            {exporting ? <LoaderCircle size={15} className="spin" /> : <ArrowDownToLine size={15} />} Export CSV
          </button>
        </div>

        {resources.posts.status === "error" ? (
          <ErrorState title="Post catalog failed" body={resources.posts.error ?? "Unknown error"} onRetry={() => void loadResource("posts")} />
        ) : filtered.length ? (
          <div className="data-table-wrap">
            <table className="data-table content-table">
              <thead><tr><th>Post</th><th>Ad code</th><th>Views</th><th>Today</th><th>Engagement</th><th>Earnings</th><th>CPM</th><th>Paid</th><th>Latest confirmation</th><th /></tr></thead>
              <tbody>
                {filtered.map((video: Json) => {
                  const trend = viewTrend(video);
                  return (
                    <tr key={video.id} className={selectedId === video.id ? "selected" : ""}>
                      <td><div className="post-cell"><PlatformMark platform={video.platform} /><div>{video.url ? <a className="post-link" href={video.url} target="_blank" rel="noreferrer"><strong>{video.title || "Untitled post"}</strong><ExternalLink size={11} /></a> : <strong>{video.title || "Untitled post"}</strong>}<span>{video.contractorName || "Unknown creator"} · {formatDate(video.uploadedAt)}</span></div></div></td>
                      <td><PostAdCode key={video.adCode} code={video.adCode} /></td>
                      <td className="numeric"><strong>{compact.format(number(video.views))}</strong></td>
                      <td>{video.metricsAvailable === false ? <Badge tone="neutral">No metrics</Badge> : <div className="trend-cell"><Badge tone={trend.delta > 0 ? "good" : trend.delta < 0 ? "bad" : "neutral"}>{trend.deltaLabel}</Badge><small>{trend.percentLabel}</small></div>}</td>
                      <td className="numeric">{number(video.engagementRate || (number(video.likes) + number(video.comments) + number(video.shares)) / Math.max(1, number(video.views)) * 100).toFixed(1)}%</td>
                      <td className="numeric">{usd.format(number(video.earnings))}</td>
                      <td className="numeric">{cpmLabel(video.cpm)}</td>
                      <td>{video.paid ? <Badge tone="good">Paid</Badge> : <Badge tone="warm">Open</Badge>}</td>
                      <td><PostConfirmation confirmation={video.confirmation} /></td>
                      <td><button className="row-button" onClick={() => void selectPost(video.id)} aria-label={`Open ${video.title || "post"}`}><ArrowRight size={16} /></button></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <Empty title="No posts match" body="Clear a filter or import more content." />
        )}
      </section>

      {selectedId ? (
        <section className="detail-panel">
          <button className="detail-close" onClick={() => setSelectedId(null)} aria-label="Close post detail"><X size={17} /></button>
          {detail.status === "loading" ? <div className="loading-block"><LoaderCircle className="spin" /> Reading post detail…</div> : detail.status === "error" ? <ErrorState title="Post detail failed" body={detail.error ?? "Unknown error"} /> : (
            <>
              <div className="detail-copy">
                <div className="detail-label"><PlatformMark platform={postDetail.platform} /> Post intelligence</div>
                {selectedPost?.thumbnail ? <img className="detail-thumbnail" src={selectedPost.thumbnail} alt="" /> : null}
                <h3>{postDetail.title || "Untitled post"}</h3>
                <p>{postDetail.description || `${postDetail.creator || postDetail.creatorInfo?.name || "Creator"} posted this on ${formatDate(postDetail.uploadedAt)}.`}</p>
                {postDetail.rejection ? <p><strong>Rejected {formatDate(postDetail.rejection.rejectedAt)}:</strong> {postDetail.rejection.reason ?? "No reason recorded"}</p> : null}
                <a href={postDetail.url} target="_blank" rel="noreferrer">Open original <ExternalLink size={14} /></a>
                <div className="post-ad-code"><span>Ad code</span><PostAdCode key={postDetail.adCode} code={postDetail.adCode} /></div>
                <div className="post-ad-code"><span>Latest confirmation</span><PostConfirmation confirmation={postDetail.confirmation} /></div>
                <div className="detail-facts">
                  <div><span>Program</span><strong>{postDetail.program?.name || "—"}</strong></div>
                  <div><span>Contract</span><strong>{postDetail.contract?.name || "—"}</strong></div>
                  <div><span>Metrics snapshot</span><strong>{selectedPost?.metricsAvailable === false ? "Not available" : formatDate(selectedPost?.metricsRecordedAt, true)}</strong></div>
                  <div><span>Creator ID</span><strong title={selectedPost?.creatorId}>{shortId(selectedPost?.creatorId)}</strong></div>
                  <div><span>Cross-post group</span><strong title={selectedPost?.crossPostGroupId}>{shortId(selectedPost?.crossPostGroupId)}</strong></div>
                </div>
              </div>
              <div className="detail-chart">
                <div className="detail-metrics">
                  <div><span>Views</span><strong>{compact.format(number(postDetail.views))}</strong></div>
                  <div><span>Likes</span><strong>{compact.format(number(postDetail.likes))}</strong></div>
                  <div><span>Growth</span><strong>{metricHistory.growth?.viewsGrowth || "0%"}</strong></div>
                </div>
                {Array.isArray(metricHistory.history) && metricHistory.history.length ? (
                  <div className="post-history-chart">
                    <ResponsiveContainer width="100%" height="100%">
                      <AreaChart data={metricHistory.history} margin={{ top: 10, right: 4, left: -24, bottom: 0 }}>
                        <CartesianGrid vertical={false} strokeDasharray="2 6" stroke="#d9d2c7" />
                        <XAxis dataKey="date" tickFormatter={(value) => formatDate(value)} tickLine={false} axisLine={false} tick={{ fontSize: 10 }} minTickGap={28} />
                        <YAxis tickFormatter={(value) => compact.format(value)} tickLine={false} axisLine={false} tick={{ fontSize: 10 }} />
                        <Tooltip />
                        <Area type="monotone" dataKey="views" stroke="#7733e1" strokeWidth={2.5} fill="#e7dbf7" />
                      </AreaChart>
                    </ResponsiveContainer>
                  </div>
                ) : <Empty title="No daily history" body="The current metrics are ready; daily tracking has not built a series yet." />}
              </div>
            </>
          )}
        </section>
      ) : (
        <div className="catalog-note"><FileText size={16} /> The post catalog returned {posts.length} records across {number(resources.posts.data?.totalPages)} page(s). Open a row above to inspect its stable IDs, metric snapshot, and detail history.</div>
      )}
    </div>
  );
}

function NetworkView({ resources, loadResource }: { resources: Record<ResourceKey, Resource>; loadResource: (key: ResourceKey) => Promise<void> }) {
  const accounts = rows(resources.accounts);
  const creators = rows(resources.creators);
  const collections = rows(resources.collections);

  return (
    <div className="view-stack enter">
      <section className="network-hero">
        <div><span className="eyebrow">The people behind the numbers</span><h2>A network you can actually read.</h2></div>
        <div className="network-count"><strong>{whole.format(number(resources.creators.data?.total ?? creators.length))}</strong><span>creators connected</span></div>
      </section>

      <section className="collection-strip">
        <SectionTitle kicker="Saved audiences" title="Creator collections" />
        <div className="collection-list">
          {collections.length ? collections.map((collection: Json) => (
            <div className="collection-chip" key={collection.id} style={{ "--collection-color": collection.color || "#7733e1" } as React.CSSProperties}>
              <span /><strong>{collection.name}</strong><small>{whole.format(number(collection.creatorCount))} creators</small>
            </div>
          )) : <Empty title="No collections yet" body="Saved creator groups will appear here." />}
        </div>
      </section>

      <section className="network-grid">
        <div className="table-panel span-two">
          <SectionTitle kicker="Creator directory" title="Campaign status at a glance" />
          {creators.length ? (
            <div className="data-table-wrap"><table className="data-table"><thead><tr><th>Creator</th><th>Status</th><th>Programs</th><th>Handles</th><th>Phone</th></tr></thead><tbody>
              {creators.map((creator: Json) => {
                const campaigns = Array.isArray(creator.campaigns) ? creator.campaigns : [];
                const handles = campaigns.flatMap((campaign: Json) => campaign.handles ?? []);
                return <tr key={creator.id}><td><div className="avatar-cell"><span>{String(creator.name || "?").slice(0, 1)}</span><div><strong>{creator.name || "Unnamed creator"}</strong></div></div></td><td><Badge tone={creator.status === "active" ? "good" : "neutral"}>{creator.status || "inactive"}</Badge></td><td>{campaigns.length ? <details><summary>{campaigns.length} program(s)</summary>{campaigns.map((campaign: Json) => <div key={campaign.programId}>
                  <strong>{campaign.programName}</strong>
                  <small className="table-subline">Joined: {formatDate(campaign.joinedAt)} · First post: {formatDate(campaign.firstPostAt)}</small>
                  <small className="table-subline">Trial: {campaign.trial?.state ?? "None"} · Warm-up: {campaign.warmup?.submitted ? formatDate(campaign.warmup.submittedAt) : campaign.warmup ? "Not submitted" : "Unavailable"}</small>
                  {campaign.discordChannelId ? <small className="table-subline">Creator channel: {campaign.discordChannelId}</small> : null}
                  {campaign.coach ? <small className="table-subline">Coach: {campaign.coach.name} · Assigned: {formatDate(campaign.coach.assignedAt)}{campaign.coach.discordChannelId ? ` · Channel: ${campaign.coach.discordChannelId}` : ""}</small> : null}
                </div>)}</details> : "—"}</td><td>{handles.length ? handles.slice(0, 2).map((handle: Json) => `@${handle.handle}`).join(", ") : "—"}</td><td>{creator.phone ? String(creator.phone) : "—"}</td></tr>;
              })}
            </tbody></table></div>
          ) : <Empty title="No contracted creators" body="The key is connected; this test company has no creator rows yet." />}
        </div>

        <div className="account-panel">
          <SectionTitle kicker="Tracked accounts" title="Handle-level performance" />
          {resources.accounts.status === "error" ? (
            <ErrorState title="This endpoint is broken upstream" body="The API returns 500 with its documented defaults and totalViews sort." onRetry={() => void loadResource("accounts")} />
          ) : accounts.length ? accounts.slice(0, 8).map((account: Json) => (
            <div className="account-row" key={`${account.platform}-${account.handle}`}><PlatformMark platform={account.platform} /><div><strong>@{account.handle}</strong><span>{compact.format(number(account.totalViews))} views · {account.totalPosts} posts · {cpmLabel(account.cpm)}</span></div><b>{number(account.engagementRate).toFixed(1)}%</b></div>
          )) : <Empty title="No tracked accounts" body="Accounts will roll up here after posts arrive." />}
        </div>
      </section>
    </div>
  );
}

function Money({ resources, loadResource }: { resources: Record<ResourceKey, Resource>; loadResource: (key: ResourceKey) => Promise<void> }) {
  const stats = payload(resources.payoutStats);
  const pendingPayload = resources.pending.data ?? {};
  const pending = rows(resources.pending);
  const payoutRows = rows(resources.payouts);

  return (
    <div className="view-stack enter">
      <section className="money-hero">
        <div className="balance-block">
          <span>Available to pay</span>
          <strong>{usd.format(number(stats.availableBalance))}</strong>
          <small>Launchpoint wallet · {stats.currency || "USD"}</small>
        </div>
        <div className="money-facts">
          <div><span>Total owed</span><strong>{usd.format(number(stats.totalOwed))}</strong></div>
          <div><span>Lifetime funded</span><strong>{usd.format(number(stats.lifetimeDeposits))}</strong></div>
          <div><span>Lifetime paid</span><strong>{usd.format(number(stats.lifetimePaidOut))}</strong></div>
        </div>
      </section>

      <section className="overview-grid money-grid">
        <div className="table-panel span-two">
          <SectionTitle kicker="Upcoming money" title="Pending creator payouts" action={<Badge tone="violet">{pendingPayload.summary?.totalPending ?? 0} open</Badge>} />
          {pending.length ? (
            <div className="data-table-wrap"><table className="data-table"><thead><tr><th>Creator</th><th>Program</th><th>Due</th><th>Delivery</th><th>Amount</th></tr></thead><tbody>{pending.map((item: Json) => <tr key={item.id}><td><strong>{item.creatorName}</strong><small className="table-subline">{item.hasStripeAccount ? "Ready to receive" : "Needs payout setup"}</small></td><td>{item.programName}</td><td><Badge tone={item.isOverdue ? "bad" : item.isDue ? "warm" : "neutral"}>{item.isOverdue ? "Overdue" : formatDate(item.dueDate)}</Badge></td><td>{number(item.deliveryPercentage).toFixed(0)}%</td><td className="numeric"><strong>{usd.format(number(item.amount))}</strong></td></tr>)}</tbody></table></div>
          ) : <Empty title="Nothing waiting to be paid" body="Pending contract payouts will appear here with delivery progress." />}
        </div>

        <div className="payout-summary-panel">
          <SectionTitle kicker="Readiness" title="Payout queue" />
          <div className="queue-stat"><strong>{pendingPayload.summary?.readyToPay ?? 0}</strong><span>ready to pay</span></div>
          <div className="queue-stat"><strong>{pendingPayload.summary?.needsSetup ?? 0}</strong><span>need setup</span></div>
          <div className="queue-stat"><strong>{pendingPayload.summary?.overdueCount ?? 0}</strong><span>overdue</span></div>
          <div className="queue-total"><span>Total open</span><strong>{usd.format(number(pendingPayload.summary?.totalAmount))}</strong></div>
        </div>
      </section>

      <section className="table-panel">
        <SectionTitle kicker="Wallet ledger" title="Every credit and debit" />
        {resources.payouts.status === "error" ? (
          <ErrorState title="Wallet activity is broken upstream" body="The endpoint returns 500 with no filters and with valid pagination. Wallet stats and pending payouts still work." onRetry={() => void loadResource("payouts")} />
        ) : payoutRows.length ? (
          <div className="data-table-wrap"><table className="data-table"><thead><tr><th>Description</th><th>Creator</th><th>Status</th><th>Date</th><th>Amount</th></tr></thead><tbody>{payoutRows.map((item: Json) => <tr key={item.id}><td>{item.description}</td><td>{item.creatorName || "—"}</td><td><Badge tone={item.status === "confirmed" ? "good" : "warm"}>{item.status}</Badge></td><td>{formatDate(item.createdAt)}</td><td className="numeric"><strong>{usd.format(number(item.amount))}</strong></td></tr>)}</tbody></table></div>
        ) : <Empty title="No wallet activity" body="Credits and debits will build the ledger here." />}
      </section>
    </div>
  );
}

function ProgramRelayFormats({ programId }: { programId: string }) {
  const [page, setPage] = useState(1);
  const [revision, setRevision] = useState(0);
  const [state, setState] = useState<Resource>({ status: "loading" });
  useEffect(() => {
    const controller = new AbortController();
    setState({ status: "loading" });
    void callApi(`/programs/${encodeURIComponent(programId)}/relay-formats?page=${page}`, { signal: controller.signal })
      .then(({ data }) => {
        if (!controller.signal.aborted) setState({ status: "ready", data });
      })
      .catch((error: Error) => {
        if (!controller.signal.aborted) setState({ status: "error", error: error.message });
      });
    return () => controller.abort();
  }, [page, programId, revision]);

  const formats = rows(state);
  return (
    <section className="table-panel">
      <SectionTitle kicker="Relay production" title="Relay formats" />
      {state.status === "loading" ? <div className="loading-block"><LoaderCircle className="spin" /> Reading Relay formats…</div> : state.status === "error" ? (
        <ErrorState title="Relay formats failed to load" body={state.error ?? "Unknown error"} onRetry={() => setRevision((value) => value + 1)} />
      ) : formats.length ? (
        <div className="data-table-wrap"><table className="data-table">
          <thead><tr><th>Format</th><th>Setup</th><th>Production</th><th>Last revision</th><th>Layout and clips</th></tr></thead>
          <tbody>{formats.map((format: Json) => (
            <tr key={format.id}>
              <td><strong>{format.name ?? "Untitled format"}</strong><small className="table-subline">{format.status} · {format.shownInApp ? "Shown in app" : "Not shown in app"}</small></td>
              <td>{format.setupComplete === null ? "Not assessed" : format.setupComplete ? "Complete" : "Incomplete"}{format.setupIssues?.length ? <small className="table-subline">{format.setupIssues.map((issue: string) => issue.replaceAll("_", " ")).join(", ")}</small> : null}</td>
              <td>{format.deliveredPackageCount} delivered<small className="table-subline">{format.verifiedPostCount} verified posts</small></td>
              <td>{format.lastEditedBy?.name ?? "Editor unknown"}<small className="table-subline">{formatDate(format.lastEditedAt)}</small></td>
              <td>{format.layout.editingMode === "auto" ? "Auto edit" : format.layout.editingMode === "human" ? "Human edit" : "No layout"}<small className="table-subline">{format.included.clips.length} clips · {format.included.exampleVideoUrls.length} examples</small>
                <details><summary>View specifications</summary>
                  {format.layout.autoEdit ? <pre>{JSON.stringify(format.layout.autoEdit, null, 2)}</pre> : null}
                  <ol>{format.included.clips.map((clip: Json) => <li key={clip.position}>
                    <strong>{clip.inputKind} · {clip.captureMethod.replaceAll("_", " ")} · {clip.minAssetCount} minimum assets</strong>
                    {clip.script ? <small className="table-subline">Script: {clip.script}</small> : null}
                    {clip.directions ? <small className="table-subline">Directions: {clip.directions}</small> : null}
                    {clip.introScript ? <small className="table-subline">Intro script: {clip.introScript}</small> : null}
                    {clip.introDirections ? <small className="table-subline">Intro directions: {clip.introDirections}</small> : null}
                  </li>)}</ol>
                  {format.included.exampleVideoUrls.map((url: string) => <small key={url} className="table-subline">{url}</small>)}
                </details>
              </td>
            </tr>
          ))}</tbody>
        </table></div>
      ) : <Empty title={state.data?.hasRelayFormats ? "No formats on this page" : "No Relay formats"} body={state.data?.hasRelayFormats ? "Go back to see the earlier formats." : "This program does not have Relay formats."} />}
      {state.status === "ready" && (page > 1 || state.data?.totalPages > 1) ? (
        <SectionTitle kicker={`Page ${page} of ${state.data?.totalPages ?? 0}`} title="Format pages" action={<><button className="text-button" disabled={page <= 1} onClick={() => setPage(page - 1)}>Previous</button><button className="text-button" disabled={page >= state.data?.totalPages} onClick={() => setPage(page + 1)}>Next</button></>} />
      ) : null}
    </section>
  );
}

function ProgramDailyTotals({ programId }: { programId: string }) {
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");
  const [state, setState] = useState<Resource>({ status: "idle" });
  const load = async () => {
    setState({ status: "loading" });
    try {
      const search = new URLSearchParams({ programId, fromDate, toDate, groupBy: "day" });
      const { data } = await callApi(`/analytics/overview?${search}`);
      setState({ status: "ready", data });
    } catch (error) {
      setState({ status: "error", error: error instanceof Error ? error.message : "Unknown error" });
    }
  };
  const daily = payload(state).daily;
  return (
    <section className="table-panel">
      <SectionTitle kicker="Program performance" title="Daily totals by publish date" />
      <form className="field-pair" onSubmit={(event) => { event.preventDefault(); void load(); }}>
        <label>From <input type="date" value={fromDate} onChange={(event) => setFromDate(event.target.value)} required /></label>
        <label>Through <input type="date" min={fromDate} value={toDate} onChange={(event) => setToDate(event.target.value)} required /></label>
        <button className="text-button" disabled={state.status === "loading"}>Read daily totals</button>
      </form>
      {state.status === "loading" ? <div className="loading-block"><LoaderCircle className="spin" /> Reading daily totals…</div> : null}
      {state.status === "error" ? <ErrorState title="Daily totals failed" body={state.error ?? "Unknown error"} /> : null}
      {state.status === "ready" && !Array.isArray(daily) ? <Empty title="Daily totals unavailable" body="The API did not return a daily series." /> : null}
      {Array.isArray(daily) ? <div className="data-table-wrap"><table className="data-table"><thead><tr><th>New York day</th><th>Posts</th><th>Lifetime views</th><th>CPM</th></tr></thead><tbody>
        {daily.map((day: Json) => <tr key={day.date}><td>{day.date}</td><td>{whole.format(day.posts)}</td><td>{whole.format(day.views)}</td><td>{day.cpm == null ? "—" : cpmLabel(day.cpm)}</td></tr>)}
      </tbody></table></div> : null}
    </section>
  );
}

function coachPayStructureLabel(value: unknown) {
  if (value === "flat") return "Flat";
  if (value === "incentive") return "Incentive";
  if (value === "acu") return "ACU";
  return "—";
}

function ProgramCoaches({ programId }: { programId: string }) {
  const [page, setPage] = useState(1);
  const [revision, setRevision] = useState(0);
  const [state, setState] = useState<Resource>({ status: "loading" });

  useEffect(() => {
    const controller = new AbortController();
    setState({ status: "loading" });
    void callApi(`/programs/${encodeURIComponent(programId)}/coaches?page=${page}&limit=10`, { signal: controller.signal })
      .then(({ data }) => {
        if (!controller.signal.aborted) setState({ status: "ready", data });
      })
      .catch((error: Error) => {
        if (!controller.signal.aborted) setState({ status: "error", error: error.message });
      });
    return () => controller.abort();
  }, [page, programId, revision]);

  const coaches = rows(state);
  const totalPages = payload(state).totalPages ?? 0;
  return (
    <section className="table-panel">
      <SectionTitle kicker="Program team" title="Coaches and Campaign Managers" />
      {state.status === "loading" ? <div className="loading-block"><LoaderCircle className="spin" /> Reading program coaches…</div> : state.status === "error" ? (
        <ErrorState title="Program coaches failed to load" body={state.error ?? "Unknown error"} onRetry={() => setRevision((value) => value + 1)} />
      ) : coaches.length ? (
        <div className="data-table-wrap"><table className="data-table">
          <thead><tr><th>Name</th><th>Role</th><th>Pay structure</th><th>Next pay structure</th><th>Estimated ACUs</th></tr></thead>
          <tbody>{coaches.map((coach: Json, index: number) => (
            <tr key={coach.id || index}>
              <td><strong>{coach.name || "Name unavailable"}</strong>{coach.id ? <details><summary>Coach ID</summary><code>{coach.id}</code></details> : null}</td>
              <td>{coach.roleTitle === "campaign_manager" ? "Campaign Manager" : coach.roleTitle === "coach" ? "Coach" : "—"}</td>
              <td>{coachPayStructureLabel(coach.payStructure)}</td>
              <td>{coachPayStructureLabel(coach.nextPayStructure?.type)}{coach.nextPayStructure?.startsAt ? <small className="table-subline">{formatDate(coach.nextPayStructure.startsAt, true)}</small> : null}</td>
              <td>{Number.isFinite(coach.estimatedActiveCreatorUnits) ? coach.estimatedActiveCreatorUnits.toLocaleString("en-US", { maximumFractionDigits: 20 }) : "—"}</td>
            </tr>
          ))}</tbody>
        </table></div>
      ) : <Empty title="No coaches on this page" body="This page has no started, unended engagements." />}
      {state.status === "ready" && (page > 1 || totalPages > 1) ? (
        <SectionTitle kicker={`Page ${page}${totalPages >= page ? ` of ${totalPages}` : ""}`} title="Coach roster pages" action={<><button className="text-button" disabled={page <= 1} onClick={() => setPage(page - 1)}>Previous</button><button className="text-button" disabled={page >= totalPages} onClick={() => setPage(page + 1)}>Next</button></>} />
      ) : null}
    </section>
  );
}

function Programs({ resources, loadResource }: { resources: Record<ResourceKey, Resource>; loadResource: (key: ResourceKey) => Promise<void> }) {
  const programs = rows(resources.programs);
  const contracts = rows(resources.contracts);
  const [selectedProgram, setSelectedProgram] = useState<string>(programs[0]?.id ?? "");
  const [expiresInDays, setExpiresInDays] = useState(7);
  const [maxUses, setMaxUses] = useState(25);
  const [inviteState, setInviteState] = useState<Resource>({ status: "idle" });
  const [copied, setCopied] = useState(false);
  const [leaderboardState, setLeaderboardState] = useState<Resource>({ status: "idle" });
  const [leaderboardRefresh, setLeaderboardRefresh] = useState(0);

  useEffect(() => {
    if (!selectedProgram && programs[0]?.id) setSelectedProgram(programs[0].id);
  }, [programs, selectedProgram]);

  useEffect(() => {
    let active = true;
    if (!selectedProgram) {
      setLeaderboardState({ status: "idle" });
      return () => {
        active = false;
      };
    }
    setLeaderboardState({ status: "loading" });
    void callApi(`/analytics/leaderboard?program=${encodeURIComponent(selectedProgram)}`)
      .then((result) => {
        if (active) setLeaderboardState({ status: "ready", data: result.data, latencyMs: result.latencyMs, rateRemaining: result.rateRemaining });
      })
      .catch((caught: Error) => {
        if (active) setLeaderboardState({ status: "error", error: caught.message });
      });
    return () => {
      active = false;
    };
  }, [leaderboardRefresh, selectedProgram]);

  const createInvite = async () => {
    if (!selectedProgram) return;
    setInviteState({ status: "loading" });
    try {
      const result = await callApi(`/programs/${encodeURIComponent(selectedProgram)}/invite`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ expiresInDays, maxUses }),
      });
      setInviteState({ status: "ready", data: result.data });
    } catch (caught) {
      setInviteState({ status: "error", error: (caught as Error).message });
    }
  };

  const invite = inviteState.data ?? {};
  const copyInvite = async () => {
    if (!invite.link) return;
    await navigator.clipboard.writeText(invite.link);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1500);
  };
  const leaderboard = payload(leaderboardState);
  const leaders = Array.isArray(leaderboard.topCreators) ? leaderboard.topCreators : [];
  const leaderboardSummary = leaderboard.summary ?? {};
  const selectedProgramName = programs.find((program: Json) => program.id === selectedProgram)?.name ?? "Selected program";

  return (
    <div className="view-stack enter">
      <section className="program-hero"><div><span className="eyebrow">Campaign command</span><h2>Programs turn attention into a system.</h2><p>Read the campaign roster, inspect every contract, and create controlled invite links.</p></div><div className="program-score"><strong>{programs.length}</strong><span>programs visible to this key</span></div></section>

      <section className="program-grid">
        <div className="table-panel span-two">
          <SectionTitle kicker="Program roster" title="Campaigns and their state" action={<button className="text-button" onClick={() => void loadResource("programs")}><RefreshCw size={14} /> Refresh</button>} />
          {programs.length ? <div className="program-list">{programs.map((program: Json, index: number) => <button key={program.id} className={selectedProgram === program.id ? "selected" : ""} onClick={() => setSelectedProgram(program.id)}><span className="program-number">{String(index + 1).padStart(2, "0")}</span><div><strong>{program.name}</strong><small>{program.description || "No description"}</small></div><Badge tone={program.status === "active" ? "good" : "neutral"}>{program.status}</Badge><ChevronRight size={16} /></button>)}</div> : <Empty title="No programs found" body="Create a program in Launchpoint to use campaign routes." />}
        </div>

        <div className="invite-panel">
          <div className="invite-icon"><Link2 size={20} /></div>
          <span className="eyebrow">Invite-link maker</span>
          <h3>Open the door, with limits.</h3>
          <p>This writes a new invite link to the selected program.</p>
          <label>Program<select value={selectedProgram} onChange={(event) => setSelectedProgram(event.target.value)}>{programs.map((program: Json) => <option key={program.id} value={program.id}>{program.name}</option>)}</select></label>
          <div className="field-pair"><label>Expires<input type="number" min={1} max={90} value={expiresInDays} onChange={(event) => setExpiresInDays(Number(event.target.value))} /><small>days</small></label><label>Max uses<input type="number" min={1} value={maxUses} onChange={(event) => setMaxUses(Number(event.target.value))} /></label></div>
          <button className="primary-button" onClick={() => void createInvite()} disabled={!selectedProgram || inviteState.status === "loading"}>{inviteState.status === "loading" ? <LoaderCircle size={16} className="spin" /> : <Send size={16} />} Create invite link</button>
          {inviteState.status === "error" ? <ErrorState title="Invite failed" body={inviteState.error ?? "Unknown error"} /> : null}
          {invite.link ? <div className="invite-result"><CircleCheck size={17} /><div><strong>Invite ready</strong><span>{formatDate(invite.expiresAt, true)} · {invite.maxUses} uses</span></div><button onClick={() => void copyInvite()} aria-label="Copy invite link">{copied ? <Check size={16} /> : <Copy size={16} />}</button></div> : null}
        </div>
      </section>

      {selectedProgram ? <ProgramCoaches key={`coaches-${selectedProgram}`} programId={selectedProgram} /> : null}

      {selectedProgram ? <ProgramRelayFormats key={`relay-${selectedProgram}`} programId={selectedProgram} /> : null}

      {selectedProgram ? <ProgramDailyTotals key={`daily-${selectedProgram}`} programId={selectedProgram} /> : null}

      <section className="table-panel leaderboard-panel">
        <SectionTitle kicker="Program leaderboard" title={`${selectedProgramName} rankings`} action={<button className="text-button" onClick={() => setLeaderboardRefresh((value) => value + 1)} disabled={!selectedProgram || leaderboardState.status === "loading"}><RefreshCw size={14} /> Refresh</button>} />
        {selectedProgram ? (
          <div className="leaderboard-summary">
            <div><span>Creators</span><strong>{whole.format(number(leaderboardSummary.uniqueCreators))}</strong></div>
            <div><span>Total views</span><strong>{compact.format(number(leaderboardSummary.totalViews))}</strong></div>
            <div><span>Platform posts</span><strong>{whole.format(number(leaderboardSummary.totalPosts))}</strong></div>
            <div><span>Source videos</span><strong>{whole.format(number(leaderboardSummary.totalSourceVideos))}</strong></div>
          </div>
        ) : null}
        {leaderboardState.status === "loading" ? <div className="loading-block"><LoaderCircle className="spin" /> Reading program rankings…</div> : leaderboardState.status === "error" ? <ErrorState title="Leaderboard failed" body={leaderboardState.error ?? "Unknown error"} onRetry={() => setLeaderboardRefresh((value) => value + 1)} /> : leaders.length ? (
          <div className="data-table-wrap"><table className="data-table"><thead><tr><th>Rank</th><th>Creator</th><th>Views</th><th>Platform posts</th><th>Source videos</th></tr></thead><tbody>{leaders.map((creator: Json, index: number) => <tr key={creator.id}><td><span className="leaderboard-rank">{String(index + 1).padStart(2, "0")}</span></td><td><strong>{creator.name}</strong></td><td className="numeric"><strong>{compact.format(number(creator.totalViews))}</strong></td><td className="numeric">{whole.format(number(creator.totalPosts))}</td><td className="numeric">{whole.format(number(creator.totalSourceVideos))}</td></tr>)}</tbody></table></div>
        ) : <Empty title={selectedProgram ? "No ranked creators yet" : "Choose a program"} body={selectedProgram ? "Creators appear after the program has tracked posts." : "Select a visible program to load its leaderboard."} />}
      </section>

      <section className="table-panel">
        <SectionTitle kicker="Contract ledger" title="Creator agreements, without payment secrets" action={<Badge tone="neutral">{resources.contracts.data?.total ?? contracts.length} total</Badge>} />
        {contracts.length ? <div className="data-table-wrap"><table className="data-table"><thead><tr><th>Contract</th><th>Creator</th><th>Platform</th><th>Status</th><th>Starts</th><th>Ends</th></tr></thead><tbody>{contracts.map((contract: Json) => <tr key={contract.id}><td><strong>{contract.contractName || contract.position}</strong><small className="table-subline">{contract.contractType || "Standard"}</small></td><td>{contract.contractorName || "—"}</td><td>{contract.platform ? <span className="inline-platform"><PlatformMark platform={contract.platform} /> {contract.handle ? `@${contract.handle}` : contract.platform}</span> : "—"}</td><td><Badge tone={contract.status === "active" ? "good" : "neutral"}>{contract.status}</Badge></td><td>{formatDate(contract.startsAt)}</td><td>{formatDate(contract.expiresAt)}</td></tr>)}</tbody></table></div> : <Empty title="No contracts in this company" body="Contract metadata will appear here when creators join a program." />}
      </section>
    </div>
  );
}

function ApiLab({ resources }: { resources: Record<ResourceKey, Resource> }) {
  const [selected, setSelected] = useState<Endpoint>(ENDPOINTS[0]);
  const [path, setPath] = useState(ENDPOINTS[0].path);
  const [query, setQuery] = useState(ENDPOINTS[0].defaultQuery ?? "");
  const [body, setBody] = useState(ENDPOINTS[0].defaultBody ?? "");
  const [confirmedWrite, setConfirmedWrite] = useState(false);
  const [run, setRun] = useState<{ status: "idle" | "loading" | "ready" | "error"; result?: Json; error?: string }>({ status: "idle" });
  const [endpointFilter, setEndpointFilter] = useState("");
  const [rejectionReasons, setRejectionReasons] = useState<MediaRejectionReason[]>([]);
  const [rejectionMessage, setRejectionMessage] = useState("");
  const [rejectionRevisionId, setRejectionRevisionId] = useState("");
  const isMediaRejection = selected.path === "/media/{id}/reject";
  const rejectionPreview = [rejectionMessage.trim(), ...rejectionReasons.map((reason) => MEDIA_REJECTION_PROMPTS.find((prompt) => prompt.id === reason)?.message)].filter(Boolean).join("\n\n");

  const selectEndpoint = (endpoint: Endpoint) => {
    setSelected(endpoint);
    setPath(endpoint.path);
    setQuery(endpoint.defaultQuery ?? "");
    setBody(endpoint.defaultBody ?? "");
    setConfirmedWrite(false);
    setRejectionReasons([]);
    setRejectionMessage("");
    setRejectionRevisionId("");
    setRun({ status: "idle" });
  };

  const runEndpoint = async () => {
    if (`${path}?${query}`.includes("{")) {
      setRun({ status: "error", error: "Replace the {id} part with a real ID first." });
      return;
    }
    if (selected.writes && !confirmedWrite) {
      setRun({ status: "error", error: "Confirm the write before running this endpoint." });
      return;
    }
    if (isMediaRejection && (rejectionPreview.length === 0 || rejectionPreview.length > 1000)) {
      setRun({ status: "error", error: "Choose a reason or write a message. Combined feedback must be 1–1000 characters." });
      return;
    }
    setRun({ status: "loading" });
    try {
      const fullPath = `${path}${query ? `?${query.replace(/^\?/, "")}` : ""}`;
      const requestBody = isMediaRejection ? JSON.stringify({
        ...(rejectionReasons.length ? { reasons: rejectionReasons } : {}),
        ...(rejectionMessage.trim() ? { message: rejectionMessage.trim() } : {}),
        ...(rejectionRevisionId.trim() ? { revisionId: rejectionRevisionId.trim() } : {}),
      }) : body || "{}";
      const result = await callApi(fullPath, selected.method === "POST" ? { method: "POST", headers: { "content-type": "application/json" }, body: requestBody } : undefined);
      setRun({ status: "ready", result });
    } catch (caught) {
      const error = caught as Error & { result?: Json };
      setRun({ status: "error", error: error.message, result: error.result });
    }
  };

  const shownEndpoints = ENDPOINTS.filter((endpoint) => `${endpoint.method} ${endpoint.path} ${endpoint.name}`.toLowerCase().includes(endpointFilter.toLowerCase()));
  const groups = Array.from(new Set(shownEndpoints.map((endpoint) => endpoint.group)));
  const rateRemaining = Object.values(resources).find((resource) => resource.rateRemaining)?.rateRemaining;

  return (
    <div className="view-stack enter">
      <section className="lab-hero">
        <div><span className="eyebrow">OpenAPI, made tangible</span><h2>{ENDPOINTS.length} doors.<br />One honest test bench.</h2><p>The key stays server-side. Pick a route, shape the request, and see the real response.</p></div>
        <div className="lab-stamp"><Code2 size={24} /><strong>v1</strong><span>200 req/min</span><small>{rateRemaining ?? "—"} last seen remaining</small></div>
      </section>

      <section className="lab-grid">
        <div className="endpoint-index">
          <div className="endpoint-search"><Search size={15} /><input value={endpointFilter} onChange={(event) => setEndpointFilter(event.target.value)} placeholder="Find an endpoint" aria-label="Find an endpoint" /></div>
          {groups.map((group) => <div className="endpoint-group" key={group}><span>{group}</span>{shownEndpoints.filter((endpoint) => endpoint.group === group).map((endpoint) => <button key={`${endpoint.method}-${endpoint.path}`} className={selected === endpoint ? "selected" : ""} onClick={() => selectEndpoint(endpoint)}><Badge tone={endpoint.method === "GET" ? "good" : "violet"}>{endpoint.method}</Badge><div><strong>{endpoint.name}</strong><small>{endpoint.path}</small></div></button>)}</div>)}
        </div>

        <div className="request-builder">
          <div className="request-head"><div><Badge tone={selected.method === "GET" ? "good" : "violet"}>{selected.method}</Badge><span>{selected.group}</span></div><h3>{selected.name}</h3><p>{selected.description}</p></div>
          <label>Path<input value={path} onChange={(event) => setPath(event.target.value)} spellCheck={false} /></label>
          <label>Query string<input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="page=1&limit=10" spellCheck={false} /></label>
          {isMediaRejection ? <>
            <fieldset className="rejection-reasons"><legend>Preset reasons</legend>{MEDIA_REJECTION_PROMPTS.map((prompt) => <label key={prompt.id}><input type="checkbox" checked={rejectionReasons.includes(prompt.id)} onChange={(event) => setRejectionReasons((current) => event.target.checked ? [...current, prompt.id] : current.filter((reason) => reason !== prompt.id))} /><span>{prompt.label}</span></label>)}</fieldset>
            <label>Custom message (optional)<textarea value={rejectionMessage} onChange={(event) => setRejectionMessage(event.target.value)} rows={3} maxLength={1000} /></label>
            <label>Revision ID (optional)<input value={rejectionRevisionId} onChange={(event) => setRejectionRevisionId(event.target.value)} placeholder="revisionId from Get media" /></label>
            <div className="rejection-preview"><strong>Creator feedback · {rejectionPreview.length}/1000 characters</strong><p>{rejectionPreview || "Choose a preset reason or write your message."}</p></div>
          </> : selected.method === "POST" ? <label>JSON body<textarea value={body} onChange={(event) => setBody(event.target.value)} rows={6} spellCheck={false} /></label> : null}
          {selected.writes ? <label className="write-confirm"><input type="checkbox" checked={confirmedWrite} onChange={(event) => setConfirmedWrite(event.target.checked)} /><span><strong>{selected.writes.confirm}</strong><small>{selected.writes.hint}</small></span></label> : null}
          <button className="run-button" onClick={() => void runEndpoint()} disabled={run.status === "loading"}>{run.status === "loading" ? <LoaderCircle size={17} className="spin" /> : <Play size={17} />} Run request <span>⌘ ↵</span></button>
        </div>

        <div className="response-viewer">
          <div className="response-bar"><span>Response</span>{run.result ? <div><Badge tone={run.result.ok ? "good" : "bad"}>{run.result.status}</Badge><small>{run.result.latencyMs} ms</small></div> : null}</div>
          {run.status === "idle" ? <div className="response-empty"><Code2 size={24} /><strong>Ready when you are</strong><span>The live response will appear here.</span></div> : run.status === "loading" ? <div className="response-empty"><LoaderCircle size={24} className="spin" /><strong>Calling Launchpoint</strong><span>Your key is being added on the server.</span></div> : <pre>{JSON.stringify(run.result?.data ?? { error: run.error }, null, 2)}</pre>}
        </div>
      </section>

      {run.status === "ready" && run.result?.ok ? <ReviewAuditResult endpoint={selected.path} response={run.result.data} /> : null}

      <section className="audit-panel">
        <SectionTitle kicker="Latest recorded audit" title={LATEST_AUDIT.failed ? `${LATEST_AUDIT.passed} passed. ${LATEST_AUDIT.failed} need work.` : `${LATEST_AUDIT.passed} passed. Every tested route was healthy.`} action={<span className="audit-date">Tested {formatDate(LATEST_AUDIT.ranAt, true)}</span>} />
        <div className="audit-summary"><div className="audit-ring" style={{ "--audit-progress": `${(LATEST_AUDIT.passed / LATEST_AUDIT.total) * 360}deg` } as React.CSSProperties}><strong>{Math.round((LATEST_AUDIT.passed / LATEST_AUDIT.total) * 100)}%</strong></div><div><strong>Recorded against the live API with the test key.</strong><p>All {LATEST_AUDIT.total} feature checks passed. All {LATEST_AUDIT.authGuardsTotal} missing-key checks also returned the expected error shape. Run <code>pnpm audit:api</code> to include newly configured routes.</p></div></div>
        <div className="audit-table-wrap"><table className="audit-table"><thead><tr><th>Result</th><th>Route</th><th>Status</th><th>Time</th><th>What was checked</th></tr></thead><tbody>{LATEST_AUDIT.results.map((item) => <tr key={`${item.method}-${item.path}`} className={item.ok ? "" : "failed"}><td>{item.ok ? <CircleCheck size={17} /> : <CircleAlert size={17} />}</td><td><Badge tone={item.method === "GET" ? "good" : "violet"}>{item.method}</Badge><code>{item.path}</code></td><td><Badge tone={item.ok ? "good" : "bad"}>{item.status}</Badge></td><td>{item.latencyMs} ms</td><td>{item.note}</td></tr>)}</tbody></table></div>
      </section>
    </div>
  );
}
