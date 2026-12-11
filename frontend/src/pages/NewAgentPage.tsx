import React, { useMemo } from 'react';
import { compileSpec } from '../builder/compileSpec';
import { STARTER_EXAMPLES } from '../builder/fixtures';
import { createAgentZipBlob } from '../builder/zipBlob';
import { BuildTimelineView } from '../components/BuildTimelineView';
import { ComponentHubDrawer } from '../components/ComponentHubDrawer';
import { ConversationPane } from '../components/ConversationPane';
import { DeveloperDrawer } from '../components/DeveloperDrawer';
import { AlertIcon } from '../components/Icons';
import { ReviewStep } from '../components/ReviewStep';
import { SpecPane } from '../components/SpecPane';
import { StudioHeader } from '../components/StudioHeader';
import { computeSpecDiff, useStudioStore } from '../state/studioStore';

export const NewAgentPage: React.FC = () => {
  const store = useStudioStore();
  const { spec, lastBuiltSpec } = store;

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

  const canGoBack =
    store.view === 'build' ||
    store.view === 'review' ||
    (store.view === 'authoring' && store.messages.length > 0);
  const backLabel =
    store.view === 'build'
      ? 'Back to review'
      : store.view === 'review'
        ? 'Back to edit'
        : 'Back';

  return (
    <div className="studio-shell">
      <StudioHeader
        agentName={spec.name}
        lifecycle={store.lifecycle}
        view={store.view}
        canGoBack={canGoBack}
        backLabel={backLabel}
        completedSteps={completedRingSteps}
        totalSteps={4}
        builderMode={store.builderMode}
        mockTransport={store.mockTransport}
        theme={store.theme}
        showFineGrainPanel={store.showFineGrainPanel}
        developerOpen={store.developerOpen}
        onGoBack={store.goBack}
        onToggleTheme={store.toggleTheme}
        onToggleFineGrainPanel={store.toggleFineGrainPanel}
        onToggleDeveloper={() => store.setDeveloperOpen(!store.developerOpen)}
      />

      {store.simulatorUnreachable && !store.bannerDismissed && store.builderMode === 'http' && (
        <div className="top-banner top-banner--warning" role="alert">
          <div className="top-banner-text">
            <AlertIcon size={16} />
            <span>
              The builder simulator at <code>/agent-builder</code> could not be reached. Start the
              backend or switch to the built-in browser mock.
            </span>
          </div>
          <div className="top-banner-actions">
            <button
              type="button"
              className="btn btn--primary btn--sm"
              onClick={store.switchToMockFromBanner}
            >
              Switch to mock
            </button>
            <button
              type="button"
              className="btn btn--ghost btn--sm"
              onClick={store.dismissBanner}
            >
              Dismiss
            </button>
          </div>
        </div>
      )}

      {store.view === 'authoring' && (
        <main className={store.showFineGrainPanel ? 'workspace-split' : 'workspace-single'}>
          <ConversationPane
            messages={store.messages}
            starters={STARTER_EXAMPLES}
            clarifyingCards={store.clarifyingCards}
            suggestions={store.suggestions}
            wiredIds={store.wiredIds}
            busy={store.conversationBusy}
            spec={spec}
            activeChatTopic={store.activeChatTopic}
            showFineGrainPanel={store.showFineGrainPanel}
            validationErrors={validationErrors}
            readiness={readiness}
            hasDraftChanges={hasDraftChanges}
            canDiscard={Boolean(lastBuiltSpec)}
            onApplyStarter={store.applyStarter}
            onSubmitPrompt={store.submitConversationPrompt}
            onSelectClarifyOption={store.selectClarifyOption}
            onChangeClarifyCustom={store.setClarifyCustomText}
            onSubmitClarifyingAnswers={store.submitClarifyingAnswers}
            onAddSuggestion={store.addHubComponent}
            onDismissSuggestion={store.dismissSuggestion}
            onSelectChatTopic={store.setActiveChatTopic}
            onUpdateSpec={store.updateSpec}
            onUpdateName={store.updateName}
            onUpdateSlug={store.updateSlug}
            onUpdateInstructions={store.updateInstructions}
            onOpenHub={() => store.setHubDrawerOpen(true)}
            onToggleFineGrainPanel={store.toggleFineGrainPanel}
            onDiscardDraft={store.discardDraftChanges}
            onGoToReview={() => store.setView('review')}
          />

          {store.showFineGrainPanel && (
            <SpecPane
              spec={spec}
              touchedSections={store.touchedSections}
              hasDraftChanges={hasDraftChanges}
              canDiscard={Boolean(lastBuiltSpec)}
              validationErrors={validationErrors}
              readiness={readiness}
              onUpdateSpec={store.updateSpec}
              onUpdateName={store.updateName}
              onUpdateSlug={store.updateSlug}
              onUpdateInstructions={store.updateInstructions}
              onOpenHub={() => store.setHubDrawerOpen(true)}
              onDiscardDraft={store.discardDraftChanges}
              onGoToReview={() => store.setView('review')}
            />
          )}
        </main>
      )}

      {store.view === 'review' && (
        <ReviewStep
          spec={spec}
          previousRevision={store.revision}
          diffs={diffItems}
          onBackToEdit={() => store.setView('authoring')}
          onConfirmBuild={store.startBuild}
        />
      )}

      {store.view === 'build' && (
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
      )}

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
