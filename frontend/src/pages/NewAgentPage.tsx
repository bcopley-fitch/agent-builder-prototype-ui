import React, { useEffect, useMemo, useState } from 'react';
import { compileSpec } from '../builder/compileSpec';
import { STARTER_EXAMPLES } from '../builder/fixtures';
import { createAgentZipBlob } from '../builder/zipBlob';
import { BuildTimelineView } from '../components/BuildTimelineView';
import { ComponentHubDrawer } from '../components/ComponentHubDrawer';
import { ConversationPane } from '../components/ConversationPane';
import { DeveloperDrawer } from '../components/DeveloperDrawer';
import { EmptyHero } from '../components/EmptyHero';
import { AlertIcon } from '../components/Icons';
import { ReviewStep } from '../components/ReviewStep';
import { RunSettingsPanel } from '../components/RunSettingsPanel';
import { SideNav } from '../components/SideNav';
import { TopBar } from '../components/TopBar';
import { Workspace } from '../components/Workspace';
import { suggestNextSteps } from '../conversation/nextSteps';
import { computeSpecDiff, useStudioStore } from '../state/studioStore';

export const NewAgentPage: React.FC = () => {
  const store = useStudioStore();
  const { spec, lastBuiltSpec } = store;
  const [navCollapsed, setNavCollapsed] = useState(false);
  const hasStarted = store.messages.length > 0;
  // Like a studio "build" mode: give the workspace room once the conversation starts.
  useEffect(() => {
    setNavCollapsed(hasStarted);
  }, [hasStarted]);

  const validationErrors = useMemo(() => {
    const errors: {
      name?: string;
      slug?: string;
      instructions?: string;
      port?: string;
    } = {};

    if (!spec.name.trim()) {
      errors.name = 'Agent name is required.';
    }
    if (!spec.slug.trim() || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(spec.slug)) {
      errors.slug = 'Use lowercase letters, numbers, and hyphens only.';
    }
    if (!spec.systemPrompt.trim()) {
      errors.instructions = 'System prompt instructions are required.';
    }
    if (!Number.isInteger(spec.port) || spec.port < 1 || spec.port > 65535) {
      errors.port = 'Port must be an integer between 1 and 65535.';
    }
    return errors;
  }, [spec.name, spec.slug, spec.systemPrompt, spec.port]);

  const readiness = useMemo(() => {
    const nameOk = Boolean(spec.name.trim()) && !validationErrors.slug;
    const instructionsOk = Boolean(spec.systemPrompt.trim());
    const runtimeOk = !validationErrors.port;
    return {
      nameOk,
      instructionsOk,
      runtimeOk,
      isValid: nameOk && instructionsOk && runtimeOk,
    };
  }, [spec.name, spec.systemPrompt, validationErrors]);

  // 4 progress ring steps: basics, prompt, tools, skills
  const completedRingSteps = useMemo(() => {
    let count = 0;
    if (readiness.nameOk && spec.description.trim()) count += 1;
    if (readiness.instructionsOk) count += 1;
    if (spec.tools.length > 0) count += 1;
    if (spec.skills.length > 0 || spec.collaboratorAgents.length > 0 || spec.prompts.length > 0) {
      count += 1;
    }
    return count;
  }, [
    readiness.nameOk,
    readiness.instructionsOk,
    spec.description,
    spec.tools.length,
    spec.skills.length,
    spec.collaboratorAgents.length,
    spec.prompts.length,
  ]);

  const hasDraftChanges = useMemo(() => {
    if (!lastBuiltSpec) return false;
    return JSON.stringify(lastBuiltSpec) !== JSON.stringify(spec);
  }, [lastBuiltSpec, spec]);

  const diffItems = useMemo(() => computeSpecDiff(lastBuiltSpec, spec), [lastBuiltSpec, spec]);

  const compiled = useMemo(() => compileSpec(spec), [spec]);
  const nextSteps = useMemo(() => suggestNextSteps(spec), [spec]);
  // Do not flag empty required fields while the opening questions are still open.
  const visibleErrors = store.clarifyingCards.length === 0 ? validationErrors : {};
  const reviewBlockedReason = [
    !readiness.nameOk && 'a valid name and slug',
    !readiness.instructionsOk && 'instructions',
    !readiness.runtimeOk && 'a valid port',
  ]
    .filter(Boolean)
    .join(', ');

  const selectedHubIds = useMemo(
    () => [
      ...spec.tools.map((t) => t.id),
      ...spec.skills.map((s) => s.id),
      ...spec.collaboratorAgents.map((a) => a.id),
      ...spec.prompts.map((p) => p.id),
    ],
    [spec.tools, spec.skills, spec.collaboratorAgents, spec.prompts]
  );

  const triggerBlobDownload = (blob: Blob, filename: string) => {
    const objectUrl = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = objectUrl;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
  };

  const handleDownloadSourceZip = async () => {
    const result = store.buildResult;
    const safeSlug = spec.slug || 'custom-agent';
    const filename = result?.zipFile || `${safeSlug}.zip`;

    if (result?.downloadUrl?.startsWith('blob:')) {
      const link = document.createElement('a');
      link.href = result.downloadUrl;
      link.download = filename;
      document.body.appendChild(link);
      link.click();
      link.remove();
      return;
    }

    if (result?.downloadUrl) {
      try {
        const res = await fetch(result.downloadUrl);
        if (res.ok) {
          const buf = await res.arrayBuffer();
          const bytes = new Uint8Array(buf);
          // Verify PK\x03\x04 ZIP signature before saving so error JSON/HTML is never saved as .zip
          if (bytes.length >= 4 && bytes[0] === 0x50 && bytes[1] === 0x4b) {
            triggerBlobDownload(new Blob([buf], { type: 'application/zip' }), filename);
            return;
          }
        }
      } catch {
        // Fall through to client-side ZIP generation
      }
    }

    const fallbackBlob = createAgentZipBlob({
      name: spec.name || 'Custom Agent',
      slug: safeSlug,
      description: spec.description,
      model: spec.model,
      systemPrompt: spec.systemPrompt,
      port: spec.port,
      tools: spec.tools,
      skills: spec.skills,
      collaboratorAgents: spec.collaboratorAgents,
      configuration: compiled.configuration as unknown as Record<string, unknown>,
    });
    triggerBlobDownload(fallbackBlob, filename);
  };

  const backLabel =
    store.view === 'build' ? 'Back to review' : store.view === 'review' ? 'Back to edit' : null;

  return (
    <div className={navCollapsed ? 'studio-shell studio-shell--nav-collapsed' : 'studio-shell'}>
      <SideNav
        collapsed={navCollapsed}
        theme={store.theme}
        builderMode={store.builderMode}
        mockTransport={store.mockTransport}
        developerOpen={store.developerOpen}
        onToggleCollapsed={() => setNavCollapsed((c) => !c)}
        onNewAgent={store.resetStudio}
        onOpenHub={() => store.setHubDrawerOpen(true)}
        onToggleTheme={store.toggleTheme}
        onToggleDeveloper={() => store.setDeveloperOpen(!store.developerOpen)}
      />

      <div className="studio-main">
        <TopBar
          agentName={spec.name}
          lifecycle={store.lifecycle}
          revision={store.revision}
          view={store.view}
          hasStarted={hasStarted}
          backLabel={backLabel}
          completedSteps={completedRingSteps}
          totalSteps={4}
          readyToReview={readiness.isValid}
          reviewBlockedReason={reviewBlockedReason ? `Still needed: ${reviewBlockedReason}` : ''}
          hasDraftChanges={hasDraftChanges}
          canDiscard={Boolean(lastBuiltSpec)}
          runSettingsOpen={store.runSettingsOpen}
          onGoBack={store.goBack}
          onDiscardDraft={store.discardDraftChanges}
          onToggleRunSettings={() => store.setRunSettingsOpen(!store.runSettingsOpen)}
          onGoToReview={() => store.setView('review')}
        />

        {store.simulatorUnreachable && !store.bannerDismissed && store.builderMode === 'http' && (
          <div className="top-banner top-banner--warning" role="alert">
            <div className="top-banner-text">
              <AlertIcon size={16} />
              <span>
                The builder simulator at <code>/agent-builder</code> could not be reached. Start the backend or switch
                to the built-in browser mock.
              </span>
            </div>
            <div className="top-banner-actions">
              <button type="button" className="btn btn--primary btn--sm" onClick={store.switchToMockFromBanner}>
                Switch to mock
              </button>
              <button type="button" className="btn btn--ghost btn--sm" onClick={store.dismissBanner}>
                Dismiss
              </button>
            </div>
          </div>
        )}

        {store.view === 'authoring' && !hasStarted && (
          <EmptyHero
            starters={STARTER_EXAMPLES}
            busy={store.conversationBusy}
            onSubmit={store.submitConversationPrompt}
            onApplyStarter={store.applyStarter}
          />
        )}

        {store.view === 'authoring' && hasStarted && (
          <main className={store.runSettingsOpen ? 'build-grid build-grid--settings' : 'build-grid'}>
            <ConversationPane
              messages={store.messages}
              clarifyingCards={store.clarifyingCards}
              suggestions={store.suggestions}
              wiredIds={store.wiredIds}
              nextSteps={nextSteps}
              busy={store.conversationBusy}
              spec={spec}
              onSubmitPrompt={store.submitConversationPrompt}
              onSelectClarifyOption={store.selectClarifyOption}
              onChangeClarifyCustom={store.setClarifyCustomText}
              onSubmitClarifyingAnswers={store.submitClarifyingAnswers}
              onAddSuggestion={store.addHubComponent}
              onDismissSuggestion={store.dismissSuggestion}
              onUndo={store.undoMessage}
              onFocusSection={store.focusSection}
              onEnableWorkflow={() => {
                store.updateSpec((d) => {
                  d.runtimeProfile = 'workflow';
                  if (!d.workflow.objective) d.workflow.objective = d.intent.businessTask || d.description;
                  if (d.workflow.rules.length === 0) {
                    d.workflow.rules.push({
                      id: `rule-${Date.now()}`,
                      text: 'Pause for human approval before applying external changes.',
                      isApprovalGate: true,
                    });
                  }
                  return d;
                }, 'runtime');
                store.focusSection('workflow');
              }}
            />

            <Workspace
              spec={spec}
              tab={store.workspaceTab}
              touchedSections={store.touchedSections}
              focusRequest={store.focusRequest}
              validationErrors={visibleErrors}
              compiled={compiled}
              onChangeTab={store.setWorkspaceTab}
              onUpdateSpec={store.updateSpec}
              onUpdateName={store.updateName}
              onUpdateSlug={store.updateSlug}
              onUpdateInstructions={store.updateInstructions}
              onOpenHub={() => store.setHubDrawerOpen(true)}
            />

            {store.runSettingsOpen && (
              <RunSettingsPanel
                spec={spec}
                touchedSections={store.touchedSections}
                portError={validationErrors.port}
                onUpdateSpec={store.updateSpec}
                onClose={() => store.setRunSettingsOpen(false)}
              />
            )}
          </main>
        )}

        {store.view === 'review' && (
          <div className="main-scroll">
            <ReviewStep
              spec={spec}
              previousRevision={store.revision}
              diffs={diffItems}
              onBackToEdit={() => store.setView('authoring')}
              onConfirmBuild={store.startBuild}
            />
          </div>
        )}

        {store.view === 'build' && (
          <div className="main-scroll">
            <BuildTimelineView
              agentName={spec.name}
              slug={spec.slug}
              spec={spec}
              revision={store.revision}
              buildState={store.buildState}
              currentStage={store.currentStage}
              completedStages={store.completedStages}
              elapsedSeconds={store.elapsedSeconds}
              reconnecting={store.reconnecting}
              builderMode={store.builderMode}
              mockTransport={store.mockTransport}
              buildResult={store.buildResult}
              buildError={store.buildError}
              midBuildQuestions={store.midBuildQuestions}
              publication={spec.publication}
              hasPreviousBuild={Boolean(lastBuiltSpec)}
              onCancelBuild={store.cancelBuild}
              onAnswerMidBuild={store.answerMidBuildQuestions}
              onRetryBuild={store.startBuild}
              onEditSpec={() => store.setView('authoring')}
              onBackToReview={store.goBack}
              onBuildAnotherChange={store.resetForAnotherChange}
              onResetAgents={store.resetStudio}
              onDownloadZip={handleDownloadSourceZip}
            />
          </div>
        )}
      </div>

      <ComponentHubDrawer
        open={store.hubDrawerOpen}
        selectedIds={selectedHubIds}
        onClose={() => store.setHubDrawerOpen(false)}
        onSelectComponent={(item, version) => {
          store.addHubComponent(item, version);
        }}
      />

      <DeveloperDrawer
        open={store.developerOpen}
        builderMode={store.builderMode}
        mockTransport={store.mockTransport}
        compiledConfiguration={compiled.configuration}
        rawFrames={store.rawFrames}
        onClose={() => store.setDeveloperOpen(false)}
        onToggleMockMode={(enabled) => store.setBuilderMode(enabled ? 'mock' : 'http')}
        onChangeMockTransport={store.setMockTransport}
      />
    </div>
  );
};
