export type Endpoint = {
  method: "GET" | "POST";
  path: string;
  group: "Programs" | "Posts" | "Analytics" | "Payouts" | "Creators" | "Contracts" | "Onboarding" | "Media";
  name: string;
  description: string;
  deprecated?: true;
  defaultQuery?: string;
  defaultBody?: string;
  /** Set on a request that changes data: the checkbox text the user must tick first. */
  writes?: { confirm: string; hint: string };
};

export const ENDPOINTS: Endpoint[] = [
  { method: "GET", path: "/media", group: "Media", name: "Review media queue", description: "Media waiting for review in one program. Open an item and review its current revision before making a decision. Each item includes the assigned format brief (id and current title), or null if the brief is missing or hidden. Use status=approved&includeTrackingCode=true to list media ready for ads: each item then has trackingCode and fileName, the whole name to give the downloaded file (launchpoint-{handle}-{trackingCode}.mp4).", defaultQuery: "programId={programId}&status=pending_review&page=1&limit=10" },
  { method: "GET", path: "/media/{id}", group: "Media", name: "Get media for review", description: "Current media, revisionId, review status, and saved rejectionComments. Each item includes the assigned format brief (id and current title), or null if the brief is missing or hidden. Media links require workspace media access. Add includeTrackingCode=true for trackingCode and fileName: the read creates the code for approved media that has none, when self-launched ads are on; otherwise it is null. Without the parameter the read changes nothing." },
  { method: "POST", path: "/media/{id}/reject", group: "Media", name: "Reject media", description: "Choose preset reasons, write a custom message, or use both. The trimmed message comes first, followed by each selected prompt. The combined text must be 1–1000 characters. This sends feedback to the creator. Supply the revisionId you reviewed to guard against a newer revision.", writes: { confirm: "I understand this rejects the media and notifies the creator", hint: "Review the video and feedback before you send." } },
  { method: "GET", path: "/programs", group: "Programs", name: "List programs", description: "Campaigns with status, search, and pagination.", defaultQuery: "page=1&limit=10" },
  { method: "GET", path: "/programs/{id}/coaches", group: "Programs", name: "List program coaches", description: "Active Coaches and Campaign Managers with names, roles, pay structures, scheduled changes, and current-cycle ACUs. No monetary amounts.", defaultQuery: "page=1&limit=10" },
  { method: "GET", path: "/programs/{id}/relay-formats", group: "Programs", name: "List Relay formats", description: "Production formats and progress for a visible program.", defaultQuery: "page=1&limit=25" },
  { method: "GET", path: "/posts/excluded", group: "Posts", name: "List excluded posts", description: "Removed posts on visible programs, newest removal first, including deleted posts. Shows removal time, source, workspace, excludedBy, and the post's views when it was removed. Filter by programId, creatorId, fromDate, and toDate.", defaultQuery: "programId={programId}&page=1&limit=10" },
  { method: "GET", path: "/onboarding/proofs", group: "Onboarding", name: "Review account proofs", description: "Proofs for one program, with reviewedBy and reviewedAt. Use status=approved, rejected, or pending_review. Actor IDs are stable within the requesting workspace; a missing name does not mean a missing actor.", defaultQuery: "programId={programId}&status=approved&page=1&limit=10" },
  { method: "GET", path: "/onboarding/{creatorId}", group: "Onboarding", name: "Creator onboarding decisions", description: "Account requirements and creator checklist decisions, with source, time, and actor. Supply an opaque creator ID from this workspace. Automated checks do not imply a human review.", defaultQuery: "programId={programId}" },
  { method: "GET", path: "/posts", group: "Posts", name: "List posts", description: "Tracked content with program, creator, platform, and date filters. Includes confirmation: time, views, and confirmedBy. Includes adCodeStatus (verified or submitted for unexpired codes; otherwise null). The code itself is not returned.", defaultQuery: "page=1&limit=10" },
  { method: "GET", path: "/posts/{id}", group: "Posts", name: "Get post", description: "A post, its creator, program, contract, payment, current metrics, and latest confirmation (actor, time, highest-platform views; null when not confirmed). Includes adCodeStatus (verified or submitted for unexpired codes; otherwise null). The code itself is not returned." },
  { method: "POST", path: "/posts/{id}/ad-code-request", group: "Posts", name: "Request ad code", deprecated: true, description: "Connect an ad account in Portal → Integrations → Ad accounts, then use POST /api/v1/ads when available. Until then, use Run Ad in the Portal. This request still asks the creator for a post's ad code only when the post owes no code (adCodeState not_requested or declined). It returns adCodeState, requestOpened, and deprecationNote, never the code itself.", writes: { confirm: "I understand this asks the creator for the code and notifies them", hint: "A repeat changes nothing. The creator can decline." } },
  { method: "GET", path: "/posts/{id}/metrics-history", group: "Posts", name: "Post metrics history", description: "Daily metric snapshots, deltas, and growth.", defaultQuery: "days=30&limit=30" },
  { method: "GET", path: "/posts/{id}/analysis", group: "Posts", name: "Post analysis", description: "Storyboard scenes plus organic and paid retention." },
  { method: "POST", path: "/posts/export", group: "Posts", name: "Export posts", description: "Download matching post data as CSV.", defaultBody: '{\n  "selectedIds": []\n}' },
  { method: "GET", path: "/analytics/kpis", group: "Analytics", name: "Comprehensive KPIs", description: "Program, contract, post, and creator status totals." },
  { method: "GET", path: "/analytics/videos", group: "Analytics", name: "Tracked videos", description: "Sortable content analytics, CPM, and portfolio totals.", defaultQuery: "page=1&limit=10&sortBy=views&sortOrder=desc" },
  { method: "GET", path: "/analytics/accounts", group: "Analytics", name: "Tracked accounts", description: "Performance and CPM rolled up by creator handle.", defaultQuery: "page=1&limit=10&sortBy=totalViews&sortOrder=desc" },
  { method: "GET", path: "/analytics/overview", group: "Analytics", name: "Analytics overview", description: "Summary with CPM, top posts, top creators, and platform mix. Pass programId, groupBy=day, fromDate, and toDate for daily published totals." },
  { method: "GET", path: "/analytics/leaderboard", group: "Analytics", name: "Program leaderboard", description: "All-time program totals and creators ranked by current views.", defaultQuery: "program={id}" },
  { method: "GET", path: "/analytics/recruitment", group: "Analytics", name: "Recruitment analytics", description: "Daily invite, response, and response-rate activity." },
  { method: "POST", path: "/programs/{id}/invite", group: "Programs", name: "Create invite link", description: "Create a shareable creator invite link.", defaultBody: '{\n  "expiresInDays": 7,\n  "maxUses": 25\n}', writes: { confirm: "I understand this creates an invite", hint: "Use a short expiry and low max uses for tests." } },
  { method: "GET", path: "/payouts", group: "Payouts", name: "Wallet activity", description: "Read-only credits, debits, adjustments, and refunds.", defaultQuery: "page=1&limit=10" },
  { method: "GET", path: "/payouts/stats", group: "Payouts", name: "Wallet stats", description: "Balance, amount owed, deposits, and lifetime paid." },
  { method: "GET", path: "/payouts/pending", group: "Payouts", name: "Pending payouts", description: "Due, overdue, and upcoming creator payouts.", defaultQuery: "page=1&limit=10&sortBy=amount&sortOrder=desc" },
  { method: "GET", path: "/creators", group: "Creators", name: "List creators", description: "Creators with campaign-level contract status.", defaultQuery: "page=1&limit=10" },
  { method: "GET", path: "/applications", group: "Creators", name: "Browse applications", description: "Canvas applications. Pending applicants default to pool=recommended. Explicitly use pool=all for Recommended plus additional eligible applicants, not only the additional group. All requires workspace permission (403 if unavailable); quality, safety and campaign eligibility checks still apply. Approved/rejected applications are unchanged. Supports programId, search, status and pagination.", defaultQuery: "page=1&limit=10&status=pending&pool=recommended" },
  { method: "GET", path: "/creators/collections", group: "Creators", name: "Creator collections", description: "Saved creator groups for this company." },
  { method: "GET", path: "/contracts", group: "Contracts", name: "List contracts", description: "Contract metadata without sensitive payment details.", defaultQuery: "page=1&limit=10" },
];

export const DOCS_BASE = "https://docs.launchpointhq.com/api-reference/v1";
