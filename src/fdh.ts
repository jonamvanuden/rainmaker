import { config } from "./config.ts";

/** Client for the FireDontHire agent API. */

export type Idea = {
  id: number | string;
  fromStage: string;
  title: string;
  notes: string;
  priority?: string;
  narrative: string | null;
  category: string | null;
  tags: string[];
  targetDate: string | null;
};

export type SiteContext = {
  site: string;
  posts: { title: string; slug: string; url: string; status: string; excerpt?: string }[];
  categories: { name: string; slug: string; description?: string }[];
  tags: { name: string; slug: string }[];
  narratives: { slug: string; name: string; description?: string }[];
};

async function call(path: string, init: RequestInit = {}) {
  const res = await fetch(`${config.fdhUrl}${path}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${config.fdhKey()}`,
      "Content-Type": "application/json",
      ...(init.headers ?? {}),
    },
    signal: AbortSignal.timeout(60000),
  }).catch((e) => {
    throw new Error(`Can't reach FireDontHire at ${config.fdhUrl} (${e?.cause?.code ?? e.message})`);
  });
  if (res.status === 204) return null;
  const data: any = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`FireDontHire ${path} → HTTP ${res.status}: ${data?.error ?? "unknown error"}`);
  return data;
}

export type SiteStatus = {
  backlog: { shaping: number; inbox: number };
  awaitingApproval: { id: number; title: string; editUrl: string; updatedAt: string }[];
  posts: Record<string, { status: string; url: string; tweetUrl: string | null }>;
};

export const fdh = {
  status: (postIds: (string | number)[] = []): Promise<SiteStatus> =>
    call(`/api/agent/status?posts=${encodeURIComponent(postIds.join(","))}`),
  claim: (): Promise<Idea | null> => call("/api/agent/claim", { method: "POST" }),
  release: (id: Idea["id"], error: string) =>
    call("/api/agent/release", { method: "POST", body: JSON.stringify({ id, error }) }),
  context: (): Promise<SiteContext> => call("/api/agent/context"),
  createDraft: (draft: {
    title: string;
    markdown: string;
    excerpt: string;
    category: string;
    tags: string[];
    narrative?: string | null;
    tweetText: string;
    ideaId: Idea["id"];
  }) =>
    call("/api/publish", {
      method: "POST",
      body: JSON.stringify({
        ...draft,
        narrative: draft.narrative ?? undefined,
        art: "strategy",
        publish: false,
        generatedBy: "rainmaker",
      }),
    }) as Promise<{ id: number; slug: string; url: string; editUrl: string }>,
};
