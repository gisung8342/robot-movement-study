'use strict';
(() => {
  const copy = window.PRETEST_MATERIALS;
  const { documents, prolific, finalStimuliVerified } = window.PRETEST_CONFIG;
  const escape = value => String(value ?? '').replace(/[&<>"']/g, character => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  })[character]);
  const iconPaths = {
    clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
    video: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="m10 9 5 3-5 3z"/>',
    computer: '<rect x="3" y="4" width="18" height="13" rx="2"/><path d="M12 17v4m-4 0h8"/>',
    read: '<path d="M5 4h14v16H5zm4 5h6m-6 4h6m-6 4h4"/>',
    listen: '<path d="M4 14v-2a8 8 0 0 1 16 0v2M4 13h4v7H4zm12 0h4v7h-4z"/>',
    answer: '<path d="M5 4h14v12H9l-4 4zm4 5h6m-6 3h4"/>',
    check: '<circle cx="12" cy="12" r="9"/><path d="m8 12 3 3 5-6"/>'
  };
  const icon = name => `<svg class="study-icon" aria-hidden="true" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">${iconPaths[name]}</svg>`;
  const cards = entries => `<ul class="study-cards">${entries.map(([name, value, label]) =>
    `<li>${icon(name)}<strong>${escape(value)}</strong>${label ? `<span>${escape(label)}</span>` : ''}</li>`).join('')}</ul>`;
  const list = (items, tag = 'ul') => `<${tag}>${items.map(item => `<li>${escape(item)}</li>`).join('')}</${tag}>`;
  const paragraphs = body => body.map(line => line.startsWith('**') && line.endsWith('**')
    ? `<p><strong>${escape(line.slice(2, -2))}</strong></p>` : `<p>${escape(line)}</p>`).join('');

  function informationSheet(testNotice) {
    const info = copy.information;
    return `<section class="screen information-sheet" aria-labelledby="information-title">
      <h1 id="information-title">${escape(info.title)}</h1><p class="study-title">${escape(info.studyTitle)}</p>
      ${testNotice}
      ${cards([['clock', `${documents.estimatedDurationMinutes} min`, 'Duration'], ['video', '15 videos', 'Study materials'], ['computer', 'Online', 'No VR required']])}
      ${info.sections.map(({heading, body}, index) => `<section class="information-section"><h2>${escape(heading)}</h2>${body.map(line => {
        if (Array.isArray(line)) return list(line.map(item => item === 'Duration: Approximately 34 minutes.'
          ? `Duration: Approximately ${documents.estimatedDurationMinutes} minutes.` : item));
        return `<p>${escape(line)}</p>`;
      }).join('')}${index === 2 && window.PRETEST_CONFIG.practice.enabled ? `<p>${escape(copy.practice.summary)}</p>` : ''}</section>`).join('')}
      <p>${escape(copy.contact)}</p>
      <p class="print-controls subtle">To save a copy, select <strong>Save as PDF</strong> as the destination in your browser’s print dialog.</p>
      <div class="screen-footer print-controls"><div class="footer-primary">
        <button type="button" class="secondary" id="save-pdf">Save as PDF</button>
        <button type="button" class="secondary" id="print-sheet">Print</button>
      </div><div class="footer-primary">
        <button type="button" class="btn-stop" id="decline">Decline participation</button>
        <button type="button" id="consent-next">Continue to consent</button>
      </div></div>
    </section>`;
  }

  function consentForm() {
    const consent = copy.consent;
    const total = consent.statements.length;
    return `<section class="screen"><h1>${escape(consent.title)}</h1>
      <p>${escape(consent.intro)}</p>
      <ol class="consent-list">${consent.statements.map((statement, index) =>
        `<li><label class="choice"><input name="consent-item" type="checkbox" value="${index + 1}" autocomplete="off"><span>${escape(statement)}</span></label></li>`).join('')}</ol>
      <p>${escape(consent.confirmation)}</p>
      <label id="consent-count" for="consent-progress" aria-live="polite">0 of ${total} statements confirmed</label>
      <progress id="consent-progress" value="0" max="${total}"></progress>
      <div class="screen-footer"><div class="footer-primary">
        <button type="button" class="secondary" id="info-back">Back to information sheet</button>
      </div><div class="footer-primary">
        <button type="button" class="btn-stop" id="decline">I do not agree</button>
        <button type="button" id="consent-agree" disabled>I agree to participate</button>
      </div></div>
    </section>`;
  }

  function instructions(footer) {
    const instructions = copy.instructions;
    const icons = ['read', 'listen', 'video', 'answer'];
    return `<section class="screen"><h1>${escape(instructions.title)}</h1><p>${escape(instructions.intro)}</p>
      ${window.PRETEST_CONFIG.practice.enabled ? `<p>${escape(copy.practice.summary)}</p>` : ''}
      ${cards([1, 2, 3].map(block => ['video', `Block ${block}`, '5 videos + Ranking']))}
      <h2>${escape(instructions.stepsHeading)}</h2><ol class="study-steps">${instructions.steps.map((step, index) =>
        `<li>${icon(icons[index])}<span>${escape(step)}</span></li>`).join('')}</ol>
      <p>${escape(instructions.ranking)}</p><aside class="study-important"><h2>${escape(instructions.importantHeading)}</h2>
      ${list(instructions.important)}</aside><p>${escape(instructions.audio)}</p>${footer}</section>`;
  }

  function blockInstructions(position, total, footer) {
    const block = copy.blocks[position - 1];
    const steps = position === 1 ? ['Spoken request', 'Robot movement'] : ['Spoken request', 'First movement', 'Second movement'];
    return `<section class="screen"><p class="block-position">Block ${position} of ${total}</p><h1>${escape(block.title)}</h1>
      <p class="subtle">5 videos + Ranking</p>${paragraphs(block.body)}
      ${position > 1 && window.PRETEST_CONFIG.evaluationCue.enabled ? paragraphs(copy.cueInstructions.second
        .concat(copy.cueInstructions.explanation).map(line => line.replace('{label}', () => window.PRETEST_CONFIG.evaluationCue.text)))
        : `<p>${position === 1 ? "Please watch the robot's movement in each video and answer the questions based on your interpretation of that movement." : 'Focus your evaluation on the second robot movement.'}</p>`}
      <ol class="movement-timeline" aria-label="Video sequence">${steps.map((step, index) =>
        `<li${index === steps.length - 1 ? ' class="movement-focus"' : ''}><span>${escape(step)}</span>${index === steps.length - 1 ? '<small>Focus here</small>' : ''}</li>`).join('')}</ol>
      ${footer}</section>`;
  }

  function completion(blocks, videos, totalBlocks, totalVideos, local) {
    const completed = copy.completed;
    return `${icon('check')}<h1>${escape(completed.title)}</h1>
      ${cards([['check', `${blocks}/${totalBlocks} Blocks`], ['video', `${videos}/${totalVideos} Videos`], ['check', local ? 'Data saved locally' : 'Data saved']])}
      ${paragraphs(completed.body)}`;
  }

  function prolificUrl(value, completion = false) {
    try {
      const url = new URL(value);
      if (url.origin !== 'https://app.prolific.com' || url.username || url.password) return '';
      if (completion) return url.pathname === '/submissions/complete' && url.searchParams.get('cc') ? url.href : '';
      return !url.pathname.startsWith('/submissions/complete') && !url.search ? url.href : '';
    } catch { return ''; }
  }

  function readProlificParameters(params) {
    const fields = [
      ['prolific_pid', 'PROLIFIC_PID'],
      ['prolific_study_id', 'STUDY_ID'],
      ['prolific_session_id', 'SESSION_ID']
    ];
    const identity = {};
    for (const [field, alias] of fields) {
      const values = new Set([...params.getAll(field), ...params.getAll(alias)]);
      if (values.size !== 1) return null;
      const [value] = values;
      if (!/^[A-Za-z0-9_-]{1,128}$/.test(value)) return null;
      identity[field] = value;
    }
    return identity;
  }

  function prolificCompletionPath(status) {
    let code, url;
    if (status === 'completed') {
      code = prolific.completionCode;
      url = prolificUrl(prolific.completionUrl, true);
    } else if (status === 'ineligible') {
      code = prolific.screenedOutCode;
      url = prolificUrl(prolific.screenedOutUrl, true);
    } else {
      return null;
    }
    if (!code || !/^[A-Za-z0-9]+$/.test(code) || !url) return null;
    const codes = new URL(url).searchParams.getAll('cc');
    return codes.length === 1 && codes[0] === code ? { url, code } : null;
  }

  function liveSetupComplete(runtime, identity) {
    const normal = prolificCompletionPath('completed');
    const screened = prolificCompletionPath('ineligible');
    return Boolean(runtime.allowed && runtime.mode === 'online_experiment' && finalStimuliVerified === true &&
      runtime.datapipeEnabled && runtime.storageConfigurationValid &&
      runtime.uploadRawJson && runtime.uploadAnalysisCsv && !runtime.mock && identity &&
      normal && screened && normal.code !== screened.code);
  }

  window.PretestParticipantUI = {
    escape, cards, paragraphs, informationSheet, consentForm, instructions, blockInstructions, completion, prolificUrl,
    readProlificParameters, prolificCompletionPath, liveSetupComplete
  };
})();
