'use strict';
window.PRETEST_CONFIG = Object.freeze({
  version: 'pretest-datapipe-0.6.1-v2',
  questionnaireVersion: 'v2',
  // Execution mode:
  // - 'local_test': Local browser test only (no DataPipe network requests; localStorage + export buttons enabled).
  // - 'datapipe_test': Localhost DataPipe integration test (streams via extension-pipe + uploads CSV/JSON to DataPipe; keeps local backup & test verification UI).
  // - 'online_experiment': Future live Prolific/GitHub Pages mode (requires liveCollectionEnabled: true; hides all researcher tools & previous-run data).
  mode: 'datapipe_test',
  allowModeUrlOverride: true, // On localhost only, ?mode=local_test or ?mode=datapipe_test can override mode for testing.
  researcherPreviewUrl: 'https://gisung8342.github.io/robot-movement-study/', // Use ?mode=researcher_test at this exact page.
  liveCollectionEnabled: false, // Deployment intentionally locked during localhost testing.
  finalStimuliVerified: false, // T1_A5_UserOrientedNod.mp4 is currently a placeholder.

  documents: Object.freeze({
    estimatedDurationMinutes: 34
  }),

  prolific: Object.freeze({
    // Normal completion — Manually review in the Prolific Dashboard.
    completionCode: 'C1ANFETM',
    completionUrl: 'https://app.prolific.com/submissions/complete?cc=C1ANFETM',
    // Eligibility screen-out — Approve and pay in the Prolific Dashboard.
    screenedOutCode: 'C15775FT',
    screenedOutUrl: 'https://app.prolific.com/submissions/complete?cc=C15775FT',
    returnUrl: '' // Optional early-exit URL. Defaults to Prolific Submissions.
  }),

  blockOrder: 't1_first_random_t2', // alternative: 'fixed' keeps T1 first and fixes T2 order
  practice: Object.freeze({
    enabled: true,
    videoFile: 'Videos/Practice_T2.mp4',
    signalOnsetSec: null,
    cueStartSec: null,
    cueEndSec: null
  }),
  rankingMovementNames: Object.freeze({
    T1_A1_HeadOrientation: 'Head Orientation',
    T1_A2_Gaze: 'Gaze',
    T1_A3_Nod: 'Nod',
    T1_A4_HeadBodyOrientation: 'Head and Body Orientation',
    T1_A5_UserOrientedNod: 'User-oriented Nod',
    T2_Departure_B1_HeadGaze: 'Head Gaze',
    T2_Departure_B2_BodyOrientation: 'Body Orientation',
    T2_Departure_B3_GazeThenBody: 'Gaze then Body Orientation',
    T2_Departure_B4_PreparatoryTranslation: 'Preparatory Translation',
    T2_Departure_B5_PreparatoryRotation: 'Preparatory Rotation',
    T2_Approach_B1_HeadGaze: 'Head Gaze',
    T2_Approach_B2_BodyOrientation: 'Body Orientation',
    T2_Approach_B3_GazeThenBody: 'Gaze then Body Orientation',
    T2_Approach_B4_PreparatoryTranslation: 'Preparatory Translation',
    T2_Approach_B5_PreparatoryRotation: 'Preparatory Rotation'
  }),
  evaluationCue: Object.freeze({
    enabled: true,
    text: 'Movement to evaluate',
    defaultT1OnsetSec: 3.5,
    defaultT2OnsetSec: 10,
    byBlock: Object.freeze({
      T1: { enabled: false, leadTimeSec: 0.2, cueEndSec: 4.5 },
      T2_Departure: { leadTimeSec: 0.3, cueEndSec: 12.5 },
      T2_Approach: { leadTimeSec: -2.5, startOffsetSec: -1, cueEndSec: null } // Offset only shifts the label start.
    }),
    // Key by video_id. A numeric evaluationEndSec sets the signal and cue end;
    // null keeps the cue up until the video ends. Omit it to keep the block cue end.
    byVideo: Object.freeze({})
  }),
  randomizeWithinBlock: true,
  preloadTimeoutMs: 120000,
  playbackTimeoutMs: 45000, // max time without playback progress

  // Attention monitoring policy (Section 24: 1 warning across entire session, terminate on 2nd independent distraction)
  attention: Object.freeze({
    detect_visibility_change: true,
    detect_focus_loss: true,
    max_attention_warnings: 1,
    terminate_on_repeated_distraction: true,
    restart_video_after_warning: true
  }),

  datapipe: Object.freeze({
    experimentId: 'QhXtniCZHjnJ', // Latency_PAI_Pretest_Test (Google Drive)
    consentTestExperimentId: 'BcRr9NC05b0b', // Latency_PAI_Pretest_consent-test
    mappingTestExperimentId: '0YzWkSOGpBOU', // Latency_PAI_Pretest_Mapping_Test, synthetic IDs only
    researchExperimentId: '8YReBJO24Pp9', // Latency_PAI_Pretest_Research
    consentExperimentId: '28n77Zncz6T0', // Latency_PAI_Pretest_Consent
    mappingExperimentId: 'wamXBw7jQyyN', // Latency_PAI_Pretest_Mapping
    separatedStorageVerified: false, // Researcher checklist marker for Drive access and Validation.
    baseUrl: 'https://pipe.jspsych.org',
    stream: true, // Uses @jspsych/extension-pipe@0.2.0 incremental trial staging (.partial.json recovery on abrupt exit)
    uploadRawJson: true, // Primary file owned by extension-pipe (cancels .partial.json on confirmed save)
    uploadAnalysisCsv: true, // Secondary Long Format CSV (1 row per encountered video; 15 rows when completed)
    allowMockUpload: false, // Prevents accidental mock-mode uploads to Google Drive unless explicitly enabled (?allow_mock_upload=1)
    filenamePrefix: Object.freeze({
      local_test: 'LOCAL_TEST_V2',
      datapipe_test: 'TEST_V2',
      datapipe_test_mock: 'TEST_V2_MOCK',
      online_experiment: 'LIVE_V2'
    }),
    retry: Object.freeze({
      maxAttempts: 3,
      baseDelayMs: 1500,
      backoffFactor: 2,
      requestTimeoutMs: 25000
    }),
    // IRB withdrawal / mid-study stop data policy:
    // - 'retain_partial': Preserves IRB-permitted partial responses & participant_requested_stop metadata on mid-study stop (pre-consent decline still records zero data).
    // - 'delete_data': Purges research responses on mid-study stop (removes local data, skips analysis CSV, submits purged tombstone with sessionId so DataPipe discards staged trials).
    withdrawalPolicy: 'retain_partial'
  })
});
