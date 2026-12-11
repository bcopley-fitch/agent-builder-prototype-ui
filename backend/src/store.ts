export interface AgentRevisionRecord {
  revision: number;
  name: string;
  slug: string;
  description: string;
  status: 'ready' | 'needs_input' | 'failed';
  message: string;
  zipFile: string | null;
  downloadUrl: string | null;
  configuration: Record<string, unknown> | null;
  createdAt: string;
}

export interface AgentRecord {
  id: string;
  threadId: string;
  name: string;
  slug: string;
  description: string;
  status: 'ready' | 'needs_input' | 'failed';
  latestRevision: number;
  revisions: AgentRevisionRecord[];
  updatedAt: string;
}

export interface ThreadRecord {
  threadId: string;
  agentId: string | null;
  awaitingInput: boolean;
  lastPrompt: string;
  revisionCounter: number;
}

export class InMemoryStore {
  private threads = new Map<string, ThreadRecord>();
  private agents = new Map<string, AgentRecord>();
  private archives = new Map<string, Buffer>();

  getThread(threadId: string): ThreadRecord | undefined {
    return this.threads.get(threadId);
  }

  saveThread(thread: ThreadRecord): void {
    this.threads.set(thread.threadId, thread);
  }

  recordBuild(params: {
    threadId: string;
    name: string;
    slug: string;
    description: string;
    status: 'ready' | 'needs_input' | 'failed';
    message: string;
    zipFile: string | null;
    downloadUrl: string | null;
    configuration: Record<string, unknown> | null;
  }): { agent: AgentRecord; revision: number } {
    const now = new Date().toISOString();
    let thread = this.threads.get(params.threadId);
    if (!thread) {
      thread = {
        threadId: params.threadId,
        agentId: null,
        awaitingInput: false,
        lastPrompt: '',
        revisionCounter: 0,
      };
    }

    const existingAgent = thread.agentId ? this.agents.get(thread.agentId) : undefined;
    const nextRevision = (existingAgent?.latestRevision ?? thread.revisionCounter) + 1;
    thread.revisionCounter = nextRevision;

    const revRecord: AgentRevisionRecord = {
      revision: nextRevision,
      name: params.name,
      slug: params.slug,
      description: params.description,
      status: params.status,
      message: params.message,
      zipFile: params.zipFile,
      downloadUrl: params.downloadUrl,
      configuration: params.configuration,
      createdAt: now,
    };

    if (existingAgent) {
      existingAgent.name = params.name;
      existingAgent.slug = params.slug;
      existingAgent.description = params.description;
      existingAgent.status = params.status;
      existingAgent.latestRevision = nextRevision;
      existingAgent.revisions.push(revRecord);
      existingAgent.updatedAt = now;
      thread.agentId = existingAgent.id;
      this.threads.set(params.threadId, thread);
      return { agent: existingAgent, revision: nextRevision };
    }

    const agentId = `agent-${params.slug}-${nextRevision}`;
    const agent: AgentRecord = {
      id: agentId,
      threadId: params.threadId,
      name: params.name,
      slug: params.slug,
      description: params.description,
      status: params.status,
      latestRevision: nextRevision,
      revisions: [revRecord],
      updatedAt: now,
    };
    this.agents.set(agentId, agent);
    thread.agentId = agentId;
    this.threads.set(params.threadId, thread);
    return { agent, revision: nextRevision };
  }

  listAgents(filter?: { status?: string; q?: string }): AgentRecord[] {
    let items = Array.from(this.agents.values());
    if (filter?.status) {
      const target = filter.status.toLowerCase();
      items = items.filter((a) => a.status.toLowerCase() === target);
    }
    if (filter?.q) {
      const needle = filter.q.toLowerCase();
      items = items.filter(
        (a) =>
          a.name.toLowerCase().includes(needle) ||
          a.slug.toLowerCase().includes(needle) ||
          a.description.toLowerCase().includes(needle)
      );
    }
    return items.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }

  getAgent(idOrSlug: string): AgentRecord | undefined {
    const byId = this.agents.get(idOrSlug);
    if (byId) return byId;
    for (const agent of this.agents.values()) {
      if (agent.slug === idOrSlug) return agent;
    }
    return undefined;
  }

  saveArchive(filename: string, data: Buffer): void {
    this.archives.set(filename, data);
  }

  getArchive(filename: string): Buffer | undefined {
    return this.archives.get(filename);
  }
}
