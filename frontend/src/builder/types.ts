export type BuildStage =
  | 'queued'
  | 'resolving_inputs'
  | 'understanding'
  | 'generating_code'
  | 'generating_config'
  | 'validating'
  | 'building_image'
  | 'publishing_image'
  | 'packaging'
  | 'finalizing'
  | 'done';

export type BuildResult = {
  status: 'ready' | 'needs_input' | 'failed';
  message: string;
  questions: string[];
  zipFile: string | null;
  downloadUrl: string | null;
  imageUri?: string | null;
  digest?: string | null;
};

export type BuildEvent =
  | { type: 'thread'; threadId: string }
  | { type: 'accepted'; agentId: string; revision: number; buildId: string }
  | { type: 'stage'; stage: BuildStage }
  | { type: 'heartbeat' }
  | { type: 'frame'; raw: unknown; eventId?: string }
  | { type: 'result'; result: BuildResult }
  | { type: 'error'; code: string; message: string; status: number | null };

export interface BuilderClient {
  send(
    req: { message: string; threadId?: string | null },
    onEvent: (e: BuildEvent) => void,
    signal: AbortSignal
  ): Promise<void>;
  resume?(
    buildId: string,
    lastEventId: string | null,
    onEvent: (e: BuildEvent) => void,
    signal: AbortSignal
  ): Promise<void>;
  cancel?(buildId: string): Promise<void>;
}

export type RiskLevel = 'low' | 'medium' | 'high';
export type RuntimeProfile = 'standard' | 'workflow';
export type PublicationMode = 'disabled' | 'existing_repo' | 'create_repo';
export type PublicationStatus = 'not_requested' | 'pending' | 'succeeded' | 'failed';

export interface IntentSpec {
  businessTask: string;
  audience: string;
  expectedOutputs: string;
  boundaries: string;
}

export interface ToolSpec {
  id: string;
  name: string;
  mcpServer: string;
  scopes: string[];
  risk: RiskLevel;
  hubVersion?: string;
  deprecated?: boolean;
}

export interface SkillSpec {
  id: string;
  name: string;
  instructions: string;
  resources: Array<{ path: string; kind: string }>;
  hubVersion?: string;
  deprecated?: boolean;
}

export interface CollaboratorAgentSpec {
  id: string;
  slug: string;
  name: string;
  version: number;
  endpoint: string;
  hubVersion?: string;
  deprecated?: boolean;
}

export interface PromptTemplateSpec {
  id: string;
  name: string;
  content: string;
  hubVersion?: string;
  deprecated?: boolean;
}

export interface WorkflowRule {
  id: string;
  text: string;
  isApprovalGate: boolean;
}

export interface SubagentSpec {
  id: string;
  name: string;
  responsibility: string;
  instructions: string;
  allowedTools: string[];
  allowedSkills: string[];
}

export interface WorkflowBudgets {
  maxDelegationDepth: number;
  concurrency: number;
  timeLimitSeconds: number;
  spendLimitUsd: number;
}

export interface WorkflowSpec {
  objective: string;
  inputContract: string;
  outputContract: string;
  completionCriteria: string;
  rules: WorkflowRule[];
  subagents: SubagentSpec[];
  budgets: WorkflowBudgets;
}

export interface PublicationSpec {
  mode: PublicationMode;
  repository: string;
  branch: string;
  newRepoName: string;
  status: PublicationStatus;
}

export interface AgentSpec {
  intent: IntentSpec;
  name: string;
  slug: string;
  description: string;
  systemPrompt: string;
  promptVariables: Record<string, string>;
  model: 'example-model' | 'example-model-fast';
  temperature: number;
  maxTokens: number;
  runtimeProfile: RuntimeProfile;
  targetRegistry: string;
  port: number;
  workflow: WorkflowSpec;
  tools: ToolSpec[];
  skills: SkillSpec[];
  collaboratorAgents: CollaboratorAgentSpec[];
  prompts: PromptTemplateSpec[];
  publication: PublicationSpec;
}

export interface BuilderConfiguration {
  name: string;
  slug: string;
  description: string;
  model: string;
  language: 'python';
  systemPrompt: string;
  promptVariables: Record<string, string>;
  tools: Array<{
    id: string;
    name: string;
    mcpServer: string;
    scopes: string[];
    risk: RiskLevel;
  }>;
  collaboratorAgents: Array<{
    id: string;
    slug: string;
    name: string;
    version: number;
    endpoint: string;
  }>;
  skills: Array<{
    id: string;
    name: string;
    instructions: string;
    resources: Array<{ path: string; kind: string }>;
  }>;
  containerConfig: {
    baseImage: string;
    targetRegistry: string;
    port: number;
  };
}
