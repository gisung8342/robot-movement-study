'use strict';
// Pure data, planning, schema, ranking, and CSV helpers — usable from Node for testing as well as from the browser.
(function (root) {
  const BASE_LEADING_COLS = [
    'run_id',
    'prolific_pid',
    'study_id',
    'session_id',
    'experiment_version',
    'questionnaire_version',
    'storage_mode',
    'test_mode',
    'mock',
    'mocked_video',
    'signal_stage',
    'gesture_id',
    'gesture_type',
    'spatial_context',
    'condition_id',
    'video_id',
    'video_file',
    'block_id',
    'block_position',
    'block_order',
    'trial_order',
    'within_block_order',
    'video_completed',
    'playback_count',
    'video_restart_count',
    'video_restart_reason',
    'video_duration_s',
    'video_start_ms',
    'video_end_ms',
    'video_error',
    'stall_count'
  ];

  const RANKING_COLS = [
    'gesture_preference_rank',
    'ranking_completed',
    'ranking_display_position',
    'ranking_display_label',
    'ranking_rt_ms',
    'ranking_active_rt_ms',
    'ranking_video_replay_count'
  ];

  const BASE_TRAILING_COLS = [
    'answered_count',
    'expected_question_count',
    'trial_completed',
    'trial_active_rt_ms',
    'trial_distraction_duration_ms',
    'trial_warning_duration_ms',
    'visibility_change_count',
    'focus_loss_count',
    'distraction_episode_count',
    'attention_warning_count',
    'first_distraction_time',
    'second_distraction_time',
    'total_distraction_duration_ms',
    'total_warning_duration_ms',
    'attention_violation_terminated',
    'technical_error',
    'completion_status',
    'termination_reason',
    'exclusion_review',
    'research_id',
    'break_count',
    'total_break_duration_ms',
    'evaluation_cue_enabled',
    'evaluation_cue_text',
    'evaluation_target',
    'evaluation_signal_onset_sec',
    'evaluation_signal_end_sec',
    'evaluation_cue_planned_start_sec',
    'evaluation_cue_planned_end_sec',
    'evaluation_cue_actual_start_video_sec',
    'evaluation_cue_actual_end_video_sec',
    'evaluation_cue_actual_start_elapsed_ms',
    'evaluation_cue_actual_end_elapsed_ms',
    'video_play_count', 'video_replay_count', 'video_replay_completed_count',
    'video_first_play_start_time', 'video_first_play_end_time', 'video_last_play_end_time',
    'video_total_watch_time_ms', 'video_to_question_transition_time', 'video_post_play_decision_time_ms',
    'questionnaire_start_time', 'questionnaire_submit_time', 'questionnaire_total_rt_ms',
    ...Array.from({ length: 7 }, (_, i) => [
      'item_first_response_rt_ms', 'item_last_response_rt_ms', 'item_response_change_count',
      'item_final_response', 'item_response_order'
    ].map(key => `q${i + 1}_${key}`)).flat()
  ];

  function getQuestionStages(questions) {
    if (!questions || typeof questions !== 'object') return [];
    return Object.keys(questions).filter(k => Array.isArray(questions[k]) && k !== 'scale' && k !== 'confidenceScale');
  }

  function hasOtherOption(q) {
    return q?.type === 'choice' && Array.isArray(q.options) && q.options.some(opt => Array.isArray(opt) && opt[0] === 'other');
  }

  function getOtherFieldName(q) {
    return q?.otherField || (q?.field ? q.field + '_other' : null);
  }

  // Dynamically derive question response columns, skip-metadata columns, and RT columns from questions config.
  function deriveQuestionSchema(questions) {
    const stages = getQuestionStages(questions);
    const seen = new Set();
    const discovered = [];
    const extraRtCols = [];
    const addField = f => {
      if (f && !seen.has(f)) {
        seen.add(f);
        discovered.push(f);
      }
    };

    const buckets = { text: [], choice: [], likert: [], otherType: [] };
    let maxQuestionsPerVideo = 0;

    for (const stage of stages) {
      const list = questions[stage];
      if (list.length > maxQuestionsPerVideo) maxQuestionsPerVideo = list.length;
      for (const q of list) {
        const entry = [q.field];
        if (hasOtherOption(q)) entry.push(getOtherFieldName(q));
        if (q.skipWhen?.skippedFlagField) entry.push(q.skipWhen.skippedFlagField);
        if (q.skipWhen?.skipReasonField) entry.push(q.skipWhen.skipReasonField);
        if (q.skipWhen?.rtField && !extraRtCols.includes(q.skipWhen.rtField)) {
          extraRtCols.push(q.skipWhen.rtField);
        }

        if (q.type === 'text') buckets.text.push(...entry);
        else if (q.type === 'choice') buckets.choice.push(...entry);
        else if (q.type === 'likert') buckets.likert.push(...entry);
        else buckets.otherType.push(...entry);
      }
    }

    for (const f of [...buckets.text, ...buckets.choice, ...buckets.likert, ...buckets.otherType]) {
      addField(f);
    }

    const rtCols = [];
    for (let i = 1; i <= maxQuestionsPerVideo; i++) {
      rtCols.push(`q${i}_rt_ms`);
    }
    for (const r of extraRtCols) {
      if (!rtCols.includes(r)) rtCols.push(r);
    }

    return {
      responseCols: discovered,
      rtCols,
      maxQuestionsPerVideo
    };
  }

  function buildCols(questions) {
    const schema = deriveQuestionSchema(questions || root.PRETEST_QUESTIONS);
    return [
      ...BASE_LEADING_COLS,
      ...schema.responseCols,
      ...schema.rtCols,
      ...RANKING_COLS,
      ...BASE_TRAILING_COLS
    ];
  }

  function countEvaluationTotals(stimuli, questions) {
    const qMap = questions || root.PRETEST_QUESTIONS || {};
    if (!Array.isArray(stimuli)) {
      return { videoCount: 0, maxVideoQuestions: 0, minVideoQuestions: 0, rankingCount: 0, maxTotalItems: 0, minTotalItems: 0 };
    }
    let maxVideoQuestions = 0;
    const blockSet = new Set();

    for (const item of stimuli) {
      if (item?.block_id) blockSet.add(item.block_id);
      const list = qMap[item.signal_stage];
      if (Array.isArray(list)) {
        maxVideoQuestions += list.length;
      }
    }

    const rankingsMap = qMap.rankings || {};
    let rankingCount = 0;
    for (const b of blockSet) {
      if (rankingsMap[b]) rankingCount++;
    }

    return {
      videoCount: stimuli.length,
      maxVideoQuestions,
      minVideoQuestions: maxVideoQuestions,
      rankingCount,
      maxTotalItems: maxVideoQuestions + rankingCount,
      minTotalItems: maxVideoQuestions + rankingCount
    };
  }

  function countTotalQuestions(stimuli, questions) {
    return countEvaluationTotals(stimuli, questions).maxVideoQuestions;
  }

  function shuffle(array, rng = Math.random) {
    const a = [...array];
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }

  function getBlockIds(stimuli) {
    const preferred = ['T1', 'T2_Departure', 'T2_Approach'];
    const present = [];
    for (const s of stimuli) {
      if (s?.block_id && !present.includes(s.block_id)) present.push(s.block_id);
    }
    const ordered = preferred.filter(id => present.includes(id));
    for (const id of present) {
      if (!ordered.includes(id)) ordered.push(id);
    }
    return ordered;
  }

  function makePlan(stimuli, mode, within = true, rng = Math.random) {
    let order = getBlockIds(stimuli);
    if (mode === 't1_first_random_t2') {
      const first = order.filter(id => id === 'T1');
      const rest = order.filter(id => id !== 'T1');
      order = [...first, ...shuffle(rest, rng)];
    } else if (mode === 'all_random') {
      order = shuffle(order, rng);
    } else if (mode !== 'fixed') {
      throw Error('Unknown block order: ' + mode);
    }

    let n = 0;
    return order.map((block_id, i) => {
      let items = stimuli.filter(s => s.block_id === block_id);
      if (within) items = shuffle(items, rng);
      return {
        block_id,
        block_position: i + 1,
        items: items.map((s, j) => ({
          ...s,
          block_position: i + 1,
          within_block_order: j + 1,
          trial_order: ++n
        }))
      };
    });
  }

  // Independent randomization of ranking candidates with neutral Movement A..E labels.
  function makeRankingCandidates(blockItems, rng = Math.random) {
    const shuffled = shuffle(blockItems, rng);
    return shuffled.map((item, idx) => ({
      ...item,
      display_position: idx + 1,
      display_label: `Movement ${String.fromCharCode(65 + idx)}`
    }));
  }

  function quote(v) {
    if (v === null || v === undefined || v === '') return '';
    let s = typeof v === 'object' ? JSON.stringify(v) : String(v);
    // Avoid spreadsheet formula injection in analysis export only; raw JSON retains the original text.
    if (typeof v === 'string' && /^\s*[=+\-@]/.test(s)) s = "'" + s;
    return '"' + s.replace(/"/g, '""') + '"';
  }

  function csv(rows, questions) {
    const columns = buildCols(questions);
    const body = rows.map(r => columns.map(c => quote(r[c])).join(',')).join('\r\n');
    return '\uFEFF' + columns.join(',') + '\r\n' + (body ? body + '\r\n' : '');
  }

  function validateStimuli(stimuli, questions) {
    if (!Array.isArray(stimuli) || stimuli.length === 0) {
      throw Error('Expected a non-empty stimuli list.');
    }
    const conditionIds = new Set();
    const videoIds = new Set();
    const qMap = questions || root.PRETEST_QUESTIONS;
    for (const s of stimuli) {
      if (!s || !s.condition_id || !s.video_id || !s.block_id || !s.signal_stage || !s.video_file) {
        throw Error('Stimulus entry is missing required fields.');
      }
      if (conditionIds.has(s.condition_id)) {
        throw Error('Duplicate condition_id: ' + s.condition_id);
      }
      if (videoIds.has(s.video_id)) {
        throw Error('Duplicate video_id: ' + s.video_id);
      }
      conditionIds.add(s.condition_id);
      videoIds.add(s.video_id);
      if (qMap && (!Array.isArray(qMap[s.signal_stage]) || qMap[s.signal_stage].length === 0)) {
        throw Error('No questions configured for signal_stage: ' + s.signal_stage);
      }
    }
  }

  const cols = buildCols();

  root.PretestData = {
    cols,
    buildCols,
    deriveQuestionSchema,
    getOtherFieldName,
    hasOtherOption,
    countEvaluationTotals,
    countTotalQuestions,
    getBlockIds,
    shuffle,
    makePlan,
    makeRankingCandidates,
    quote,
    csv,
    validateStimuli
  };
  if (typeof module !== 'undefined') module.exports = root.PretestData;
})(typeof window !== 'undefined' ? window : globalThis);
