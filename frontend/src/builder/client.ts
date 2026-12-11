import { BUILDER_BASE, BUILDER_MODE, MOCK_TRANSPORT, type BuilderMode, type MockTransport } from './config';
import { createHttpBuilderClient } from './httpClient';
import { createMockBuilderClient } from './mockClient';
import type { BuilderClient } from './types';

export type {
  AgentSpec,
  BuildEvent,
  BuildResult,
  BuildStage,
  BuilderClient,
  BuilderConfiguration,
  CollaboratorAgentSpec,
  IntentSpec,
  PromptTemplateSpec,
  PublicationMode,
  PublicationSpec,
  PublicationStatus,
  RiskLevel,
  RuntimeProfile,
  SkillSpec,
  SubagentSpec,
  ToolSpec,
  WorkflowBudgets,
  WorkflowRule,
  WorkflowSpec,
} from './types';

export function createBuilderClient(
  mode: BuilderMode = BUILDER_MODE,
  mockTransport: MockTransport = MOCK_TRANSPORT
): BuilderClient {
  if (mode === 'http') {
    return createHttpBuilderClient({ baseUrl: BUILDER_BASE });
  }
  return createMockBuilderClient({ transport: mockTransport });
}
