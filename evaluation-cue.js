'use strict';
((root) => {
  function plan(config, video, mocked = false) {
    const block = config.byBlock[video.block_id];
    const enabled = config.enabled && block?.enabled !== false;
    const override = config.byVideo[video.video_id] || {};
    const onset = override.evaluationStartSec ?? (video.signal_stage === 'T1' ? config.defaultT1OnsetSec : config.defaultT2OnsetSec);
    const signalEnd = override.evaluationEndSec ?? null;
    const lead = override.leadTimeSec ?? block?.leadTimeSec;
    const offset = block?.startOffsetSec ?? 0;
    const start = [onset, lead, offset].every(Number.isFinite)
      ? Math.max(0, Number((onset - lead + offset).toFixed(6))) : null;
    const end = Object.hasOwn(override, 'evaluationEndSec') ? signalEnd : block?.cueEndSec ?? null;
    if (enabled && (!block || !Number.isFinite(onset) || onset < 0 || start === null ||
      (signalEnd !== null && (!Number.isFinite(signalEnd) || signalEnd <= onset)) ||
      (end !== null && (!Number.isFinite(end) || end <= start)))) {
      throw new Error(`Invalid evaluation cue timing for ${video.video_id}`);
    }
    return {
      evaluation_cue_enabled: Boolean(enabled && !mocked),
      evaluation_cue_text: config.text,
      evaluation_target: video.signal_stage,
      evaluation_signal_onset_sec: onset,
      evaluation_signal_end_sec: signalEnd,
      evaluation_cue_context_offset_sec: offset,
      evaluation_cue_planned_start_sec: enabled ? start : null,
      evaluation_cue_planned_end_sec: enabled ? end : null,
      evaluation_cue_actual_start_video_sec: null,
      evaluation_cue_actual_end_video_sec: null,
      evaluation_cue_actual_start_elapsed_ms: null,
      evaluation_cue_actual_end_elapsed_ms: null
    };
  }

  function attach(video, label, row, now, onTransition) {
    let frame = null;
    let hasPlayed = false;
    const hasVideoFrames = typeof video.requestVideoFrameCallback === 'function' &&
      typeof video.cancelVideoFrameCallback === 'function';
    const request = hasVideoFrames ? callback => video.requestVideoFrameCallback(callback) : callback => root.requestAnimationFrame(callback);
    const cancel = hasVideoFrames ? id => video.cancelVideoFrameCallback(id) : id => root.cancelAnimationFrame(id);

    function setVisible(visible) {
      if (label.hidden === !visible) return;
      const videoSec = video.currentTime;
      const elapsedMs = now();
      label.hidden = !visible;
      if (visible) {
        row.evaluation_cue_actual_start_video_sec ??= videoSec;
        row.evaluation_cue_actual_start_elapsed_ms ??= elapsedMs;
      } else {
        row.evaluation_cue_actual_end_video_sec = videoSec;
        row.evaluation_cue_actual_end_elapsed_ms = elapsedMs;
      }
      onTransition(visible, videoSec, elapsedMs);
    }

    function sync() {
      const end = row.evaluation_cue_planned_end_sec;
      setVisible(hasPlayed && !video.ended && video.currentTime >= row.evaluation_cue_planned_start_sec &&
        (end === null || video.currentTime < end));
    }
    function queue() {
      if (frame !== null || video.paused || video.ended) return;
      frame = request(() => {
        frame = null;
        sync();
        queue();
      });
    }
    function stopFrames() {
      if (frame !== null) cancel(frame);
      frame = null;
    }
    function hide() {
      hasPlayed = false;
      stopFrames();
      setVisible(false);
    }
    const listeners = { playing: () => { if (!video.paused) { hasPlayed = true; sync(); queue(); } }, waiting: stopFrames,
      pause: stopFrames, timeupdate: sync, seeked: sync, ended: hide };
    for (const [event, handler] of Object.entries(listeners)) video.addEventListener(event, handler);
    return {
      hide,
      dispose() {
        for (const [event, handler] of Object.entries(listeners)) video.removeEventListener(event, handler);
        hide();
      }
    };
  }

  if (typeof module === 'object') module.exports = { plan, attach };
  else root.PretestEvaluationCue = { plan, attach };
})(globalThis);
