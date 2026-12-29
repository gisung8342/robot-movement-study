'use strict';
(() => {
  const main = document.getElementById('experiment');
  const badge = document.getElementById('mode-badge');
  const modalRoot = document.getElementById('modal-root');
  const cfg = window.PRETEST_CONFIG;
  const Q = window.PRETEST_QUESTIONS;
  const D = window.PretestData;
  const DP = window.PretestDataPipe;
  const UI = window.PretestParticipantUI;
  const Cue = window.PretestEvaluationCue;
  const copy = window.PRETEST_MATERIALS;
  const stimuli = window.PRETEST_STIMULI;
  const esc = UI.escape;

  const params = new URLSearchParams(location.search);
  const runtime = DP.resolveRuntimeMode(cfg, location, params);
  const prolificIdentity = runtime.isTestMode ? null : UI.readProlificParameters(params);
  const attnCfg = {
    detectVisibilityChange: cfg.attention?.detect_visibility_change !== false,
    detectFocusLoss: cfg.attention?.detect_focus_loss !== false,
    maxAttentionWarnings: Number.isFinite(cfg.attention?.max_attention_warnings) ? cfg.attention.max_attention_warnings : 1,
    terminateOnRepeatedDistraction: cfg.attention?.terminate_on_repeated_distraction !== false,
    restartVideoAfterWarning: cfg.attention?.restart_video_after_warning !== false
  };

  if (badge) {
    if (runtime.mode === 'online_experiment') {
      badge.hidden = true;
    } else if (runtime.hostedResearcherTest) {
      badge.textContent = runtime.datapipeEnabled ? 'ONLINE RESEARCHER TEST' : 'ONLINE RESEARCHER TEST (LOCAL STORAGE)';
      if (runtime.datapipeEnabled) badge.classList.add('datapipe');
    } else if (runtime.mode === 'datapipe_test') {
      badge.textContent = runtime.mock ? 'DATAPIPE TEST (MOCK)' : 'DATAPIPE TEST MODE';
      badge.classList.add('datapipe');
    } else {
      badge.textContent = runtime.mockDowngraded ? 'LOCAL TEST ONLY (MOCK)' : 'LOCAL TEST ONLY';
    }
  }

  if (!runtime.allowed) {
    main.innerHTML = `<section class="screen"><h1>Access locked</h1><p>${esc(runtime.blockReason)}</p></section>`;
    return;
  }
  if ((runtime.datapipeEnabled && !runtime.storageConfigurationValid) ||
      (!runtime.isTestMode && !UI.liveSetupComplete(runtime, prolificIdentity))) {
    if (runtime.isTestMode) console.warn('DataPipe test configuration requires distinct research, consent and mapping experiment IDs.');
    main.innerHTML = '<section class="screen"><h1>Study temporarily unavailable</h1><p>Please contact the research team through Prolific.</p></section>';
    return;
  }

  if (typeof initJsPsych !== 'function' || typeof jsPsychHtmlButtonResponse === 'undefined') {
    main.innerHTML = '<section class="screen"><h1>Library failed to load</h1><p>Check the internet connection to the pinned jsPsych CDN or ask the researcher to install local dependencies.</p></section>';
    return;
  }

  if (runtime.datapipeEnabled && typeof jsPsychExtensionPipe === 'undefined') {
    main.innerHTML = '<section class="screen"><h1>DataPipe extension failed to load</h1><p><code>@jspsych/extension-pipe@0.2.0</code> could not be loaded from CDN. Check the internet connection or run in Local Test Mode (<code>?mode=local_test</code>).</p></section>';
    return;
  }

  try {
    D.validateStimuli(stimuli, Q);
    stimuli.forEach(item => {
      Cue.plan(cfg.evaluationCue, item);
      if (!cfg.rankingMovementNames[item.condition_id]?.trim()) throw new Error('Missing ranking name for ' + item.condition_id);
    });
    const expectedBlocks = D.getBlockIds(stimuli);
    if (!['fixed', 't1_first_random_t2'].includes(cfg.blockOrder)) {
      throw new Error('The participant instructions require the single-movement block to be first.');
    }
    if (Q.version !== 'v2' || !Q.rankings || expectedBlocks.some(b => !Q.rankings[b])) {
      throw new Error('Outdated or mismatched questionnaire files loaded (possibly cached by browser). Please hard-refresh this page (Ctrl+Shift+R).');
    }
  } catch (e) {
    main.innerHTML = `<section class="screen"><h1>Configuration error</h1><p>${esc(e.message)}</p></section>`;
    return;
  }

  const evalTotals = D.countEvaluationTotals(stimuli, Q);
  const plan = D.makePlan(stimuli, cfg.blockOrder, cfg.randomizeWithinBlock);
  const order = plan.map(b => b.block_id);
  const origin = performance.now();
  const runId = crypto.randomUUID();
  const shortId = runId.slice(0, 8);

  const filenames = DP.buildFilenames({
    mode: runtime.mode,
    mock: runtime.mock,
    researchId: runId,
    filenamePrefix: runtime.filenamePrefix
  });

  const missingVideoIds = new Set();
  const presentVideoIds = new Set();
  const isItemMocked = item => runtime.mockAll || (runtime.mockMissing && missingVideoIds.has(item.video_id));

  const meta = {
    run_id: runId,
    research_id: runId,
    experiment_version: cfg.version,
    questionnaire_version: cfg.questionnaireVersion || Q.version || 'v2',
    storage_mode: runtime.mode,
    test_mode: runtime.isTestMode,
    hosted_researcher_test: runtime.hostedResearcherTest,
    mock: runtime.mock,
    mock_all: runtime.mockAll,
    mock_missing: runtime.mockMissing,
    mocked_video_ids: [],
    datapipe_enabled: runtime.datapipeEnabled,
    datapipe_experiment_id: runtime.datapipeEnabled ? runtime.experimentId : null,
    datapipe_stream: runtime.datapipeEnabled ? runtime.stream : false,
    withdrawal_policy: runtime.withdrawalPolicy,
    attention_policy: { ...attnCfg },
    expected_video_count: evalTotals.videoCount,
    expected_question_count_max: evalTotals.maxVideoQuestions,
    expected_question_count_min: evalTotals.minVideoQuestions,
    expected_ranking_count: evalTotals.rankingCount,
    expected_total_evaluation_items_max: evalTotals.maxTotalItems,
    expected_total_evaluation_items_min: evalTotals.minTotalItems,
    block_order: order,
    filenames: {
      raw_json: filenames.rawJson,
      analysis_csv: filenames.analysisCsv,
      partial_json_expected: runtime.datapipeEnabled && runtime.stream ? filenames.partialJsonExpected : null
    },
    break_count: 0,
    total_break_duration_ms: 0,
    completion_status: 'not_started',
    termination_reason: ''
  };

  function readDevice() {
    return {
      user_agent: navigator.userAgent,
      language: navigator.language,
      platform: navigator.platform || null,
      viewport: [innerWidth, innerHeight],
      screen: [screen.width, screen.height],
      device_pixel_ratio: window.devicePixelRatio || null,
      max_touch_points: navigator.maxTouchPoints ?? null,
      timezone: (() => {
        try { return Intl.DateTimeFormat().resolvedOptions().timeZone || null; } catch { return null; }
      })(),
      mobile_hint: navigator.userAgentData?.mobile ?? null
    };
  }

  const practiceItem = { video_id: 'practice_t2', block_id: 'practice_t2', signal_stage: 'T2', video_file: cfg.practice.videoFile };
  let practiceMock = false;
  const practice = cfg.practice.enabled ? {
    is_practice: true, practice_started: false, practice_completed: false, practice_play_count: 0,
    practice_replay_count: 0, practice_duration_ms: null, practice_cue_events: []
  } : null;
  const rows = [];
  const events = [];
  const answers = [];
  const blockRankings = [];

  let jsPsych = null;
  let jsPsychStarted = false;
  let beginClicked = false;
  let active = false;
  let terminal = false;
  let endRendered = false;
  let prolificRedirectScheduled = false;
  let finalizing = false;
  let status = 'not_started';
  let current = null;
  let currentBlockId = null;
  let currentScreen = null;
  let currentQuestionId = null;
  let activeVideo = null;
  let activeTrialHooks = null; // { pauseForModal, resumeAfterStopCancel, resetAfterWarning }
  let cleanup = null;
  let aborter = null;
  let preAudioCtx = null;
  let saveError = '';
  let extensionSaveResult = null;
  let uploadReport = null;
  let consentConfirmed = false;
  let consentRecord = null;
  let consentResult = null;
  let mappingRecord = null;
  let mappingResult = null;
  let finalPayload = null;
  let finalOutcome = null;
  let finishedVideos = 0;
  let finishedBlocks = 0;
  let activeBreak = null;
  let count = 0;
  let total = 0;
  let hiddenCount = 0;
  let blurCount = 0;
  let token = 0;

  // Session-wide attention monitoring state (Section 24: never resets across blocks or trials)
  const attn = {
    phase: 'idle', // 'idle' | 'away' | 'warning_displayed' | 'terminated'
    episodeCount: 0,
    warningCount: 0,
    currentEpisode: null,
    firstDistractionTime: null,
    secondDistractionTime: null,
    totalDistractionDurationMs: 0,
    totalWarningDurationMs: 0,
    terminated: false
  };

  // Current screen RT separation tracker (total vs distraction vs warning vs active)
  let screenTiming = null;
  function resetScreenTiming() {
    screenTiming = {
      startedMs: performance.now(),
      distractionMs: 0,
      warningMs: 0
    };
  }
  function getScreenTimingSnapshot() {
    if (!screenTiming) return { raw_rt_ms: 0, distraction_duration_ms: 0, warning_duration_ms: 0, active_rt_ms: 0 };
    const raw_rt_ms = Math.max(0, Math.round(performance.now() - screenTiming.startedMs));
    const distraction_duration_ms = Math.max(0, Math.round(screenTiming.distractionMs));
    const warning_duration_ms = Math.max(0, Math.round(screenTiming.warningMs));
    const active_rt_ms = Math.max(0, raw_rt_ms - distraction_duration_ms - warning_duration_ms);
    return { raw_rt_ms, distraction_duration_ms, warning_duration_ms, active_rt_ms };
  }

  let stopModalOpen = false;
  let warningModalOpen = false;

  const urls = new Map();
  const STORAGE_PREFIX = 'latency_pretest_run_';
  const LEGACY_PREFIX = 'latency_pretest_test_';
  const key = STORAGE_PREFIX + meta.run_id;
  const ts = () => Math.round(performance.now() - origin);

  const restartHref = () => {
    const q = new URLSearchParams();
    if (runtime.hostedResearcherTest) q.set('mode', 'researcher_test');
    else if (runtime.local && params.get('mode')) q.set('mode', params.get('mode'));
    if (runtime.mockAll) q.set('mock', '1');
    if (runtime.mockMissing) q.set('mock_missing', '1');
    if (runtime.isTestMode && params.get('allow_mock_upload') === '1') q.set('allow_mock_upload', '1');
    const qs = q.toString();
    return location.pathname + (qs ? '?' + qs : '');
  };

  const isPurgeWithdrawal = () => status === 'voluntary_withdrawal' && runtime.withdrawalPolicy === 'delete_data';

  function closeModal() {
    stopModalOpen = false;
    warningModalOpen = false;
    main.inert = false;
    if (modalRoot) {
      modalRoot.innerHTML = '';
      modalRoot.hidden = true;
    }
  }

  function raw() {
    if (isPurgeWithdrawal()) {
      return {
        metadata: {
          run_id: meta.run_id,
          research_id: meta.research_id,
          experiment_version: meta.experiment_version,
          questionnaire_version: meta.questionnaire_version,
          storage_mode: runtime.mode,
          test_mode: runtime.isTestMode,
          completion_status: status,
          termination_reason: meta.termination_reason || 'voluntary_withdrawal',
          withdrawn_at: meta.withdrawn_at,
          withdrawal_policy: 'delete_data',
          data_deleted: true,
          ended_at: meta.ended_at || new Date().toISOString()
        },
        events: [],
        question_responses: [],
        block_rankings: [],
        video_trials: [],
        jspsych_trials: []
      };
    }
    return {
      metadata: {
        ...meta,
        completion_status: status,
        visibility_change_count: hiddenCount,
        focus_loss_count: blurCount,
        distraction_episode_count: attn.episodeCount,
        attention_warning_count: attn.warningCount,
        first_distraction_time: attn.firstDistractionTime,
        second_distraction_time: attn.secondDistractionTime,
        total_distraction_duration_ms: attn.totalDistractionDurationMs,
        total_warning_duration_ms: attn.totalWarningDurationMs,
        attention_violation_terminated: attn.terminated,
        save_error: saveError,
        datapipe_upload: uploadReport
      },
      events,
      question_responses: answers,
      block_rankings: blockRankings,
      video_trials: rows,
      practice_trial: practice,
      jspsych_trials: jsPsych ? jsPsych.data.get().values() : []
    };
  }

  function store() {
    if (!consentConfirmed || isPurgeWithdrawal()) return true;
    try {
      localStorage.setItem(key, JSON.stringify(raw()));
      return true;
    } catch (e) {
      saveError = String(e);
      return false;
    }
  }

  function removeCurrentLocalRecord() {
    try { localStorage.removeItem(key); } catch {}
  }

  function log(event, detail = {}) {
    if (!consentConfirmed) return;
    events.push({
      event,
      run_id: meta.run_id,
      research_id: meta.research_id,
      elapsed_ms: ts(),
      timestamp_iso: new Date().toISOString(),
      screen_type: currentScreen,
      block_id: current?.block_id ?? currentBlockId ?? null,
      condition_id: current?.condition_id ?? null,
      video_id: current?.video_id ?? null,
      trial_order: current?.trial_order ?? null,
      question_id: currentQuestionId,
      distraction_episode_id: attn.currentEpisode?.episode_id ?? null,
      attention_warning_count: attn.warningCount,
      distraction_episode_count: attn.episodeCount,
      ...detail
    });
    store();
  }

  function release() {
    for (const u of urls.values()) URL.revokeObjectURL(u);
    urls.clear();
  }

  function stopMedia() {
    if (cleanup) {
      cleanup();
      cleanup = null;
    }
    if (activeVideo) {
      try {
        activeVideo.pause();
        activeVideo.removeAttribute('src');
        activeVideo.load();
      } catch {}
      activeVideo = null;
    }
    if (aborter) {
      try { aborter.abort(); } catch {}
      aborter = null;
    }
    if (preAudioCtx) {
      try { preAudioCtx.close(); } catch {}
      preAudioCtx = null;
    }
    activeTrialHooks = null;
  }

  function progress() {
    const p = total ? Math.min(100, Math.floor((count / total) * 100)) : 0;
    const wrap = document.getElementById('progress');
    if (wrap) wrap.hidden = false;
    const bar = document.getElementById('progressbar');
    if (bar) bar.value = p;
    const lbl = document.getElementById('progress-label');
    if (lbl) lbl.textContent = `Study progress: ${p}%`;
  }

  function syncSessionFieldsToRows() {
    for (const r of rows) {
      r.completion_status = status;
      r.termination_reason = meta.termination_reason || '';
      r.break_count = meta.break_count;
      r.total_break_duration_ms = meta.total_break_duration_ms;
      r.storage_mode = runtime.mode;
      r.visibility_change_count = hiddenCount;
      r.focus_loss_count = blurCount;
      r.distraction_episode_count = attn.episodeCount;
      r.attention_warning_count = attn.warningCount;
      r.first_distraction_time = attn.firstDistractionTime || '';
      r.second_distraction_time = attn.secondDistractionTime || '';
      r.total_distraction_duration_ms = attn.totalDistractionDurationMs;
      r.total_warning_duration_ms = attn.totalWarningDurationMs;
      r.attention_violation_terminated = attn.terminated;
      // Section 24.6: Do NOT auto-exclude completed runs solely because of 1 warning.
      r.exclusion_review = status === 'completed' ? 'no' : 'yes';
      if (status === 'technical_error' && r === current) r.technical_error = true;
    }
  }

  function markStatus(s, reason = null) {
    status = s;
    meta.completion_status = s;
    meta.termination_reason = reason || '';
    meta.ended_at = new Date().toISOString();
    if (s === 'voluntary_withdrawal') meta.withdrawn_at = meta.ended_at;
    if (reason) {
      meta.abort_reason = reason;
      meta.abort_screen_type = currentScreen;
      meta.abort_block_id = current?.block_id ?? currentBlockId ?? null;
      meta.abort_condition_id = current?.condition_id ?? null;
      meta.abort_trial_order = current?.trial_order ?? null;
      meta.abort_question_id = currentQuestionId;
    }
    syncSessionFieldsToRows();
  }

  function prepareFinalState() {
    if (terminal) return;
    terminal = true;
    active = false;
    closeModal();
    finishedVideos = rows.filter(row => row.video_completed && row.trial_completed &&
      row.answered_count === row.expected_question_count && row.ranking_completed).length;
    finishedBlocks = blockRankings.filter(ranking =>
      ranking.candidates.length === plan.find(block => block.block_id === ranking.block_id)?.items.length
    ).length;
    if (!consentConfirmed || rows.length !== evalTotals.videoCount ||
        finishedVideos !== evalTotals.videoCount || finishedBlocks !== evalTotals.rankingCount) {
      markStatus('technical_error', 'incomplete_timeline');
      return;
    }
    markStatus('saving_data');
    log('study_tasks_completed');
    count = total;
    progress();
  }

  function prepareFinalPayload() {
    prepareFinalState();
    if (!finalPayload) {
      const pipeSessionId = getPipeSessionId();
      if (pipeSessionId) meta.datapipe_session_id = pipeSessionId;
      finalOutcome = status === 'saving_data' ? 'completed' : status;
      const record = raw();
      record.metadata.completion_status = finalOutcome;
      record.video_trials = record.video_trials.map(row => ({
        ...row,
        completion_status: finalOutcome,
        exclusion_review: finalOutcome === 'completed' ? 'no' : 'yes'
      }));
      finalPayload = { raw: JSON.stringify(record), csv: D.csv(record.video_trials, Q) };
    }
    return finalPayload;
  }

  function getPipeSessionId() {
    try {
      return jsPsych?.extensions?.pipe?.session?.sessionId || null;
    } catch {
      return null;
    }
  }

  function halt(s, reason) {
    if (terminal) return;
    finishBreak('terminated');
    terminal = true;
    active = false;
    token++;
    closeModal();
    markStatus(s, reason);
    stopMedia();
    release();

    if (isPurgeWithdrawal()) {
      removeCurrentLocalRecord();
      rows.length = 0;
      answers.length = 0;
      blockRankings.length = 0;
      events.length = 0;
    } else {
      if (s === 'voluntary_withdrawal') log('participant_requested_stop');
      log('study_terminated', { completion_status: s, termination_reason: reason });
    }

    if (!consentConfirmed) {
      endScreen();
      return;
    }
    if (!jsPsychStarted || !jsPsych) {
      void handleJsPsychFinish();
      return;
    }

    try {
      jsPsych.abortExperiment('', { termination_reason: reason, completion_status: s });
    } catch {
      void handleJsPsychFinish();
    }
  }

  // --- Internal Stop Confirmation Modal (Section 13) ---
  function openStopConfirmation() {
    if (terminal || stopModalOpen || warningModalOpen) return;
    const returnFocus = document.activeElement;
    stopModalOpen = true;
    activeTrialHooks?.pauseForModal?.('stop_confirmation');
    const testAudio = preAudioCtx;
    if (testAudio?.state === 'running') void testAudio.suspend().catch(() => {});
    log('stop_confirmation_opened');

    modalRoot.innerHTML = `<div class="modal-card modal-stop" role="dialog" aria-modal="true" aria-labelledby="stop-modal-title">
      <h2 id="stop-modal-title">${esc(copy.stop.title)}</h2>
      ${UI.paragraphs(copy.stop.body)}
      <div class="modal-actions">
        <button id="modal-continue-study" type="button">Continue study</button>
        <button id="modal-confirm-stop" type="button" class="btn-danger">Stop study</button>
      </div>
    </div>`;
    modalRoot.hidden = false;
    main.inert = true;

    const continueBtn = modalRoot.querySelector('#modal-continue-study');
    const confirmBtn = modalRoot.querySelector('#modal-confirm-stop');
    continueBtn?.focus();

    continueBtn.onclick = () => {
      if (!stopModalOpen || terminal) return;
      closeModal();
      log('stop_confirmation_cancelled');
      if (activeBreak) {
        renderBreak();
        return;
      }
      if (testAudio?.state === 'suspended') void testAudio.resume().catch(() => {});
      returnFocus?.focus();
      activeTrialHooks?.resumeAfterStopCancel?.();
    };
    confirmBtn.onclick = () => {
      if (!stopModalOpen || terminal) return;
      closeModal();
      halt('voluntary_withdrawal', 'voluntary_withdrawal');
    };
  }

  const breakButton = '<button class="secondary" id="take-break" type="button">Take a break</button>';

  function offerBreak(container) {
    const button = container.querySelector('#take-break');
    button.onclick = () => {
      if (terminal || activeBreak || stopModalOpen || warningModalOpen) return;
      activeBreak = { startedMs: performance.now(), button };
      meta.break_count++;
      log('break_started', { break_number: meta.break_count });
      renderBreak();
    };
    return button;
  }

  function renderBreak() {
    modalRoot.innerHTML = `<div class="modal-card" role="dialog" aria-modal="true" aria-labelledby="break-title">
      <h2 id="break-title">Take a short break</h2>
      <p>You may take a short break before continuing.</p>
      <p>Select “Continue study” when you are ready.</p>
      <div class="modal-actions"><button id="resume-break" type="button">Continue study</button>
        <button id="stop-break" type="button" class="btn-stop">Stop study</button></div>
    </div>`;
    modalRoot.hidden = false;
    main.inert = true;
    const resume = modalRoot.querySelector('#resume-break');
    resume.onclick = () => {
      const button = activeBreak.button;
      finishBreak('resumed');
      closeModal();
      button.focus();
    };
    modalRoot.querySelector('#stop-break').onclick = openStopConfirmation;
    resume.focus();
  }

  function finishBreak(outcome) {
    if (!activeBreak) return;
    const duration = performance.now() - activeBreak.startedMs;
    activeBreak = null;
    if (screenTiming) screenTiming.startedMs += duration;
    meta.total_break_duration_ms += Math.round(duration);
    log('break_ended', { break_number: meta.break_count, break_duration_ms: Math.round(duration), outcome });
  }

  // --- Internal Attention Warning Modal (Section 24.2) ---
  function showAttentionWarningModal() {
    if (terminal || warningModalOpen) return;
    if (stopModalOpen) closeModal();
    warningModalOpen = true;
    const returnFocus = document.activeElement;

    modalRoot.innerHTML = `<div class="modal-card modal-warn" role="dialog" aria-modal="true" aria-labelledby="attn-modal-title">
      <h2 id="attn-modal-title">${esc(copy.attention.title)}</h2>
      ${UI.paragraphs(copy.attention.body)}
      <div class="modal-actions">
        <button id="modal-attn-continue" type="button">Continue study</button>
      </div>
    </div>`;
    modalRoot.hidden = false;
    main.inert = true;

    const btn = modalRoot.querySelector('#modal-attn-continue');
    btn?.focus();

    btn.onclick = () => {
      if (!warningModalOpen || terminal || document.hidden || !document.hasFocus()) return;
      const nowMs = ts();
      const ep = attn.currentEpisode;
      if (ep) {
        if (ep.returned_ms === null) {
          ep.returned_ms = nowMs;
          const dDur = Math.max(0, ep.returned_ms - ep.started_ms);
          attn.totalDistractionDurationMs += dDur;
          if (screenTiming) screenTiming.distractionMs += dDur;
          log('distraction_returned', { distraction_duration_ms: dDur, detection_method: 'continue_click' });
        }
        const wStart = ep.warning_displayed_ms ?? ep.returned_ms ?? nowMs;
        const wDur = Math.max(0, nowMs - wStart);
        ep.acknowledged_ms = nowMs;
        attn.totalWarningDurationMs += wDur;
        if (screenTiming) screenTiming.warningMs += wDur;
        log('attention_warning_acknowledged', {
          warning_duration_ms: wDur,
          distraction_duration_ms: Math.max(0, (ep.returned_ms ?? nowMs) - ep.started_ms)
        });
      }

      closeModal();
      attn.phase = 'idle';
      attn.currentEpisode = null;
      syncSessionFieldsToRows();
      log('study_resumed_after_warning');
      activeTrialHooks?.resetAfterWarning?.();
      returnFocus?.focus();
    };
  }

  const monitoredScreens = new Set(['video', 'question', 'ranking']);
  const attentionMonitoringActive = () => active && !terminal && !stopModalOpen && !activeBreak && monitoredScreens.has(currentScreen);

  function handleDistractionEvent(detectionMethod) {
    if (!attentionMonitoringActive()) return;
    if (detectionMethod === 'visibilitychange' && !attnCfg.detectVisibilityChange) return;
    if (detectionMethod === 'window_blur' && !attnCfg.detectFocusLoss) return;

    // Raw event logging always records each observed browser event
    if (detectionMethod === 'visibilitychange') {
      hiddenCount++;
      log('tab_visibility_lost', { detection_method: detectionMethod, document_hidden: document.hidden, has_focus: document.hasFocus() });
    } else {
      blurCount++;
      log('window_focus_lost', { detection_method: detectionMethod, document_hidden: document.hidden, has_focus: document.hasFocus() });
    }

    // Deduplication: if already in an active distraction episode (away or warning not yet acknowledged),
    // do NOT increment episodeCount or trigger a second violation.
    if (attn.phase === 'away' || attn.phase === 'warning_displayed') {
      if (attn.currentEpisode) {
        attn.currentEpisode.triggers.push({ method: detectionMethod, elapsed_ms: ts() });
      }
      return;
    }

    // Start a new independent distraction episode
    attn.episodeCount++;
    const nowMs = ts();
    const nowIso = new Date().toISOString();
    if (attn.episodeCount === 1) attn.firstDistractionTime = nowIso;
    else if (attn.episodeCount === 2) attn.secondDistractionTime = nowIso;

    attn.currentEpisode = {
      episode_id: attn.episodeCount,
      started_ms: nowMs,
      started_iso: nowIso,
      returned_ms: null,
      warning_displayed_ms: null,
      acknowledged_ms: null,
      triggers: [{ method: detectionMethod, elapsed_ms: nowMs }]
    };

    log('distraction_detected', { detection_method: detectionMethod });

    // Check if repeated distraction exceeds allowed warning count
    if (attn.episodeCount > attnCfg.maxAttentionWarnings && attnCfg.terminateOnRepeatedDistraction) {
      attn.phase = 'terminated';
      attn.terminated = true;
      log('repeated_attention_violation', { detection_method: detectionMethod });
      halt('repeated_attention_violation', 'repeated_attention_violation');
      return;
    }

    // Allowed warning episode: pause active media immediately and display warning upon return (or immediately while paused)
    attn.phase = 'away';
    activeTrialHooks?.pauseForModal?.('attention_warning');

    // Issue warning counter & show modal so participant immediately sees pause state upon looking/returning
    attn.warningCount++;
    attn.currentEpisode.warning_displayed_ms = ts();
    log('attention_warning_displayed', { detection_method: detectionMethod });
    showAttentionWarningModal();
  }

  function handleAttentionReturn(detectionMethod) {
    if (!attentionMonitoringActive()) return;
    if (attn.phase !== 'away' || !attn.currentEpisode) return;
    if (document.hidden || !document.hasFocus()) return;
    const nowMs = ts();
    const ep = attn.currentEpisode;
    ep.returned_ms = nowMs;
    const dDur = Math.max(0, nowMs - ep.started_ms);
    attn.totalDistractionDurationMs += dDur;
    if (screenTiming) screenTiming.distractionMs += dDur;
    attn.phase = 'warning_displayed';
    ep.warning_displayed_ms = nowMs;
    log('distraction_returned', { detection_method: detectionMethod, distraction_duration_ms: dDur });
    if (!warningModalOpen) showAttentionWarningModal();
  }

  document.addEventListener('visibilitychange', () => {
    if (document.hidden) handleDistractionEvent('visibilitychange');
    else handleAttentionReturn('visibilitychange');
  });
  window.addEventListener('blur', () => handleDistractionEvent('window_blur'));
  window.addEventListener('focus', () => handleAttentionReturn('window_focus'));

  window.addEventListener('popstate', () => {
    if (active && !terminal) {
      history.pushState({ pretestLock: true }, '', location.href);
      log('back_navigation_blocked');
    }
  });
  window.addEventListener('pageshow', e => {
    if (e.persisted && terminal) {
      endRendered = false;
      endScreen();
    }
  });
  window.addEventListener('pagehide', () => {
    if (consentConfirmed && !terminal) {
      finishBreak('pagehide');
      terminal = true;
      active = false;
      closeModal();
      markStatus('technical_error', 'pagehide');
      log('pagehide');
      store();
      stopMedia();
      release();
    }
  });

  function download(filename, content, type) {
    const u = URL.createObjectURL(new Blob([content], { type }));
    const a = document.createElement('a');
    a.href = u;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(u), 1000);
  }

  function countSavedRuns() {
    if (!runtime.showResearcherTools) return 0;
    let n = 0;
    try {
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        if (k?.startsWith(STORAGE_PREFIX) || k?.startsWith(LEGACY_PREFIX)) n++;
      }
    } catch {}
    return n;
  }

  function setSaveProgressMessage(text) {
    const el = document.getElementById('save-status');
    if (el) el.textContent = text;
  }

  async function handleJsPsychFinish() {
    if (finalizing) return;
    finalizing = true;
    currentScreen = 'final_saving';
    const payload = prepareFinalPayload();
    release();

    const pipeSessionId = getPipeSessionId();

    if (!document.getElementById('save-status')) {
      main.innerHTML = '<section class="screen"><h1>Saving your responses…</h1><p id="save-status" role="status">Please keep this page open until saving is confirmed.</p></section>';
    }

    uploadReport = await DP.finalizeUploads({
      runtime,
      filenames,
      status: finalOutcome,
      videoRowCount: rows.length,
      extensionSaveResult,
      sessionId: pipeSessionId,
      getRawJsonString: () => payload.raw,
      getAnalysisCsvString: () => payload.csv,
      onStatusUpdate: msg => setSaveProgressMessage(msg)
    });
    confirmFinalStatus();
    endScreen();
  }

  function confirmFinalStatus() {
    let confirmed = ['confirmed_2xx', 'withdrawn_purged'].includes(uploadReport.overall_status);
    if (uploadReport.overall_status === 'local_only') {
      confirmed = runtime.isTestMode && (isPurgeWithdrawal() || store());
    }
    if (finalOutcome === 'completed') {
      if (confirmed) {
        status = 'completed';
        meta.completion_status = status;
        meta.termination_reason = '';
        meta.data_saved_at = new Date().toISOString();
      } else {
        status = 'data_save_error';
        meta.completion_status = status;
        meta.termination_reason = 'data_save_unconfirmed';
      }
      syncSessionFieldsToRows();
    }
    if (!isPurgeWithdrawal()) {
      log(confirmed ? 'data_save_success' : 'data_save_failure', { overall_status: uploadReport.overall_status });
    }
    if (confirmed && !runtime.isTestMode) removeCurrentLocalRecord();
  }

  function prolificReturn(completionPath) {
    if (runtime.isTestMode) {
      return completionPath ? `<p>Prolific destination in a live session</p><p><code id="planned-prolific-url" class="planned-url">${esc(completionPath.url)}</code></p>` : '';
    }
    if (!completionPath) {
      const returnUrl = UI.prolificUrl(cfg.prolific.returnUrl) || 'https://app.prolific.com/submissions';
      return `<p><a class="button-link" href="${esc(returnUrl)}">Return to Prolific</a></p>`;
    }
    return `<p><a id="prolific-complete" class="button-link" href="${esc(completionPath.url)}" rel="noreferrer">Continue to Prolific</a></p>
      <p>If Prolific does not open, copy this code and enter it there.</p>
      <label for="prolific-code">Prolific completion code</label>
      <input id="prolific-code" type="text" value="${esc(completionPath.code)}" size="12" readonly>
      <button id="copy-prolific-code" type="button" class="secondary">Copy code</button>
      <p id="copy-prolific-status" class="subtle" role="status"></p>
      <p id="prolific-redirect-status" class="subtle" role="status"></p>`;
  }

  function bindProlificCompletion(completionPath) {
    if (!completionPath || runtime.isTestMode) return;
    main.querySelector('#copy-prolific-code').onclick = async () => {
      const input = main.querySelector('#prolific-code');
      const feedback = main.querySelector('#copy-prolific-status');
      try {
        await navigator.clipboard.writeText(input.value);
        feedback.textContent = 'Code copied.';
      } catch {
        input.focus();
        input.select();
        feedback.textContent = 'The code is selected. Use your browser’s copy command.';
      }
    };
    if (prolificRedirectScheduled) return;
    prolificRedirectScheduled = true;
    const timer = window.setTimeout(() => {
      if (navigator.onLine !== false) {
        try {
          location.assign(completionPath.url);
          return;
        } catch {
          // Keep the manual link and code available if navigation cannot start.
        }
      }
      main.querySelector('#prolific-redirect-status').textContent = 'Automatic return could not start. Use the link or copy the code above.';
    }, 2500);
    main.querySelector('#prolific-complete').addEventListener('click', () => window.clearTimeout(timer), { once: true });
  }

  function canRetryData() {
    return uploadReport && (uploadReport.overall_status === 'local_only'
      ? status === 'data_save_error'
      : Object.values(uploadReport.files).some(file =>
        !file.ok && !file.duplicate_filename && file.delivery_state !== 'skipped'));
  }

  function renderUploadStatusHtml() {
    if (!uploadReport) return '';
    const { files, overall_status: overall } = uploadReport;
    const queued = Object.values(files).some(file => file.status === 202);
    const duplicate = Object.values(files).some(file => file.duplicate_filename);
    let detail = '';
    if (queued) detail = '<p>Your submission is still being saved. Contact the research team through Prolific Messages to check its status.</p>';
    if (duplicate) detail += '<p>The research team can verify whether your data was saved. Contact them through Prolific Messages.</p>';
    if (!detail && ['partial_failure', 'failed', 'withdrawn_purge_failed'].includes(overall)) {
      detail = '<p>We could not confirm that all of your data was saved. If the problem continues, contact the research team through Prolific Messages.</p>';
    }
    const retry = canRetryData()
      ? '<button id="retry-upload" type="button">Retry saving data</button><p id="save-status" role="status"></p>' : '';
    const details = runtime.showResearcherTools && runtime.datapipeEnabled
      ? `<p class="subtle">DataPipe delivery</p><ul class="status-list">${Object.values(files).map(file =>
        `<li><code>${esc(file.filename)}</code> · ${esc(DP.describeDeliveryState(file.delivery_state))} · HTTP ${esc(file.status)}</li>`
      ).join('')}</ul>` : '';
    return detail + retry + details;
  }

  function endScreen() {
    if (endRendered) return;
    endRendered = true;
    closeModal();
    currentScreen = 'end';
    release();
    const completed = status === 'completed';
    let message = '';
    if (completed) {
      message = UI.completion(finishedBlocks, finishedVideos, plan.length, evalTotals.videoCount, !runtime.datapipeEnabled);
    } else if (status === 'repeated_attention_violation') {
      message = `<h1>${esc(copy.attentionEnd.title)}</h1>${UI.paragraphs(copy.attentionEnd.body)}`;
    } else if (status === 'consent_declined') {
      message = '<h1>Participation declined</h1><p>Please return to Prolific and return your submission.</p>';
    } else if (status === 'ineligible') {
      message = '<h1>Eligibility requirements not met</h1><p>Please return to Prolific for the next steps.</p>';
    } else if (status === 'voluntary_withdrawal') {
      message = '<h1>You have stopped the study</h1><p>This session has ended. To request deletion of your research data, contact the research team through Prolific Messages with your Prolific ID.</p><p>Please return to Prolific.</p>';
    } else if (status === 'data_save_error') {
      message = '<h1>Data saving could not be confirmed</h1><p>Keep this page open while you retry or contact the research team through Prolific Messages.</p>';
    } else {
      message = '<h1>The study ended because of a technical problem</h1><p>Contact the research team through Prolific Messages.</p><p>Please return to Prolific.</p>';
    }

    const testTools = runtime.showResearcherTools && consentConfirmed && !isPurgeWithdrawal()
      ? `<div class="screen-footer"><div class="footer-primary">
          <button id="raw" type="button" class="secondary">Export raw JSON</button>
          <button id="csv" type="button" class="secondary">Export analysis CSV</button>
          <button id="previous" type="button" class="secondary">Export all saved test runs</button>
        </div></div>
        <p class="subtle">Status ${esc(status)} · Warnings ${attn.warningCount} · Saved local runs ${countSavedRuns()}</p>` : '';
    const testRestart = runtime.showResearcherTools ? `<p><a href="${esc(restartHref())}">Start a new test run</a></p>` : '';
    const reference = consentRecord ? `<p class="subtle">Reference ID ${esc(runId)}</p>` : '';
    const completionPath = UI.prolificCompletionPath(status);
    const returnLink = prolificReturn(completionPath);
    main.innerHTML = `<section class="screen">${message}${renderUploadStatusHtml()}${returnLink}${reference}${testTools}${testRestart}</section>`;
    bindProlificCompletion(completionPath);

    const retry = main.querySelector('#retry-upload');
    if (retry) retry.onclick = async () => {
      retry.disabled = true;
      setSaveProgressMessage('Retrying data storage…');
      uploadReport = await DP.retryFailedUploads({
        runtime,
        report: uploadReport,
        status: finalOutcome,
        getRawJsonString: () => finalPayload.raw,
        getAnalysisCsvString: () => finalPayload.csv,
        onStatusUpdate: setSaveProgressMessage
      });
      confirmFinalStatus();
      endRendered = false;
      endScreen();
    };

    if (testTools) {
      main.querySelector('#raw').onclick = () =>
        download(filenames.rawJson, JSON.stringify(raw(), null, 2), 'application/json');
      main.querySelector('#csv').onclick = () =>
        download(filenames.analysisCsv, D.csv(rows, Q), 'text/csv;charset=utf-8');
      main.querySelector('#previous').onclick = () => {
        const all = [];
        try {
          for (let i = 0; i < localStorage.length; i++) {
            const key = localStorage.key(i);
            if (key?.startsWith(STORAGE_PREFIX) || key?.startsWith(LEGACY_PREFIX)) {
              all.push(JSON.parse(localStorage.getItem(key)));
            }
          }
        } catch {
          alert('Unable to retrieve all saved runs.');
          return;
        }
        download('TEST_V2_saved_runs.json', JSON.stringify(all, null, 2), 'application/json');
      };
    }
  }

  function renderFooter(primaryHtml, stopId = 'stop-study-btn', stopLabel = 'Stop study') {
    return `<div class="screen-footer"><div class="footer-primary">${primaryHtml}</div><div class="footer-secondary"><button id="${stopId}" type="button" class="btn-stop">${esc(stopLabel)}</button></div></div>`;
  }

  function practiceCueConfig(mocked) {
    const { signalOnsetSec, cueStartSec, cueEndSec } = mocked
      ? { signalOnsetSec: 1, cueStartSec: 0.8, cueEndSec: 2.4 } : cfg.practice;
    return {
      ...cfg.evaluationCue,
      enabled: true,
      byBlock: { practice_t2: { leadTimeSec: signalOnsetSec - cueStartSec, cueEndSec } },
      byVideo: { practice_t2: { evaluationStartSec: signalOnsetSec } }
    };
  }

  async function preparePractice() {
    const { videoFile, signalOnsetSec, cueStartSec, cueEndSec } = cfg.practice;
    const sameStimulus = typeof videoFile === 'string' && videoFile.length && (() => {
      try {
        const path = decodeURIComponent(new URL(videoFile, document.baseURI).pathname).toLowerCase();
        return stimuli.some(item => path.endsWith('/' + item.video_file.toLowerCase()) ||
          path.split('/').pop() === item.video_file.toLowerCase().split('/').pop());
      } catch { return true; }
    })();
    const configured = typeof videoFile === 'string' && videoFile.trim() && !sameStimulus &&
      [signalOnsetSec, cueStartSec, cueEndSec].every(Number.isFinite) &&
      signalOnsetSec >= 0 && cueStartSec >= 0 && cueEndSec > Math.max(signalOnsetSec, cueStartSec);
    if (configured && !runtime.mockAll) {
      try {
        const response = await fetch(videoFile, { method: 'HEAD', cache: 'no-store', signal: AbortSignal.timeout(cfg.preloadTimeoutMs) });
        if (response.ok && !response.headers.get('content-type')?.includes('text/html')) return true;
      } catch { /* Test mode can use simulated practice if the asset is unavailable. */ }
    }
    if (runtime.isTestMode) { practiceMock = true; return true; }
    main.innerHTML = '<section class="screen"><h1>Study temporarily unavailable</h1><p>The required practice video is unavailable or its timing has not been configured.</p></section>';
    return false;
  }

  function mockVideo(duration) {
    const video = Object.assign(new EventTarget(), { currentTime: 0, duration, paused: true, ended: false });
    let frame, wallStart, mediaStart;
    const advance = now => {
      video.currentTime = Math.min(duration, mediaStart + (now - wallStart) / 1000);
      video.dispatchEvent(new Event('timeupdate'));
      if (video.currentTime >= duration) {
        video.ended = video.paused = true;
        video.dispatchEvent(new Event('ended'));
      } else frame = requestAnimationFrame(advance);
    };
    video.play = async () => {
      if (!video.paused) return;
      video.paused = video.ended = false;
      mediaStart = video.currentTime;
      wallStart = performance.now();
      video.dispatchEvent(new Event('playing'));
      if (!video.paused) frame = requestAnimationFrame(advance);
    };
    video.pause = () => {
      video.paused = true;
      cancelAnimationFrame(frame);
      video.dispatchEvent(new Event('pause'));
    };
    return video;
  }

  function buildStudyTimeline() {
    const timeline = [];

    function add(kind, html, setup, data = {}, isPractice = false) {
      timeline.push({
        type: jsPsychHtmlButtonResponse,
        choices: [],
        stimulus: html,
        data: { screen_type: kind, ...data },

        on_load: () => {
          if (terminal) return;
          const container = jsPsych.getDisplayElement();
          currentScreen = kind;
          currentQuestionId = data.question_id ?? null;
          window.scrollTo(0, 0);
          if (data.block_id) currentBlockId = data.block_id;
          activeTrialHooks = null;
          resetScreenTiming();

          let done = false;
          const t = ++token;
          const complete = (extra = {}) => {
            if (done || terminal || t !== token) return;
            done = true;
            activeTrialHooks = null;
            if (!isPractice) count++;
            progress();
            const timing = getScreenTimingSnapshot();
            currentScreen = null;
            jsPsych.finishTrial({ rt: timing.raw_rt_ms, ...timing, ...extra });
          };
          setup?.(container, complete, t);
        }
      });
    }


    function addVideo(block, item, isPractice = false) {
      const mocked = isPractice ? practiceMock : isItemMocked(item);
      const cueConfig = isPractice ? practiceCueConfig(mocked) : cfg.evaluationCue;
      const cuePlan = Cue.plan(cueConfig, item, mocked && !isPractice);
      const info = { ...item, is_practice: isPractice };
      const nextLabel = isPractice ? 'Continue to study' : 'Continue to questions';
      const practiceIntro = isPractice ? `<div class="practice-video-intro${mocked ? ' mock' : ' is-overlay'}">
        <strong>${esc(copy.practice.videoTitle)}</strong><p>${esc(copy.practice.videoHint)}</p></div>` : '';
      add('video', `<section class="screen">
        <p class="block-position">${isPractice ? 'Practice' : `Block ${block.block_position} of ${plan.length}`}</p>
        <h2>${isPractice ? 'Practice video' : `Video ${item.within_block_order} of ${block.items.length}`}</h2>
        ${item.situation ? `<h3>Situation</h3><p>${esc(item.situation)}</p>` : ''}
        ${item.request ? `<h3>Your request</h3><p>${esc(item.request)}</p>` : ''}
        <div id="audio-notice" class="audio-notice"><span aria-hidden="true">🔊</span> Please make sure your audio is enabled and your volume is set to a comfortable level.</div>
        <div class="video-wrapper">
          ${mocked ? (isPractice ? '' : '<div class="mock" style="min-height:120px">DEV MOCK VIDEO — simulated playback</div>') : '<video id="stimulus-video" tabindex="-1" oncontextmenu="return false" playsinline preload="auto" disablepictureinpicture disableremoteplayback></video>'}
          ${practiceIntro}
          ${cuePlan.evaluation_cue_enabled ? `<span id="evaluation-cue" class="evaluation-cue" hidden>${esc(cuePlan.evaluation_cue_text)}</span>` : ''}
        </div>
        <p id="vstatus" class="subtle" aria-live="polite"></p>
        ${renderFooter(`<button id="play" type="button">Play video</button>${!isPractice && item.within_block_order > 1 ? breakButton : ''}
          <div class="video-actions" hidden><button id="replay" class="secondary" type="button" disabled>Replay video</button><button id="video-next" type="button" disabled>${nextLabel}</button></div>`)}
      </section>`, (el, done, t) => {
        const state = {
          ...info, ...cuePlan, mocked_video: mocked, playback_count: 0, video_play_count: 0,
          video_replay_count: 0, video_replay_completed_count: 0, video_total_watch_time_ms: 0,
          video_first_play_start_time: null, video_first_play_end_time: null, video_last_play_end_time: null,
          video_to_question_transition_time: null, video_post_play_decision_time_ms: null,
          video_playbacks: [], video_restart_count: 0, stall_count: 0, video_completed: false
        };
        const row = current = isPractice ? Object.assign(practice, state, { practice_started: true }) : {
          ...meta, ...state, block_order: order.join(' > '), answered_count: 0,
          expected_question_count: Q[item.signal_stage].length, trial_completed: false, ranking_completed: false,
          trial_active_rt_ms: 0, trial_distraction_duration_ms: 0, trial_warning_duration_ms: 0
        };
        if (!isPractice) {
          delete row.device;
          delete row.filenames;
          delete row.attention_policy;
          delete row.mocked_video_ids;
          rows.push(row);
        }

        const video = mocked ? mockVideo(isPractice ? 3 : 0.26) : el.querySelector('#stimulus-video');
        if (!mocked) {
          activeVideo = video;
          video.muted = false;
          video.src = urls.get(item.video_id) || item.video_file;
        }
        const play = el.querySelector('#play');
        const replay = el.querySelector('#replay');
        const next = el.querySelector('#video-next');
        const actions = el.querySelector('.video-actions');
        const notice = el.querySelector('#audio-notice');
        const message = el.querySelector('#vstatus');
        const pause = !isPractice && item.within_block_order > 1 ? offerBreak(el) : null;
        let watchdog, attempt, wantsReplay = false, canAdvance = false, resuming = false;
        let lastPosition = 0, lastEndMs = null, internalSeek = false, modalPaused = false;
        const entered = ts();
        const blocked = () => terminal || t !== token || stopModalOpen || warningModalOpen;
        const cue = cuePlan.evaluation_cue_enabled ? Cue.attach(video, el.querySelector('#evaluation-cue'), row, ts, (visible, videoSec, elapsedMs) => {
          const event = { visible, video_time_sec: videoSec, elapsed_ms: elapsedMs, playback_count: row.video_play_count };
          if (isPractice) practice.practice_cue_events.push(event);
          log(visible ? 'evaluation_cue_shown' : 'evaluation_cue_hidden', event);
        }) : null;

        function armWatchdog() {
          clearTimeout(watchdog);
          if (mocked) return;
          watchdog = setTimeout(() => halt('technical_error', 'playback_timeout'), cfg.playbackTimeoutMs);
        }
        function sample() {
          const position = video.currentTime;
          if (attempt && !internalSeek && !video.seeking && position > lastPosition) {
            const delta = Math.round(position * 1000) - Math.round(lastPosition * 1000);
            attempt.watch_ms += delta;
            row.video_total_watch_time_ms += delta;
          }
          lastPosition = position;
        }
        function recordAttemptEnd(outcome) {
          if (!attempt) return;
          sample();
          attempt.outcome = outcome;
          attempt.end_time = new Date().toISOString();
          log('video_playback_ended', { playback_count: row.video_play_count, outcome });
          attempt = null;
        }
        function pauseAndReset() {
          cue?.hide();
          video.pause();
          if (video.currentTime !== 0) {
            internalSeek = !mocked;
            video.currentTime = 0;
          }
          lastPosition = 0;
        }
        async function start(replaying) {
          if (blocked() || (replaying && !canAdvance)) return;
          if (!resuming) wantsReplay = replaying;
          canAdvance = false;
          replay.disabled = next.disabled = true;
          play.disabled = true;
          if (pause) pause.hidden = true;
          if (replaying) pauseAndReset();
          armWatchdog();
          try {
            await video.play();
          } catch (error) {
            if (terminal || t !== token) return;
            clearTimeout(watchdog);
            log('video_play_failed', { message: String(error) });
            play.hidden = play.disabled = false;
            play.textContent = 'Resume video';
            resuming = true;
            message.textContent = 'Playback could not start. Try again.';
          }
        }

        const handlers = {
          loadedmetadata: () => {
            if (!Number.isFinite(video.duration)) return;
            row.video_duration_s = video.duration;
            if (row.evaluation_cue_enabled) row.evaluation_cue_planned_end_sec ??= video.duration;
            if (isPractice && cuePlan.evaluation_cue_enabled &&
                (video.duration <= cuePlan.evaluation_cue_planned_start_sec || video.duration < cuePlan.evaluation_cue_planned_end_sec)) {
              halt('technical_error', 'practice_cue_outside_video');
            }
          },
          playing: () => {
            if (blocked() || modalPaused) { video.pause(); return; }
            if (!attempt) {
              const startTime = new Date().toISOString();
              row.video_play_count++;
              row.playback_count = row.video_play_count;
              if (wantsReplay) row.video_replay_count++;
              row.video_first_play_start_time ??= startTime;
              row.video_start_ms ??= ts();
              attempt = { play_number: row.video_play_count, replay: wantsReplay, start_time: startTime, watch_ms: 0 };
              row.video_playbacks.push(attempt);
              if (isPractice) {
                practice.practice_play_count = row.video_play_count;
                practice.practice_replay_count = row.video_replay_count;
              }
              log(wantsReplay ? 'video_replay_started' : 'video_started', { playback_count: row.video_play_count });
            }
            resuming = false;
            notice.hidden = true;
            if (isPractice && !mocked) el.querySelector('.practice-video-intro').hidden = true;
            play.hidden = true;
            message.textContent = 'Video playing…';
            armWatchdog();
          },
          timeupdate: () => {
            if (attempt && video.currentTime > lastPosition && !modalPaused && !video.ended) armWatchdog();
            sample();
          },
          waiting: () => { if (attempt && !modalPaused) { row.stall_count++; log('video_waiting'); } },
          seeking: () => { if (!internalSeek && attempt && !terminal) halt('technical_error', 'unexpected_video_seek'); },
          seeked: () => { internalSeek = false; lastPosition = video.currentTime; },
          ratechange: () => { if (video.playbackRate !== 1) video.playbackRate = 1; },
          error: () => { if (!terminal && t === token) halt('technical_error', 'video_error'); },
          ended: () => {
            if (!attempt || terminal || t !== token) return;
            clearTimeout(watchdog);
            cue?.hide();
            if (attempt.replay) row.video_replay_completed_count++;
            recordAttemptEnd('completed');
            lastEndMs = ts();
            row.video_end_ms = lastEndMs;
            row.video_last_play_end_time = new Date().toISOString();
            row.video_first_play_end_time ??= row.video_last_play_end_time;
            row.video_completed = true;
            canAdvance = true;
            actions.hidden = false;
            replay.disabled = next.disabled = false;
            message.textContent = 'Video completed. You may replay the video or continue to the questions.';
            if (isPractice) message.textContent = 'Video completed. You may replay the video or continue to the study.';
            log('video_completed', { playback_count: row.video_play_count });
          }
        };
        for (const [event, handler] of Object.entries(handlers)) video.addEventListener(event, handler);
        cleanup = () => {
          clearTimeout(watchdog);
          cue?.dispose();
          recordAttemptEnd('interrupted');
          if (isPractice) practice.practice_duration_ms = ts() - entered;
          for (const [event, handler] of Object.entries(handlers)) video.removeEventListener(event, handler);
          if (mocked) video.pause();
        };
        activeTrialHooks = {
          pauseForModal: () => { modalPaused = true; clearTimeout(watchdog); if (attempt) video.pause(); },
          resumeAfterStopCancel: () => {
            modalPaused = false;
            if (!video.ended && (attempt || (!play.hidden && play.disabled && !canAdvance))) {
              resuming = true;
              void start(false);
            }
          },
          resetAfterWarning: () => {
            modalPaused = false;
            if (!attempt || !attnCfg.restartVideoAfterWarning) return;
            recordAttemptEnd('attention_restart');
            pauseAndReset();
            wantsReplay = false;
            row.video_restart_count++;
            row.video_restart_reason = 'attention_warning';
            play.hidden = play.disabled = false;
            play.textContent = 'Play video';
            resuming = true;
            message.textContent = 'Please watch the video again from the beginning.';
            log('video_restarted_after_warning', { playback_count: row.video_play_count });
          }
        };
        play.onclick = () => { void start(false); };
        replay.onclick = () => { void start(true); };
        next.onclick = () => {
          if (!canAdvance || blocked()) return;
          row.video_to_question_transition_time = isPractice ? null : new Date().toISOString();
          row.video_post_play_decision_time_ms = ts() - lastEndMs;
          if (isPractice) practice.practice_completed = true;
          log(isPractice ? 'practice_completed' : 'video_to_questions');
          stopMedia();
          done(row);
        };
        el.querySelector('#stop-study-btn').onclick = openStopConfirmation;
        log(isPractice ? 'practice_started' : 'video_ready', { mocked_video: mocked });
      }, info, isPractice);
    }

    function addQuestionnaire(block, item) {
      const questions = Q[item.signal_stage];
      const html = questions.map((q, i) => {
        const name = `response-${i}`;
        const choices = q.type === 'likert' ? (q.scaleType === 'confidence' ? Q.confidenceScale : Q.scale)
          .map((label, index) => [index + 1, label]) : q.options;
        const input = q.type === 'text'
          ? `<textarea name="${name}" rows="5" aria-label="${esc(q.text)}" required placeholder="Please describe your interpretation in your own words."></textarea>`
          : `<div class="${q.type === 'likert' ? 'likert' : ''}">${choices.map(([value, label]) =>
            `<label class="choice">${q.type === 'likert' ? `<span class="number">${value}</span>` : ''}<input type="radio" name="${name}" value="${esc(value)}" required>${esc(label)}</label>`
          ).join('')}</div>`;
        const other = D.hasOtherOption(q) ? `<div class="question-other" hidden><label>Please specify: <input name="other-${i}" type="text" disabled></label></div>` : '';
        return `<fieldset class="video-question"><legend>${i + 1}. ${esc(q.text)}</legend>${input}${other}</fieldset>`;
      }).join('');

      add('question', `<section class="screen"><h2>Questions about this video</h2><form id="answerForm">
        ${html}<p id="answer-progress" aria-live="polite">0 of ${questions.length} questions answered</p>
        ${renderFooter(`<button type="submit" id="submit-questions" disabled>${item.within_block_order === block.items.length ? 'Continue to ranking' : 'Next video'}</button>`)}
        </form></section>`, (el, done) => {
        const form = el.querySelector('#answerForm');
        const fieldsets = [...form.querySelectorAll('.video-question')];
        const edits = questions.map(() => ({ first: null, last: null, changes: 0, order: null, previous: null }));
        let order = 0;
        current.questionnaire_start_time = new Date().toISOString();
        const read = i => {
          const q = questions[i];
          const fieldset = fieldsets[i];
          const value = q.type === 'text' ? fieldset.querySelector('textarea').value.trim() : fieldset.querySelector('input:checked')?.value;
          const other = value === 'other' ? fieldset.querySelector('input[type=text]').value.trim() : null;
          return { value: q.type === 'likert' && value ? Number(value) : value || null, other };
        };
        const completeResponse = ({ value, other }) => value !== null && (value !== 'other' || Boolean(other));
        const update = () => {
          const answered = questions.map((_, i) => read(i)).filter(completeResponse).length;
          form.querySelector('#answer-progress').textContent = `${answered} of ${questions.length} questions answered`;
          form.querySelector('#submit-questions').disabled = answered !== questions.length;
        };
        fieldsets.forEach((fieldset, i) => {
          fieldset.addEventListener('input', () => {
            const otherField = fieldset.querySelector('.question-other');
            if (otherField) {
              const other = fieldset.querySelector('input:checked')?.value === 'other';
              otherField.hidden = !other;
              otherField.querySelector('input').disabled = !other;
              if (!other) otherField.querySelector('input').value = '';
            }
            const response = read(i);
            const edit = edits[i];
            const key = JSON.stringify(response);
            if (key !== edit.previous && completeResponse(response)) {
              const elapsed = getScreenTimingSnapshot().raw_rt_ms;
              if (edit.first === null) { edit.first = elapsed; edit.order = ++order; }
              else edit.changes++;
              edit.last = elapsed;
            }
            edit.previous = key;
            update();
          });
        });
        form.querySelector('#stop-study-btn').onclick = openStopConfirmation;
        form.onsubmit = event => {
          event.preventDefault();
          if (terminal || stopModalOpen || warningModalOpen) return;
          const responses = questions.map((_, i) => read(i));
          if (!responses.every(completeResponse)) return;
          const timing = getScreenTimingSnapshot();
          current.questionnaire_submit_time = new Date().toISOString();
          current.questionnaire_total_rt_ms = timing.raw_rt_ms;
          current.trial_active_rt_ms = timing.active_rt_ms;
          current.trial_distraction_duration_ms = timing.distraction_duration_ms;
          current.trial_warning_duration_ms = timing.warning_duration_ms;
          current.answered_count = questions.length;
          current.trial_completed = true;
          const itemRecords = responses.map(({ value, other }, i) => {
            const q = questions[i];
            const edit = edits[i];
            current[q.field] = value;
            if (D.hasOtherOption(q)) current[D.getOtherFieldName(q)] = other;
            current[`q${i + 1}_rt_ms`] = edit.last;
            if (q.skipWhen?.rtField) {
              current[q.skipWhen.rtField] = edit.last;
              current[q.skipWhen.skippedFlagField] = false;
              current[q.skipWhen.skipReasonField] = '';
            }
            const itemData = {
              question_id: q.id, field: q.field, response: value, other, skipped: false, skip_reason: null,
              rt_ms: edit.last, active_rt_ms: null, distraction_duration_ms: null, warning_duration_ms: null,
              elapsed_ms: ts(), item_first_response_rt_ms: edit.first, item_last_response_rt_ms: edit.last,
              item_response_change_count: edit.changes, item_final_response: value, item_response_order: edit.order
            };
            for (const [key, value] of Object.entries(itemData)) if (key.startsWith('item_')) current[`q${i + 1}_${key}`] = value;
            return itemData;
          });
          answers.push(...itemRecords.map(record => ({ ...item, ...record })));
          log('video_trial_complete', { answered_count: questions.length });
          if (!store()) { halt('technical_error', 'local_storage_failure'); return; }
          done({ questionnaire_total_rt_ms: timing.raw_rt_ms, item_responses: itemRecords });
        };
      }, item);
    }


    for (const block of plan) {
      add(
        'block_instructions',
        UI.blockInstructions(block.block_position, plan.length, renderFooter(
          `<button id="next" type="button">Start Block ${block.block_position}</button>${block.block_position > 1 ? breakButton : ''}`
        )),
        (el, done) => {
          current = null;
          currentBlockId = block.block_id;
          if (block.block_position > 1) offerBreak(el);
          el.querySelector('#next').onclick = () => {
            log('block_start', { block_id: block.block_id, block_position: block.block_position });
            done();
          };
          el.querySelector('#stop-study-btn').onclick = () => openStopConfirmation();
        },
        { block_id: block.block_id }
      );

      if (cfg.practice.enabled && block.block_position === 2) {
        add('practice_intro', `<section class="screen"><h2>Practice trial</h2>${UI.paragraphs(copy.practice.intro)}
          ${renderFooter('<button id="practice-start" type="button">Start practice</button>')}
          <p id="practice-status" role="status"></p></section>`, (el, done, t) => {
          const button = el.querySelector('#practice-start');
          el.querySelector('#stop-study-btn').onclick = openStopConfirmation;
          button.onclick = async () => {
            if (practiceMock) { done(); return; }
            button.disabled = true;
            const controller = new AbortController();
            aborter = controller;
            const timer = setTimeout(() => controller.abort(), cfg.preloadTimeoutMs);
            let finishAfterStopCancel = false;
            activeTrialHooks = { resumeAfterStopCancel: () => { if (finishAfterStopCancel) done(); } };
            try {
              const response = await fetch(practiceItem.video_file, { signal: controller.signal });
              if (!response.ok) throw new Error('Practice download failed');
              const blob = await response.blob();
              if (!blob.size || blob.type.includes('text/html')) throw new Error('Invalid practice video');
              if (terminal || t !== token) return;
              urls.set(practiceItem.video_id, URL.createObjectURL(blob));
              if (stopModalOpen) finishAfterStopCancel = true;
              else done();
            } catch {
              if (!terminal && t === token) {
                el.querySelector('#practice-status').textContent = 'The practice video could not load. Try again.';
                button.disabled = false;
              }
            } finally {
              clearTimeout(timer);
              if (aborter === controller) aborter = null;
            }
          };
        }, { is_practice: true }, true);
        addVideo(block, practiceItem, true);
        add('practice_complete', `<section class="screen"><h2>Practice complete</h2>${UI.paragraphs(copy.practice.complete)}
          ${renderFooter('<button id="practice-next" type="button">Start block videos</button>')}</section>`, (el, done) => {
          el.querySelector('#practice-next').onclick = () => done();
          el.querySelector('#stop-study-btn').onclick = openStopConfirmation;
        }, { is_practice: true }, true);
      }

      add(
        'preload',
        `<section class="screen"><h1>Preparing videos</h1><p id="loadstate">Loading videos for this part…</p>${renderFooter('<button id="retry" type="button" hidden>Retry loading</button>')}</section>`,
        (el, done, t) => {
          const p = el.querySelector('#loadstate');
          const retry = el.querySelector('#retry');
          let finishAfterStopCancel;
          activeTrialHooks = { resumeAfterStopCancel: () => finishAfterStopCancel?.() };

          async function load() {
            release();
            retry.hidden = true;
            aborter = new AbortController();
            const controller = aborter;
            const timer = setTimeout(() => controller.abort(), cfg.preloadTimeoutMs);
            try {
              const realItems = block.items.filter(item => !isItemMocked(item));
              let i = 0;
              for (const item of realItems) {
                p.textContent = `Loading video ${++i} of ${realItems.length}…`;
                const res = await fetch(item.video_file, { signal: controller.signal });
                if (!res.ok) {
                  const err = new Error(`HTTP ${res.status} ${item.video_file}`);
                  err.code = 'preload_http_error';
                  throw err;
                }
                const blob = await res.blob();
                if (!blob.size || blob.type.includes('text/html')) {
                  const err = new Error('Invalid video: ' + item.video_file);
                  err.code = 'preload_invalid_media';
                  throw err;
                }
                if (terminal || t !== token) return;
                urls.set(item.video_id, URL.createObjectURL(blob));
              }
              if (terminal || t !== token) return;
              log('block_preload_complete', {
                block_id: block.block_id,
                real_count: realItems.length,
                mocked_count: block.items.length - realItems.length
              });
              const complete = () => done({ preload_ok: true });
              if (stopModalOpen) finishAfterStopCancel = complete;
              else complete();
            } catch (e) {
              if (terminal || t !== token) return;
              const preloadErrorKind = e?.name === 'AbortError'
                ? 'preload_timeout'
                : (e?.code || (navigator.onLine === false ? 'network_offline' : 'preload_network_error'));
              release();
              log('technical_error', {
                subtype: 'preload_error',
                message: String(e),
                error_kind: preloadErrorKind,
                block_id: block.block_id
              });
              p.textContent = 'A video could not be loaded. Check your connection and retry, or stop the study.';
              retry.hidden = false;
            } finally {
              clearTimeout(timer);
              if (aborter === controller) aborter = null;
            }
          }

          retry.onclick = load;
          el.querySelector('#stop-study-btn').onclick = openStopConfirmation;
          load();
        },
        { block_id: block.block_id }
      );

      for (const item of block.items) {
        addVideo(block, item);
        addQuestionnaire(block, item);
      }

      const rankMeta = Q.rankings?.[block.block_id];
      if (rankMeta) {
        const candidates = D.makeRankingCandidates(block.items);
        const cuePlans = candidates.map(cand => Cue.plan(cfg.evaluationCue, cand, isItemMocked(cand)));
        const rankOptionsHtml = `<option value="">Select rank…</option>` +
          candidates.map((_, idx) => {
            const r = idx + 1;
            const suffix = r === 1 ? ' — Most preferred' : r === candidates.length ? ' — Least preferred' : '';
            return `<option value="${r}">${r}${suffix}</option>`;
          }).join('');

        const cardsHtml = candidates.map((cand, idx) => {
          const mocked = isItemMocked(cand);
          return `<article class="rank-card" data-cond="${esc(cand.condition_id)}">
            <span class="subtle" id="rstate-${idx}" aria-live="polite"></span>
            <div class="rank-card-header">
              <h3>${esc(cfg.rankingMovementNames[cand.condition_id])}</h3>
            </div>
            <div class="video-wrapper">${mocked
              ? `<div class="mock">DEV MOCK VIDEO (${esc(cand.display_label)})</div>`
              : `<video id="rvideo-${idx}" tabindex="-1" oncontextmenu="return false" playsinline preload="auto" disablepictureinpicture disableremoteplayback></video>`}
              ${cuePlans[idx].evaluation_cue_enabled ? `<span id="rank-cue-${idx}" class="evaluation-cue" hidden>${esc(cuePlans[idx].evaluation_cue_text)}</span>` : ''}
            </div>
            <div class="rank-controls">
              <button type="button" class="secondary rank-play-btn" data-idx="${idx}">Play video</button>
            </div>
            <div class="rank-select-wrap">
              <label for="rank-sel-${idx}">Preference rank (1 = Most, ${candidates.length} = Least)</label>
              <select id="rank-sel-${idx}" class="rank-select" data-cond="${esc(cand.condition_id)}" data-idx="${idx}" required>${rankOptionsHtml}</select>
            </div>
          </article>`;
        }).join('');

        add(
          'ranking',
          `<section class="screen wide">
            <p class="subtle">Block ${block.block_position} of ${plan.length} &middot; Preference Ranking</p>
            <h2>${esc(rankMeta.text)}</h2>
            <p class="subtle">${esc(rankMeta.scaleHint)}. Assign each rank (1–${candidates.length}) to exactly one movement.</p>
            <p>${esc(copy.rankingReview.names)}</p>
            ${cuePlans.some(plan => plan.evaluation_cue_enabled || plan.evaluation_cue_planned_start_sec !== null) ? `<p>${esc(copy.rankingReview.cue)}</p>` : ''}
            <form id="rankingForm">
              <div class="ranking-grid">${cardsHtml}</div>
              <p id="rank-err" class="error" role="alert"></p>
              ${renderFooter(`<button id="rank-submit" type="submit">Continue</button>${breakButton}`)}
            </form>
          </section>`,
          (el, done, t) => {
            current = null;
            currentBlockId = block.block_id;
            const form = el.querySelector('#rankingForm');
            const errEl = el.querySelector('#rank-err');
            const selects = Array.from(el.querySelectorAll('.rank-select'));
            const playBtns = Array.from(el.querySelectorAll('.rank-play-btn'));
            const pause = offerBreak(el);
            for (const control of [...selects, ...playBtns]) {
              control.addEventListener(control.tagName === 'SELECT' ? 'change' : 'click', () => { pause.hidden = true; });
            }
            el.querySelector('#stop-study-btn').onclick = () => openStopConfirmation();

            log('ranking_started', {
              ranking_id: rankMeta.id,
              block_id: block.block_id,
              candidates: candidates.map(c => ({
                display_position: c.display_position,
                display_label: c.display_label,
                movement_name: cfg.rankingMovementNames[c.condition_id],
                condition_id: c.condition_id,
                gesture_id: c.gesture_id
              }))
            });

            const blocked = () => terminal || t !== token || stopModalOpen || warningModalOpen;
            let activeReview = null;
            const reviews = candidates.map((cand, idx) => {
              const realVideo = el.querySelector(`#rvideo-${idx}`);
              const video = realVideo || mockVideo(0.25);
              if (realVideo) realVideo.src = urls.get(cand.video_id) || cand.video_file;
              const btn = playBtns[idx];
              const card = btn.closest('.rank-card');
              const statusEl = el.querySelector(`#rstate-${idx}`);
              const cuePlan = cuePlans[idx];
              const review = { requests: 0, playCount: 0, watchMs: 0, cueEvents: [] };
              let attempt = null;
              let lastTime = 0;
              const detail = { ranking_id: rankMeta.id, block_id: block.block_id, condition_id: cand.condition_id,
                video_id: cand.video_id, mocked_video: !realVideo };

              function sample() {
                const mediaMs = Math.round(video.currentTime * 1000);
                if (realVideo && activeReview === review && attempt?.started && !video.seeking && mediaMs >= lastTime) {
                  review.watchMs += mediaMs - lastTime;
                }
                lastTime = mediaMs;
              }

              const cue = cuePlan.evaluation_cue_enabled ? Cue.attach(video, el.querySelector(`#rank-cue-${idx}`), cuePlan, ts,
                (visible, videoTime, elapsedMs) => {
                  const event = { visible, video_time_sec: videoTime, elapsed_ms: elapsedMs, play_count: review.playCount };
                  review.cueEvents.push(event);
                  log('ranking_evaluation_cue', { ...detail, ...event });
                }) : null;

              review.stop = (outcome = 'paused') => {
                if (activeReview !== review) return;
                sample();
                activeReview = null;
                video.pause();
                cue?.hide();
                card.classList.remove('is-playing');
                btn.textContent = review.playCount ? 'Replay video' : 'Play video';
                statusEl.textContent = { completed: 'Finished', failed: 'Could not play. Try again.' }[outcome] || 'Paused';
                log('ranking_video_playback_ended', { ...detail, outcome, play_count: review.playCount,
                  watch_time_ms: realVideo ? review.watchMs : null });
                attempt = null;
              };

              const handlers = {
                playing: () => {
                  if (activeReview !== review || blocked()) { video.pause(); cue?.hide(); return; }
                  if (attempt.started) return;
                  attempt.started = true;
                  review.playCount++;
                  log('ranking_video_started', { ...detail, play_count: review.playCount });
                },
                timeupdate: sample,
                seeked: () => { lastTime = Math.round(video.currentTime * 1000); },
                ended: () => review.stop('completed'),
                error: () => review.stop('failed')
              };
              for (const [event, handler] of Object.entries(handlers)) video.addEventListener(event, handler);
              btn.onclick = async () => {
                if (blocked()) return;
                if (activeReview === review) { review.stop(); return; }
                activeReview?.stop('switched');
                activeReview = review;
                const requested = attempt = { started: false };
                review.requests++;
                cue?.hide();
                card.classList.add('is-playing');
                btn.textContent = 'Pause';
                statusEl.textContent = 'Playing…';
                try {
                  video.currentTime = 0;
                  lastTime = 0;
                  await video.play();
                } catch {
                  if (attempt === requested) review.stop('failed');
                }
              };
              review.dispose = () => {
                review.stop('closed');
                cue?.dispose();
                for (const [event, handler] of Object.entries(handlers)) video.removeEventListener(event, handler);
                if (realVideo) { realVideo.removeAttribute('src'); realVideo.load(); }
              };
              return review;
            });

            function validateRanks(showMissingError = false) {
              const vals = selects.map(s => s.value);
              const counts = new Map();
              vals.forEach(v => { if (v) counts.set(v, (counts.get(v) || 0) + 1); });

              let hasDup = false;
              let hasMissing = false;
              selects.forEach(s => {
                const card = s.closest('.rank-card');
                const dup = Boolean(s.value && counts.get(s.value) > 1);
                if (dup) hasDup = true;
                if (!s.value) hasMissing = true;
                card?.classList.toggle('has-dup', dup);
              });

              if (hasDup) {
                errEl.textContent = `Duplicate rank selected. Each rank from 1 to ${candidates.length} can only be assigned once.`;
                return false;
              }
              if (showMissingError && hasMissing) {
                errEl.textContent = `Please assign a unique rank (1–${candidates.length}) to all ${candidates.length} movements before continuing.`;
                return false;
              }
              errEl.textContent = '';
              return !hasMissing;
            }

            selects.forEach(s => {
              s.addEventListener('change', () => validateRanks(false));
            });

            activeTrialHooks = {
              pauseForModal: () => activeReview?.stop('modal'),
              resumeAfterStopCancel: () => {},
              resetAfterWarning: () => {} // Preserve candidate mapping and entered ranks!
            };

            cleanup = () => reviews.forEach(review => review.dispose());

            form.onsubmit = e => {
              e.preventDefault();
              if (terminal || stopModalOpen || warningModalOpen) return;
              if (!validateRanks(true)) return;

              activeReview?.stop('ranking_submitted');
              const timing = getScreenTimingSnapshot();

              const rankedEntries = candidates.map((cand, idx) => {
                const rankVal = Number(selects[idx].value);
                const review = reviews[idx];
                const replays = review.requests;
                const row = rows.find(r => r.condition_id === cand.condition_id);
                if (row) {
                  row.gesture_preference_rank = rankVal;
                  row.ranking_completed = true;
                  row.ranking_display_position = cand.display_position;
                  row.ranking_display_label = cand.display_label;
                  row.ranking_rt_ms = timing.raw_rt_ms;
                  row.ranking_active_rt_ms = timing.active_rt_ms;
                  row.ranking_video_replay_count = replays;
                }
                return {
                  display_position: cand.display_position,
                  display_label: cand.display_label,
                  condition_id: cand.condition_id,
                  gesture_id: cand.gesture_id,
                  gesture_type: cand.gesture_type,
                  video_id: cand.video_id,
                  movement_name: cfg.rankingMovementNames[cand.condition_id],
                  rank: rankVal,
                  replay_count: replays,
                  ranking_video_play_count: review.playCount,
                  ranking_video_total_watch_time_ms: isItemMocked(cand) ? null : review.watchMs,
                  ranking_evaluation_cue_events: review.cueEvents,
                  evaluation_cue_context_offset_sec: cuePlans[idx].evaluation_cue_context_offset_sec
                };
              });

              const rankingRecord = {
                ranking_id: rankMeta.id,
                block_id: block.block_id,
                block_position: block.block_position,
                completed_at: new Date().toISOString(),
                elapsed_ms: ts(),
                rt_ms: timing.raw_rt_ms,
                active_rt_ms: timing.active_rt_ms,
                distraction_duration_ms: timing.distraction_duration_ms,
                warning_duration_ms: timing.warning_duration_ms,
                candidates: rankedEntries
              };
              blockRankings.push(rankingRecord);

              log('ranking_completed', {
                ranking_id: rankMeta.id,
                block_id: block.block_id,
                rt_ms: timing.raw_rt_ms,
                active_rt_ms: timing.active_rt_ms
              });

              cleanup();
              cleanup = null;
              release(); // Free block blob URLs now that ranking is complete!
              if (!store()) {
                halt('technical_error', 'local_storage_failure');
                return;
              }
              done({
                ranking_id: rankMeta.id,
                block_id: block.block_id,
                rt_ms: timing.raw_rt_ms,
                active_rt_ms: timing.active_rt_ms,
                rankings: rankedEntries.map(x => ({ condition_id: x.condition_id, rank: x.rank, label: x.display_label, replays: x.replay_count }))
              });
            };
          },
          { block_id: block.block_id, ranking_id: rankMeta.id }
        );
      }
    }

    return timeline;
  }

  const PRE_TASK_STEPS = 6; // Information, consent, eligibility, background, instructions, audio

  function startJsPsychStudy() {
    if (jsPsychStarted || terminal) return;
    jsPsychStarted = true;

    // Dispose of the audio check before jsPsych mounts its own content.
    if (preAudioCtx) {
      try { preAudioCtx.close(); } catch {}
      preAudioCtx = null;
    }
    main.innerHTML = '';

    const studyTimeline = buildStudyTimeline();
    total = PRE_TASK_STEPS + studyTimeline.filter(trial => !trial.data.is_practice).length;
    progress();

    const extensions = [];
    if (runtime.datapipeEnabled && runtime.uploadRawJson) {
      const entry = DP.createExtensionEntry({
        extensionType: jsPsychExtensionPipe,
        runtime,
        filenames,
        getRawJsonString: () => prepareFinalPayload().raw,
        onExtensionSave: result => {
          extensionSaveResult = result;
        },
        waitMessage: '<section class="screen"><h1>Saving your responses…</h1><p id="save-status" aria-live="polite">Please keep this page open until saving is confirmed.</p></section>',
        doneMessage: '<section class="screen"><h1>Finishing…</h1><p>Finalizing your session.</p></section>'
      });
      if (entry) extensions.push(entry);
    }

    jsPsych = initJsPsych({
      display_element: main,
      extensions,
      on_finish: () => handleJsPsychFinish(),
      on_data_update: () => store()
    });

    jsPsych.data.addProperties({
      run_id: meta.run_id,
      research_id: meta.research_id,
      experiment_version: meta.experiment_version,
      questionnaire_version: meta.questionnaire_version,
      storage_mode: runtime.mode,
      test_mode: runtime.isTestMode,
      mock: runtime.mock,
      block_order: order.join(' > ')
    });

    jsPsych.run(studyTimeline).catch(e => {
      if (!terminal) {
        saveError = String(e);
        terminal = true;
        active = false;
        markStatus('technical_error', 'runtime_error');
        log('technical_error', { subtype: 'runtime_error', message: String(e) });
        stopMedia();
        release();
      }
      if (!finalizing) void handleJsPsychFinish();
    });
  }

  function renderPreScreen(kind, html, setup) {
    currentScreen = kind;
    currentQuestionId = null;
    const start = performance.now();
    main.innerHTML = html;
    window.scrollTo(0, 0);
    setup(() => {
      count++;
      progress();
      return Math.round(performance.now() - start);
    });
  }

  function showWelcome() {
    const testNotice = runtime.isTestMode
      ? '<p class="notice development-notice">Development test. Use synthetic participant information.</p>'
      : '';
    renderPreScreen('information_sheet', UI.informationSheet(testNotice), () => {
      main.querySelector('#save-pdf').onclick = () => window.print();
      main.querySelector('#print-sheet').onclick = () => window.print();
      main.querySelector('#decline').onclick = () => halt('consent_declined', 'consent_declined');
      main.querySelector('#consent-next').onclick = () => {
        const sheet = main.querySelector('.information-sheet').cloneNode(true);
        sheet.querySelectorAll('.print-controls, .development-notice').forEach(el => el.remove());
        showConsent(sheet.textContent.replace(/\s+/g, ' ').trim());
      };
    });
  }

  function showConsent(sheetText) {
    renderPreScreen('consent', UI.consentForm(), () => {
      const items = [...main.querySelectorAll('[name=consent-item]')];
      const agree = main.querySelector('#consent-agree');
      const update = () => {
        const confirmed = items.filter(item => item.checked).length;
        main.querySelector('#consent-count').textContent = `${confirmed} of ${items.length} statements confirmed`;
        main.querySelector('#consent-progress').value = confirmed;
        agree.disabled = confirmed !== items.length;
      };
      for (const item of items) {
        item.checked = false;
        item.onchange = update;
      }
      update();
      main.querySelector('#info-back').onclick = showWelcome;
      main.querySelector('#decline').onclick = () => halt('consent_declined', 'consent_declined');
      agree.onclick = () => {
        if (consentRecord || !items.every(item => item.checked)) return;
        const { title, intro, statements, confirmation } = copy.consent;
        const consentText = [title, intro, ...statements, confirmation].join('\n');
        consentRecord = {
          trial_type: 'informed_consent',
          consent_record_id: `${runId}_consent`,
          research_id: runId,
          consent_given: true,
          consent_timestamp_utc: new Date().toISOString(),
          document_version_date: null,
          study_version: cfg.version,
          run_id: runId,
          ...Object.fromEntries(items.map((item, i) => [`consent_item_${String(i + 1).padStart(2, '0')}`, item.checked]))
        };
        void saveConsent(sheetText, consentText);
      };
    });
  }

  async function documentHash(text) {
    const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
    return Array.from(new Uint8Array(hash), byte => byte.toString(16).padStart(2, '0')).join('');
  }

  function mappingForRun() {
    if (runtime.isTestMode) {
      return {
        trial_type: 'participant_mapping',
        research_id: runId,
        run_id: runId,
        prolific_pid: `TEST_PID_${shortId}`,
        prolific_study_id: 'TEST_STUDY',
        prolific_session_id: `TEST_SESSION_${shortId}`
      };
    }
    return {
      trial_type: 'participant_mapping',
      research_id: runId,
      run_id: runId,
      ...prolificIdentity
    };
  }

  async function saveConsent(sheetText, consentText) {
    currentScreen = 'consent_saving';
    main.innerHTML = '<section class="screen"><h1>Saving your consent…</h1><p role="status">Please keep this page open until saving is confirmed.</p></section>';
    let failedResult;
    let stage = 'document_hash';
    try {
      if (!consentRecord.information_sheet_sha256) {
        const [sheetHash, formHash] = await Promise.all([documentHash(sheetText), documentHash(consentText)]);
        consentRecord.information_sheet_sha256 = sheetHash;
        consentRecord.consent_form_sha256 = formHash;
        consentRecord.information_sheet_version = `sha256:${sheetHash}`;
        consentRecord.consent_form_version = `sha256:${formHash}`;
      }

      if (runtime.datapipeEnabled) {
        const { consentExperimentId, mappingExperimentId, baseUrl, retry } = runtime;
        if (!DP.isDeliveryConfirmed(consentResult)) {
          stage = 'consent_upload';
          consentResult = await DP.uploadWithRetry({
            experimentId: consentExperimentId, baseUrl, retry,
            filename: filenames.consentJson, data: JSON.stringify(consentRecord)
          });
          failedResult = consentResult;
          if (!DP.isDeliveryConfirmed(consentResult)) throw new Error('Consent storage unconfirmed');
        }
        stage = 'mapping_upload';
        failedResult = undefined;
        mappingRecord ??= mappingForRun();
        mappingResult = await DP.uploadWithRetry({
          experimentId: mappingExperimentId, baseUrl, retry,
          filename: filenames.mappingJson, data: JSON.stringify(mappingRecord)
        });
        failedResult = mappingResult;
        if (!DP.isDeliveryConfirmed(mappingResult)) throw new Error('Mapping storage unconfirmed');
      } else {
        stage = 'local_storage';
        localStorage.setItem(`latency_pretest_consent_${runId}`, JSON.stringify(consentRecord));
      }
    } catch {
      if (runtime.isTestMode) {
        const httpStatus = failedResult?.status || null;
        console.warn('Consent flow could not confirm storage.', { stage, httpStatus });
      }
      const pending = failedResult?.status === 202;
      const duplicate = failedResult?.duplicate_filename;
      const message = pending ? 'Your submission is still being saved.' : 'We could not confirm that your submission was saved.';
      main.innerHTML = `<section class="screen"><h1>Consent saving could not be confirmed</h1>
        <p role="alert">${esc(message)}</p>
        <p>Contact the research team through Prolific Messages and include the reference ID below.</p>
        <p class="subtle">Reference ID ${esc(runId)}</p>
        ${renderFooter(pending || duplicate ? '' : '<button id="retry-consent" type="button">Retry saving consent</button>')}</section>`;
      const retry = main.querySelector('#retry-consent');
      if (retry) retry.onclick = () => { void saveConsent(sheetText, consentText); };
      main.querySelector('#stop-study-btn').onclick = openStopConfirmation;
      return;
    }

    consentConfirmed = true;
    count = 2;
    status = 'running';
    meta.completion_status = status;
    meta.started_at = consentRecord.consent_timestamp_utc;
    meta.consented_at = consentRecord.consent_timestamp_utc;
    meta.consent_record_id = consentRecord.consent_record_id;
    meta.information_sheet_version = consentRecord.information_sheet_version;
    meta.consent_form_version = consentRecord.consent_form_version;
    progress();
    log('consent_saved');
    showEligibility();
  }

  function isMobileDevice() {
    return navigator.userAgentData?.mobile || /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent) ||
      (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  }

  function showEligibility() {
    renderPreScreen('eligibility', `<section class="screen"><h1>Eligibility Check</h1>
      <p>Do you meet all the eligibility requirements listed in the Participant Information Sheet, including use of a desktop or laptop computer?</p>
      ${isMobileDevice() ? '<p class="notice">This study requires a desktop or laptop computer.</p>' : ''}
      ${renderFooter(`<button id="eligible" type="button" ${isMobileDevice() ? 'disabled' : ''}>Yes, I meet the requirements</button>
        <button id="ineligible" type="button" class="secondary">No, I do not meet the requirements</button>`)}
    </section>`, advance => {
      main.querySelector('#ineligible').onclick = () => halt('ineligible', 'ineligible');
      main.querySelector('#eligible').onclick = () => {
        if (isMobileDevice()) return;
        advance();
        meta.device = readDevice();
        showDemographics();
      };
      main.querySelector('#stop-study-btn').onclick = openStopConfirmation;
    });
  }

  function showStudyInstructions() {
    renderPreScreen('study_instructions', UI.instructions(renderFooter('<button id="audio-next" type="button">Continue to audio check</button>')), advance => {
      main.querySelector('#audio-next').onclick = () => {
        advance();
        showEnvironment();
      };
      main.querySelector('#stop-study-btn').onclick = openStopConfirmation;
    });
  }

  function showDemographics() {
    const demoNote = runtime.isTestMode
      ? 'These background questions are optional. Do not enter real personal information in this test.'
      : 'These background questions are optional.';

    renderPreScreen(
      'demographics',
      `<section class="screen">
        <h1>Background Questionnaire</h1>
        <p>${esc(demoNote)}</p>
        <form id="demographicForm">
          <p><label>Age (years)<br><input id="age" type="number" min="19" max="120"></label></p>
          <p><label>Gender<br><select id="gender"><option value="">Prefer not to answer</option><option>Woman</option><option>Man</option><option>Non-binary</option><option>Other</option></select></label></p>
          <p><label>Have you interacted with a robot before?<br><select id="experience"><option value="">Prefer not to answer</option><option>Yes</option><option>No</option><option>Not sure</option></select></label></p>
          ${renderFooter('<button id="demo-next" type="submit">Continue</button>', 'stop-pre-demo', 'Stop study')}
        </form>
      </section>`,
      advance => {
        main.querySelector('#stop-pre-demo').onclick = openStopConfirmation;
        main.querySelector('#demographicForm').onsubmit = e => {
          e.preventDefault();
          const rt = advance();
          meta.demographics = {
            age: main.querySelector('#age').value || null,
            gender: main.querySelector('#gender').value || null,
            robot_experience: main.querySelector('#experience').value || null
          };
          events.push({ event: 'demographics_submitted', elapsed_ms: ts(), screen_type: 'demographics', rt_ms: rt });
          showStudyInstructions();
        };
      }
    );
  }

  function showEnvironment() {
    renderPreScreen(
      'environment',
      `<section class="screen">
        <h1>Audio &amp; Device Check</h1>
        <p>Use a desktop or laptop computer rather than a phone or tablet. Please set your volume to a comfortable level. Click <strong>Play test sound</strong> and confirm that you can hear it before beginning.</p>
        <p><button id="tone" type="button" class="secondary">Play test sound</button></p>
        <p id="soundok" class="subtle" aria-live="polite"></p>
        <label class="choice"><input id="heard" type="checkbox" disabled>I could hear the test sound.</label>
        <p id="sounderr" class="error" role="alert"></p>
        ${renderFooter('<button id="audio-continue" type="button" disabled>Continue to Block 1</button>', 'stop-pre-env')}
      </section>`,
      advance => {
        const mobile = isMobileDevice();
        const toneBtn = main.querySelector('#tone');
        const heard = main.querySelector('#heard');
        const begin = main.querySelector('#audio-continue');
        const soundErr = main.querySelector('#sounderr');
        const soundOk = main.querySelector('#soundok');

        if (mobile) {
          soundErr.textContent = 'This study requires a desktop or laptop.';
          toneBtn.disabled = true;
        }

        toneBtn.onclick = async () => {
          soundErr.textContent = '';
          try {
            const AudioCtx = window.AudioContext || window.webkitAudioContext;
            if (!AudioCtx) throw new Error('Web Audio API unavailable');
            if (preAudioCtx) {
              try { preAudioCtx.close(); } catch {}
            }
            const a = new AudioCtx();
            preAudioCtx = a;
            await a.resume();
            if (terminal || a !== preAudioCtx) return;
            if (stopModalOpen) await a.suspend();
            const o = a.createOscillator();
            const g = a.createGain();
            o.frequency.value = 550;
            g.gain.value = 0.08;
            o.connect(g);
            g.connect(a.destination);
            o.start();
            o.stop(a.currentTime + 0.55);
            o.onended = () => {
              try { a.close(); } catch {}
              if (preAudioCtx === a) preAudioCtx = null;
            };
            heard.disabled = false;
            soundOk.textContent = 'Test sound played. If you heard it clearly, check the box below.';
          } catch {
            soundOk.textContent = '';
            soundErr.textContent = 'Sound playback failed. Check audio settings.';
          }
        };

        heard.onchange = () => { begin.disabled = !heard.checked; };

        begin.onclick = () => {
          if (beginClicked || jsPsychStarted || terminal || !heard.checked) return;
          if (document.hidden || !document.hasFocus()) {
            soundErr.textContent = 'Focus this window before starting.';
            return;
          }
          beginClicked = true;
          begin.disabled = true;
          toneBtn.disabled = true;
          heard.disabled = true;

          const rt = advance();
          status = 'running';
          meta.completion_status = 'running';
          meta.sound_check = true;
          meta.task_started_at = new Date().toISOString();
          active = true;
          try { history.pushState({ pretestLock: true }, '', location.href); } catch {}
          log('study_started', { mock: runtime.mock, storage_mode: runtime.mode, rt_ms: rt });
          if (runtime.isTestMode && !store()) {
            halt('technical_error', 'local_storage_failure');
            return;
          }
          startJsPsychStudy();
        };

        main.querySelector('#stop-pre-env').onclick = openStopConfirmation;
      }
    );
  }

  // --- Startup Asset Check (Section 2 & 24.7: Block live/non-mock start if any required video is missing) ---
  async function checkVideoAssetsAndBoot() {
    document.getElementById('startup')?.remove();

    if (cfg.practice.enabled && !(await preparePractice())) return;

    if (runtime.mockAll) {
      meta.mocked_video_ids = stimuli.map(s => s.video_id);
      total = PRE_TASK_STEPS + plan.length * 2 + stimuli.length * 2 + evalTotals.rankingCount;
      showWelcome();
      return;
    }

    main.innerHTML = '<section class="screen"><h1>Checking study media…</h1><p>Verifying required video files…</p></section>';

    await Promise.all(stimuli.map(async item => {
      try {
        const res = await fetch(item.video_file, { method: 'HEAD', cache: 'no-store' });
        const ct = (res.headers.get('content-type') || '').toLowerCase();
        if (res.ok && !ct.includes('text/html')) {
          presentVideoIds.add(item.video_id);
        } else {
          missingVideoIds.add(item.video_id);
        }
      } catch {
        missingVideoIds.add(item.video_id);
      }
    }));

    meta.mocked_video_ids = runtime.mockMissing ? Array.from(missingVideoIds) : [];

    if (missingVideoIds.size > 0 && !runtime.mockMissing) {
      const missingList = stimuli
        .filter(s => missingVideoIds.has(s.video_id))
        .map(s => `<li><code>${esc(s.video_file)}</code> (<code>${esc(s.condition_id)}</code>)</li>`)
        .join('');

      if (!runtime.showResearcherTools) {
        main.innerHTML = '<section class="screen"><h1>Study temporarily unavailable</h1><p>Required study media files are currently unavailable. Please contact the researcher.</p></section>';
        return;
      }

      const devMockHref = new URL(restartHref(), location.origin);
      devMockHref.searchParams.set('mock_missing', '1');
      const fullMockHref = new URL(location.pathname, location.origin);
      if (runtime.hostedResearcherTest) fullMockHref.searchParams.set('mode', 'researcher_test');
      fullMockHref.searchParams.set('mock', '1');
      main.innerHTML = `<section class="screen">
        <h1>Required video file(s) missing</h1>
        <div class="status-box status-err">
          <strong>Cannot start real-video study (${presentVideoIds.size}/${stimuli.length} present, ${missingVideoIds.size} missing).</strong>
          <p>In real-participant and non-mock modes, all ${stimuli.length} stimulus videos must be present in <code>Videos/</code> before starting.</p>
          <ul class="status-list">${missingList}</ul>
        </div>
        <p>Once you place the missing file(s) in <code>Videos/</code> with the exact filename(s) above, reload this page — no code edits are required.</p>
        <p class="subtle">Development testing options (flagged as mock data and kept separate from real research data):</p>
        <p><a href="${esc(devMockHref)}">Test with 14 real videos + mock missing video (<code>?mock_missing=1</code>)</a> &middot; <a href="${esc(fullMockHref)}">Full UI mock mode (<code>?mock=1</code>)</a></p>
      </section>`;
      return;
    }

    total = PRE_TASK_STEPS + plan.length * 2 + stimuli.length * 2 + evalTotals.rankingCount;
    showWelcome();
  }

  void checkVideoAssetsAndBoot();
})();
