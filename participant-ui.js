'use strict';
(() => {
  const copy = window.PRETEST_MATERIALS;
  const { documents, prolific, datapipe, finalStimuliVerified, version } = window.PRETEST_CONFIG;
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

  const informationVersion = documents.informationSheetVersion || 'Development draft';
  const consentVersion = documents.consentFormVersion || 'Development draft';
  const versionDate = documents.versionDate || 'Pending confirmation';
  const reward = documents.rewardAmount && documents.rewardCurrency
    ? `${documents.rewardAmount} ${documents.rewardCurrency}` : '[confirmed reward amount and currency]';

  function informationSheet(testNotice) {
    const info = copy.information;
    return `<section class="screen information-sheet" aria-labelledby="information-title">
      <h1 id="information-title">${escape(info.title)}</h1><p class="study-title">${escape(info.studyTitle)}</p>
      ${testNotice}
      ${cards([['clock', `${documents.estimatedDurationMinutes} min`, 'Duration'], ['video', '15 videos', 'Study materials'], ['computer', 'Online', 'No VR required']])}
      ${info.sections.map(({heading, body}) => `<section class="information-section"><h2>${escape(heading)}</h2>${body.map(line => {
        if (Array.isArray(line)) return list(line.map(item => item === 'Duration: Approximately 34 minutes.'
          ? `Duration: Approximately ${documents.estimatedDurationMinutes} minutes.` : item));
        return `<p>${escape(line.replace('[confirmed reward amount and currency]', () => reward))}</p>`;
      }).join('')}</section>`).join('')}
      <p>${escape(copy.contact)}</p>
      <p class="subtle document-version">Information Sheet Version ${escape(informationVersion)} · ${escape(versionDate)}</p>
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
      <p class="subtle">Version ${escape(consentVersion)} · ${escape(versionDate)}</p>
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

  function liveSetupComplete(runtime, params) {
    const ids = [runtime.experimentId, runtime.consentExperimentId, runtime.mappingExperimentId];
    const testIds = [datapipe.experimentId, datapipe.consentTestExperimentId, datapipe.mappingTestExperimentId];
    const required = [version, documents.informationSheetVersion, documents.consentFormVersion, documents.versionDate];
    const isFinalValue = value => {
      const text = String(value || '').trim();
      return Boolean(text && !/^(?:\[|<|tbd\b|pending\b|placeholder\b|development draft\b)/i.test(text));
    };
    return finalStimuliVerified === true && datapipe.separatedStorageVerified === true && runtime.datapipeEnabled &&
      runtime.uploadRawJson && runtime.uploadAnalysisCsv && !runtime.mock &&
      new Set(ids).size === ids.length && ids.every(id => id && !testIds.includes(id)) &&
      required.every(isFinalValue) && /^\d{4}-\d{2}-\d{2}$/.test(versionDate) &&
      Number.isFinite(Number(documents.rewardAmount)) && Number(documents.rewardAmount) > 0 &&
      Number.isFinite(documents.estimatedDurationMinutes) && documents.estimatedDurationMinutes > 0 &&
      /^[A-Z]{3}$/.test(documents.rewardCurrency) &&
      prolificUrl(prolific.returnUrl) && (prolificUrl(prolific.completionUrl, true) || /^[A-Za-z0-9]+$/.test(prolific.completionCode)) &&
      ['PROLIFIC_PID', 'STUDY_ID', 'SESSION_ID'].every(key => /^[A-Za-z0-9_-]{1,128}$/.test(params.get(key) || ''));
  }

  window.PretestParticipantUI = {
    escape, cards, paragraphs, informationSheet, consentForm, instructions, blockInstructions, completion, prolificUrl,
    liveSetupComplete, informationVersion, consentVersion, versionDate
  };
})();
