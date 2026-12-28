'use strict';
// Modular DataPipe integration, upload verification, retry, and mode controller.
// Decoupled from stimulus lists and questionnaire items so future content edits do not require re-implementing DataPipe.
(function (root) {
  const VALID_MODES = new Set(['local_test', 'datapipe_test', 'online_experiment']);
  const DEFAULT_BASE_URL = 'https://pipe.jspsych.org';

  function isLocalHost(hostname) {
    return ['localhost', '127.0.0.1', '[::1]'].includes(hostname);
  }

  function sanitizeToken(value, fallback = 'UNKNOWN', maxLen = 32) {
    const cleaned = String(value ?? '')
      .trim()
      .replace(/[^A-Za-z0-9_-]/g, '_')
      .replace(/_+/g, '_')
      .replace(/^_|_$/g, '')
      .slice(0, maxLen);
    return cleaned || fallback;
  }

  function normalizeBaseUrl(url) {
    return String(url || DEFAULT_BASE_URL).replace(/\/+$/, '') || DEFAULT_BASE_URL;
  }

  function resolveRuntimeMode(cfg, loc, params) {
    const hostname = loc?.hostname ?? '';
    const local = isLocalHost(hostname);
    const configuredMode = VALID_MODES.has(cfg?.mode) ? cfg.mode : 'local_test';
    const urlMode = params?.get?.('mode');
    const hostedResearcherTest = !local && urlMode === 'researcher_test' && loc?.protocol === 'https:' &&
      `${loc.origin}${loc.pathname}` === cfg?.researcherPreviewUrl;
    const mayTest = local || hostedResearcherTest;
    const mock = mayTest && params?.get?.('mock') === '1';
    const mockMissing = mayTest && params?.get?.('mock_missing') === '1';
    const isAnyMock = mock || mockMissing;

    let mode = configuredMode;
    if (hostedResearcherTest || (local && mode === 'online_experiment')) mode = 'datapipe_test';
    if (local && cfg?.allowModeUrlOverride && (urlMode === 'local_test' || urlMode === 'datapipe_test')) {
      mode = urlMode;
    }

    const liveEnabled = Boolean(cfg?.liveCollectionEnabled);
    let allowed = true;
    let blockReason = '';

    if (mode === 'online_experiment' && !liveEnabled) {
      allowed = false;
      blockReason = 'Online experiment mode is locked (liveCollectionEnabled is false).';
    } else if (!mayTest && (!liveEnabled || mode !== 'online_experiment')) {
      allowed = false;
      blockReason = 'Live collection is not enabled. Use the designated researcher preview or localhost for testing.';
    }

    const dp = cfg?.datapipe || {};
    const live = mode === 'online_experiment';
    const normalizeIds = ids => ids.map(id => String(id || '').trim());
    const testIds = normalizeIds([dp.experimentId, dp.consentTestExperimentId, dp.mappingTestExperimentId]);
    const liveIds = normalizeIds([dp.researchExperimentId, dp.consentExperimentId, dp.mappingExperimentId]);
    const selectedIds = live ? liveIds : testIds;
    const otherIds = live ? testIds : liveIds;
    const [experimentId, consentExperimentId, mappingExperimentId] = selectedIds;
    const storageConfigurationValid = new Set(selectedIds).size === selectedIds.length &&
      selectedIds.every(id => id && !otherIds.includes(id));
    const allowMockUpload = Boolean(dp.allowMockUpload || (mayTest && params?.get?.('allow_mock_upload') === '1'));

    let datapipeEnabled = mode === 'datapipe_test' || mode === 'online_experiment';
    let mockDowngraded = false;

    if (datapipeEnabled && isAnyMock && !allowMockUpload) {
      datapipeEnabled = false;
      mockDowngraded = true;
    }

    const effectiveMode = mockDowngraded ? 'local_test' : mode;
    const isTestMode = effectiveMode !== 'online_experiment';

    const retryCfg = dp.retry || {};
    return {
      allowed,
      blockReason,
      local,
      hostedResearcherTest,
      storageConfigurationValid,
      configuredMode,
      mode: effectiveMode,
      isTestMode,
      showResearcherTools: isTestMode,
      mock: isAnyMock,
      mockAll: mock,
      mockMissing,
      mockDowngraded,
      datapipeEnabled,
      experimentId,
      consentExperimentId,
      mappingExperimentId,
      baseUrl: normalizeBaseUrl(dp.baseUrl),
      stream: dp.stream !== false,
      uploadRawJson: dp.uploadRawJson !== false,
      uploadAnalysisCsv: dp.uploadAnalysisCsv !== false,
      filenamePrefix: dp.filenamePrefix || {},
      withdrawalPolicy: dp.withdrawalPolicy === 'retain_partial' ? 'retain_partial' : 'delete_data',
      retry: {
        maxAttempts: Math.max(1, Number(retryCfg.maxAttempts) || 3),
        baseDelayMs: Math.max(200, Number(retryCfg.baseDelayMs) || 1500),
        backoffFactor: Math.max(1, Number(retryCfg.backoffFactor) || 2),
        requestTimeoutMs: Math.max(3000, Number(retryCfg.requestTimeoutMs) || 25000)
      }
    };
  }

  function buildFilenames({ mode, mock, runId, researchId = runId, filenamePrefix = {} }) {
    const safeId = sanitizeToken(researchId, 'RUN', 40);
    let prefix;
    if (mode === 'online_experiment') {
      prefix = sanitizeToken(filenamePrefix.online_experiment || 'LIVE', 'LIVE', 16);
    } else if (mode === 'datapipe_test') {
      prefix = mock
        ? sanitizeToken(filenamePrefix.datapipe_test_mock || 'TEST_MOCK', 'TEST_MOCK', 16)
        : sanitizeToken(filenamePrefix.datapipe_test || 'TEST', 'TEST', 16);
    } else {
      prefix = sanitizeToken(filenamePrefix.local_test || 'LOCAL_TEST', 'LOCAL_TEST', 16);
    }

    const stem = `${prefix}_${safeId}`;
    return {
      stem,
      consentJson: `${stem}_consent.json`,
      mappingJson: `${stem}_mapping.json`,
      rawJson: `${stem}_raw.json`,
      partialJsonExpected: `${stem}_raw.partial.json`,
      analysisCsv: `${stem}_analysis.csv`
    };
  }

  function extractErrorMessage(body, status) {
    if (!body) {
      return status === 0 ? 'Network error or request blocked/timed out.' : `HTTP ${status}`;
    }
    if (typeof body === 'string') return body;
    if (body instanceof Error) return body.message || String(body);
    if (typeof body === 'object') {
      return String(body.error || body.message || JSON.stringify(body));
    }
    return String(body);
  }

  function isDuplicateFileError(message, status) {
    if (status === 409) return true;
    return /already exists|duplicate|file[ _]exists/i.test(String(message || ''));
  }

  function isRetryableFailure(status, errorMessage) {
    if (isDuplicateFileError(errorMessage, status)) return false;
    if (status === 0 || status === 408 || status === 429) return true;
    if (status >= 500 && status <= 599) return true;
    return false;
  }

  function classifySaveResult(result) {
    if (!result) {
      return {
        ok: false,
        status: 0,
        delivery_state: 'not_attempted',
        retryable: true,
        error_message: 'Upload was not attempted.',
        body: null
      };
    }

    const status = Number(result.status) || 0;
    const body = result.body ?? null;
    const hasBodyError = Boolean(body && typeof body === 'object' && body.error);
    const httpOk = status >= 200 && status < 300;
    const ok = Boolean(result.ok) && httpOk && !hasBodyError;

    if (ok) {
      const delivery_state =
        status === 201 ? 'datapipe_created_201' :
        status === 200 ? 'datapipe_accepted_200' :
        status === 202 ? 'datapipe_queued_202' :
        'datapipe_accepted_other';
      return {
        ok: true,
        status,
        delivery_state,
        retryable: false,
        error_message: '',
        body
      };
    }

    const error_message = extractErrorMessage(body, status);
    return {
      ok: false,
      status,
      delivery_state: 'upload_failed',
      retryable: isRetryableFailure(status, error_message),
      duplicate_filename: isDuplicateFileError(error_message, status),
      error_message,
      body
    };
  }

  function isDeliveryConfirmed(result) {
    return Boolean(result?.ok && (result.status === 201 ||
      (result.status === 200 && result.body?.message === 'Success')));
  }

  async function gzipString(text) {
    if (typeof CompressionStream === 'undefined' || typeof Blob === 'undefined' || typeof Response === 'undefined') {
      return null;
    }
    try {
      const bytes = new TextEncoder().encode(text);
      const stream = new Blob([bytes]).stream().pipeThrough(new CompressionStream('gzip'));
      return await new Response(stream).blob();
    } catch {
      return null;
    }
  }

  async function postDataPipeFile({
    experimentId,
    baseUrl,
    filename,
    data,
    sessionId,
    timeoutMs = 25000,
    fetchImpl = typeof fetch === 'function' ? fetch.bind(globalThis) : null,
    compress = true
  }) {
    if (!fetchImpl) {
      return classifySaveResult({ ok: false, status: 0, body: new Error('fetch API unavailable') });
    }
    if (!experimentId || !filename || !data) {
      return classifySaveResult({ ok: false, status: 0, body: new Error('Missing experimentId, filename, or data.') });
    }

    const url = `${normalizeBaseUrl(baseUrl)}/api/data/`;
    const payload = {
      experimentID: experimentId,
      filename,
      data,
      ...(sessionId ? { sessionId } : {})
    };
    const jsonString = JSON.stringify(payload);

    let bodyToSend = jsonString;
    const headers = {
      'Content-Type': 'application/json',
      Accept: '*/*'
    };

    if (compress) {
      const compressed = await gzipString(jsonString);
      if (compressed) {
        bodyToSend = compressed;
        headers['Content-Encoding'] = 'gzip';
      }
    }

    const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timer = controller ? setTimeout(() => controller.abort(), timeoutMs) : null;

    try {
      const res = await fetchImpl(url, {
        method: 'POST',
        headers,
        body: bodyToSend,
        ...(controller ? { signal: controller.signal } : {})
      });
      let parsed = null;
      try {
        parsed = await res.json();
      } catch {
        parsed = null;
      }
      const ok = res.status >= 200 && res.status < 300 && parsed !== null && !(typeof parsed === 'object' && parsed.error);
      return classifySaveResult({ ok, status: res.status, body: parsed });
    } catch (err) {
      const message = err?.name === 'AbortError' ? `Request timed out after ${timeoutMs}ms` : err;
      return classifySaveResult({ ok: false, status: 0, body: message });
    } finally {
      if (timer) clearTimeout(timer);
    }
  }

  function delay(ms) {
    return new Promise(resolve => setTimeout(resolve, ms));
  }

  async function uploadWithRetry({
    experimentId,
    baseUrl,
    filename,
    data,
    sessionId,
    retry = {},
    initialResult = null,
    via = 'direct_api',
    fetchImpl,
    sleepImpl = delay,
    onStatusUpdate
  }) {
    const maxAttempts = Math.max(1, Number(retry.maxAttempts) || 3);
    const baseDelayMs = Math.max(100, Number(retry.baseDelayMs) || 1500);
    const backoffFactor = Math.max(1, Number(retry.backoffFactor) || 2);
    const timeoutMs = Math.max(1000, Number(retry.requestTimeoutMs) || 25000);

    const attempts = [];
    let attemptNum = 0;

    if (initialResult) {
      attemptNum = 1;
      const classified = classifySaveResult(initialResult);
      attempts.push({
        attempt: 1,
        via: 'extension-pipe',
        status: classified.status,
        ok: classified.ok,
        delivery_state: classified.delivery_state,
        error_message: classified.error_message,
        at: new Date().toISOString()
      });
      if (classified.ok || !classified.retryable || maxAttempts <= 1) {
        return {
          filename,
          via: 'extension-pipe',
          ...classified,
          attempts_count: attemptNum,
          attempts
        };
      }
    }

    let last = null;
    while (attemptNum < maxAttempts) {
      if (attemptNum > 0) {
        const waitMs = Math.round(baseDelayMs * Math.pow(backoffFactor, attemptNum - 1));
        onStatusUpdate?.(`Upload attempt ${attemptNum} failed for ${filename}. Retrying in ${(waitMs / 1000).toFixed(1)}s…`);
        await sleepImpl(waitMs);
      }
      attemptNum++;
      onStatusUpdate?.(`Uploading ${filename} (attempt ${attemptNum} of ${maxAttempts})…`);
      last = await postDataPipeFile({
        experimentId,
        baseUrl,
        filename,
        data,
        sessionId,
        timeoutMs,
        fetchImpl
      });
      attempts.push({
        attempt: attemptNum,
        via,
        status: last.status,
        ok: last.ok,
        delivery_state: last.delivery_state,
        error_message: last.error_message,
        at: new Date().toISOString()
      });
      if (last.ok || !last.retryable) break;
    }

    return {
      filename,
      via: attempts[attempts.length - 1]?.via || via,
      ...last,
      attempts_count: attemptNum,
      attempts
    };
  }

  function computeOverallStatus({ runtime, status, rawResult, csvResult }) {
    if (!runtime.datapipeEnabled) return 'local_only';

    const isWithdrawnPurge = status === 'voluntary_withdrawal' && runtime.withdrawalPolicy === 'delete_data';
    if (isWithdrawnPurge) {
      if (isDeliveryConfirmed(rawResult)) return 'withdrawn_purged';
      if (rawResult?.status === 202) return 'queued_202';
      return 'withdrawn_purge_failed';
    }

    const required = [];
    if (runtime.uploadRawJson) required.push(rawResult);
    if (runtime.uploadAnalysisCsv && csvResult?.delivery_state !== 'skipped') {
      required.push(csvResult);
    }

    if (!required.length) return 'local_only';
    const allOk = required.every(isDeliveryConfirmed);
    const allAccepted = required.every(r => r?.ok);
    const anyOk = required.some(r => r?.ok);

    if (allOk) {
      return 'confirmed_2xx';
    }
    if (allAccepted && required.some(r => r.status === 202)) return 'queued_202';
    return anyOk ? 'partial_failure' : 'failed';
  }

  function createExtensionEntry({
    extensionType,
    runtime,
    filenames,
    getRawJsonString,
    onExtensionSave,
    waitMessage,
    doneMessage
  }) {
    if (!extensionType) return null;
    const enabled = Boolean(runtime.datapipeEnabled && runtime.uploadRawJson);
    return {
      type: extensionType,
      params: {
        experiment_id: runtime.experimentId || 'DISABLED',
        filename: () => filenames.rawJson,
        format: 'json',
        data_string: () => getRawJsonString(),
        stream: runtime.stream,
        enabled,
        base_url: runtime.baseUrl,
        wait_message: waitMessage,
        done_message: doneMessage,
        on_save: result => onExtensionSave?.(result)
      }
    };
  }

  async function finalizeUploads({
    runtime,
    filenames,
    status,
    videoRowCount,
    extensionSaveResult,
    sessionId,
    getRawJsonString,
    getAnalysisCsvString,
    fetchImpl,
    sleepImpl,
    onStatusUpdate
  }) {
    const startedAt = new Date().toISOString();
    if (!runtime.datapipeEnabled) {
      return {
        datapipe_enabled: false,
        mode: runtime.mode,
        experiment_id: runtime.experimentId || null,
        session_id: null,
        overall_status: 'local_only',
        started_at: startedAt,
        finished_at: new Date().toISOString(),
        files: {
          raw_json: {
            filename: filenames.rawJson,
            ok: false,
            status: 0,
            delivery_state: 'local_only',
            attempts_count: 0,
            attempts: []
          },
          analysis_csv: {
            filename: filenames.analysisCsv,
            ok: false,
            status: 0,
            delivery_state: 'local_only',
            attempts_count: 0,
            attempts: []
          }
        },
        partial_recovery_expected_filename: null
      };
    }

    const isWithdrawnPurge = status === 'voluntary_withdrawal' && runtime.withdrawalPolicy === 'delete_data';

    let rawResult;
    if (runtime.uploadRawJson) {
      rawResult = await uploadWithRetry({
        experimentId: runtime.experimentId,
        baseUrl: runtime.baseUrl,
        filename: filenames.rawJson,
        data: getRawJsonString(),
        sessionId: sessionId || undefined,
        retry: runtime.retry,
        initialResult: extensionSaveResult,
        via: 'direct_api_retry',
        fetchImpl,
        sleepImpl,
        onStatusUpdate
      });
    } else {
      rawResult = {
        filename: filenames.rawJson,
        ok: false,
        status: 0,
        delivery_state: 'skipped',
        skip_reason: 'disabled_by_config',
        attempts_count: 0,
        attempts: []
      };
    }

    let csvResult;
    if (!runtime.uploadAnalysisCsv) {
      csvResult = {
        filename: filenames.analysisCsv,
        ok: false,
        status: 0,
        delivery_state: 'skipped',
        skip_reason: 'disabled_by_config',
        attempts_count: 0,
        attempts: []
      };
    } else if (isWithdrawnPurge) {
      csvResult = {
        filename: filenames.analysisCsv,
        ok: false,
        status: 0,
        delivery_state: 'skipped',
        skip_reason: 'withdrawn_delete_data',
        attempts_count: 0,
        attempts: []
      };
    } else if (videoRowCount <= 0) {
      csvResult = {
        filename: filenames.analysisCsv,
        ok: false,
        status: 0,
        delivery_state: 'skipped',
        skip_reason: 'no_video_rows_recorded',
        attempts_count: 0,
        attempts: []
      };
    } else {
      csvResult = await uploadWithRetry({
        experimentId: runtime.experimentId,
        baseUrl: runtime.baseUrl,
        filename: filenames.analysisCsv,
        data: getAnalysisCsvString(),
        retry: runtime.retry,
        via: 'direct_api',
        fetchImpl,
        sleepImpl,
        onStatusUpdate
      });
    }

    const overall_status = computeOverallStatus({
      runtime,
      status,
      rawResult,
      csvResult
    });

    return {
      datapipe_enabled: true,
      mode: runtime.mode,
      experiment_id: runtime.experimentId,
      session_id: sessionId || null,
      overall_status,
      started_at: startedAt,
      finished_at: new Date().toISOString(),
      files: {
        raw_json: rawResult,
        analysis_csv: csvResult
      },
      partial_recovery_expected_filename: runtime.stream ? filenames.partialJsonExpected : null
    };
  }

  async function retryFailedUploads({
    runtime,
    report,
    status,
    getRawJsonString,
    getAnalysisCsvString,
    fetchImpl,
    sleepImpl,
    onStatusUpdate
  }) {
    if (!runtime.datapipeEnabled || !report) return report;

    const updated = {
      ...report,
      files: {
        raw_json: { ...report.files.raw_json },
        analysis_csv: { ...report.files.analysis_csv }
      }
    };

    const rawNeedRetry =
      runtime.uploadRawJson &&
      updated.files.raw_json &&
      !updated.files.raw_json.ok &&
      !updated.files.raw_json.duplicate_filename &&
      updated.files.raw_json.delivery_state !== 'skipped';

    if (rawNeedRetry) {
      const prevAttempts = updated.files.raw_json.attempts || [];
      const res = await uploadWithRetry({
        experimentId: runtime.experimentId,
        baseUrl: runtime.baseUrl,
        filename: updated.files.raw_json.filename,
        data: getRawJsonString(),
        sessionId: updated.session_id || undefined,
        retry: runtime.retry,
        via: 'manual_retry',
        fetchImpl,
        sleepImpl,
        onStatusUpdate
      });
      updated.files.raw_json = {
        ...res,
        attempts: [...prevAttempts, ...(res.attempts || [])],
        attempts_count: prevAttempts.length + (res.attempts_count || 0)
      };
    }

    const csvNeedRetry =
      runtime.uploadAnalysisCsv &&
      updated.files.analysis_csv &&
      !updated.files.analysis_csv.ok &&
      !updated.files.analysis_csv.duplicate_filename &&
      updated.files.analysis_csv.delivery_state !== 'skipped';

    if (csvNeedRetry) {
      const prevAttempts = updated.files.analysis_csv.attempts || [];
      const res = await uploadWithRetry({
        experimentId: runtime.experimentId,
        baseUrl: runtime.baseUrl,
        filename: updated.files.analysis_csv.filename,
        data: getAnalysisCsvString(),
        retry: runtime.retry,
        via: 'manual_retry',
        fetchImpl,
        sleepImpl,
        onStatusUpdate
      });
      updated.files.analysis_csv = {
        ...res,
        attempts: [...prevAttempts, ...(res.attempts || [])],
        attempts_count: prevAttempts.length + (res.attempts_count || 0)
      };
    }

    updated.overall_status = computeOverallStatus({
      runtime,
      status,
      rawResult: updated.files.raw_json,
      csvResult: updated.files.analysis_csv
    });
    updated.finished_at = new Date().toISOString();
    return updated;
  }

  function describeDeliveryState(deliveryState) {
    switch (deliveryState) {
      case 'datapipe_created_201':
        return 'DataPipe server accepted and reported file creation (HTTP 201; verify actual file in Google Drive folder)';
      case 'datapipe_accepted_200':
        return 'DataPipe server accepted (HTTP 200; verify actual file in Google Drive folder)';
      case 'datapipe_queued_202':
        return 'DataPipe server queued for Google Drive retry (HTTP 202; pending Drive delivery)';
      case 'datapipe_accepted_other':
        return 'DataPipe server accepted (HTTP 2xx; verify actual file in Google Drive folder)';
      case 'upload_failed':
        return 'Upload FAILED (not confirmed by DataPipe)';
      case 'skipped':
        return 'Skipped (not applicable for this run state)';
      case 'local_only':
        return 'Local test only (DataPipe disabled)';
      default:
        return String(deliveryState || 'unknown');
    }
  }

  root.PretestDataPipe = {
    isLocalHost,
    sanitizeToken,
    resolveRuntimeMode,
    buildFilenames,
    classifySaveResult,
    isDeliveryConfirmed,
    postDataPipeFile,
    uploadWithRetry,
    computeOverallStatus,
    createExtensionEntry,
    finalizeUploads,
    retryFailedUploads,
    describeDeliveryState
  };
  if (typeof module !== 'undefined') module.exports = root.PretestDataPipe;
})(typeof window !== 'undefined' ? window : globalThis);
