(() => {
  'use strict';

  const {translate: t, seconds} = globalThis.ReplayWords;
  const api = globalThis.AXReplay;
  const plot = globalThis.ReplayPlot;
  const byId = name => document.getElementById(name);
  const language = () => document.documentElement.lang;
  const cases = document.querySelectorAll('[data-case]');
  const editor = byId('editor');
  const inputSize = 2_000_000;
  const state = {scenario:'early', options:{}, data:null, report:null, imported:null};
  let readNumber = 0;
  let shared;

  function provenance(data) {
    const box = byId('run-result');
    box.hidden = !shared?.summary || data !== shared.pair;
    if (box.hidden) return;
    const {study,summary:{before,after}} = shared;
    byId('run-name').textContent = study ? t('study', {
      passed:study.total-study.failed,total:study.total,queries:study.queries
    }) : t('labTitle');
    byId('run-numbers').textContent = t('orders', {
      a:before.orders ?? '—',b:after.orders ?? '—',c:t(before.checkout),d:t(after.checkout)
    });
    byId('run-warning').textContent = t('orderRisk');
    byId('run-warning').hidden = after.checkout === 'pass';
  }

  function translatePage() {
    for (const item of document.querySelectorAll('[data-t]')) item.textContent = t(item.dataset.t);
    for (const item of document.querySelectorAll('[data-aria]')) item.setAttribute('aria-label', t(item.dataset.aria));
    const english = language() === 'en';
    byId('language').lang = english ? 'zh-TW' : 'en';
    byId('language').textContent = english ? '繁中' : 'EN';
    byId('research').href = 'https://lslabs.tw/' + (english ? 'en/' : '') + 'benchmarks/';
  }

  function headline() {
    const {scenario, report} = state;
    const reply = report.before.events.find(e => e.type === 'reply')?.at;
    const commit = report.before.events.find(e => e.type === 'commit')?.at;
    const story = byId('story');
    if (scenario === 'early' && reply < commit) {
      const gap = seconds(commit - reply, true);
      const [start, end] = t('earlyTitle', {gap:'|'}).split('|');
      const amount = document.createElement('em');
      amount.textContent = gap;
      story.replaceChildren(start, amount, end);
      byId('explanation').textContent = t('earlyNote', {reply:seconds(reply), commit:seconds(commit)});
    } else {
      const key = scenario === 'early' ? 'own' : scenario;
      story.textContent = t(key + 'Title');
      byId('explanation').textContent = t(state.data.timebase === 'sequence' ? 'sequenceNote' : key + 'Note');
    }
  }

  function controls() {
    const sandbox = byId('sandbox');
    sandbox.hidden = state.scenario !== 'early';
    if (sandbox.hidden) return;
    const events = state.report.after.events;
    const reply = events.find(e => e.type === 'reply');
    const commit = events.find(e => e.type === 'commit');
    byId('claim-label').textContent = t('claim', {time:seconds(reply.at)});
    for (const claim of ['pending','complete']) {
      byId('claim-' + claim).setAttribute('aria-pressed', String(reply.claim === claim));
    }
    byId('delay').value = String(commit.at);
    byId('delay-value').textContent = seconds(commit.at);
    byId('delay').setAttribute('aria-valuetext', seconds(commit.at, true));
  }

  function show(scenario, data, options = {}, preserve = false) {
    const report = api.compare(data, language());
    Object.assign(state, {scenario, data, report, options});
    if (scenario === 'own') state.imported = data;
    for (const item of cases) {
      item.hidden = item.dataset.case === 'own' && !state.imported;
      item.setAttribute('aria-pressed', String(item.dataset.case === scenario));
    }
    byId('fatal').hidden = true;
    byId('workspace').hidden = false;
    byId('edit').querySelector('span').textContent = t(scenario === 'own' ? 'editAgain' : 'edit');
    const bySequence = data.timebase === 'sequence';
    byId('origin').textContent = t(bySequence ? 'sequenceTask' : scenario === 'own' ? 'local' : 'sample');
    byId('task').textContent = scenario === 'own' || language() === 'en' ? report.task : t(scenario + 'Task');
    byId('change').dataset.change = report.change;
    byId('change').textContent = t(report.change);
    provenance(data);
    headline();
    controls();
    plot.draw(report, scenario, preserve, bySequence);
  }

  function switchCase(scenario, options = {}, preserve = false) {
    const data = scenario === 'own' ? state.imported : api.example(scenario, options);
    show(scenario, data, options, preserve);
  }

  function adjust(changes) {
    switchCase('early', {...state.options, ...changes}, true);
  }

  function problem(text) {
    byId('problem').hidden = !text;
    byId('problem').textContent = text;
    byId('source').setAttribute('aria-invalid', String(Boolean(text)));
  }

  function formatJson(value) {
    const pretty = JSON.stringify(value, null, 2);
    if (new Blob([pretty]).size <= inputSize) return pretty;
    const compact = JSON.stringify(value);
    if (new Blob([compact]).size > inputSize) throw Error(t('tooLong'));
    return compact;
  }

  function replaceText(field, text) {
    field.value = text;
    field.setSelectionRange(0, 0);
    field.scrollTop = 0;
  }

  function beginEdit() {
    replaceText(byId('source'), formatJson(state.data));
    problem('');
    editor.showModal();
  }

  function readInput() {
    const input = byId('source').value;
    if (!input.trim()) throw Error(t('empty'));
    if (new Blob([input]).size > inputSize) throw Error(t('tooLong'));
    try {
      return JSON.parse(input);
    } catch (cause) {
      throw Error(t('invalid'), {cause});
    }
  }

  function validated(action) {
    problem('');
    let data;
    try {
      data = readInput();
    } catch (error) {
      problem(error.message);
      return;
    }
    try {
      action(data);
    } catch (error) {
      problem(t('invalidTrace', {error:error.message}));
    }
  }

  function importData(data) {
    formatJson(data);
    show('own', data);
    editor.close();
    byId('story').focus();
  }

  function saveJson(text, filename) {
    const content = new Blob([text], {type:'application/json'});
    const href = URL.createObjectURL(content);
    const link = document.createElement('a');
    link.download = filename;
    link.href = href;
    link.click();
    setTimeout(() => URL.revokeObjectURL(href), 5000);
  }

  function download(data) {
    api.compare(data, language());
    saveJson(formatJson(data), 'ax-replay-private.json');
  }

  function finishReading() {
    readNumber += 1;
    byId('run').disabled = false;
    byId('save').disabled = false;
  }

  function rejectFile(reason) {
    finishReading();
    byId('source').value = '';
    byId('run').disabled = true;
    byId('save').disabled = true;
    problem(t(reason));
  }

  async function chooseFile() {
    const [file] = byId('file').files;
    if (!file) return;
    finishReading();
    byId('file').value = '';
    if (file.size > inputSize) {
      rejectFile('tooLong');
      return;
    }
    const current = readNumber;
    problem('');
    byId('run').disabled = true;
    byId('save').disabled = true;
    try {
      const text = await file.text();
      if (readNumber === current) replaceText(byId('source'), text);
    } catch {
      if (readNumber === current) rejectFile('readFailed');
    } finally {
      if (readNumber === current) finishReading();
    }
  }

  function preview(asJson) {
    const field = byId('markdown');
    field.value = '';
    byId('summary-tab').setAttribute('aria-pressed', String(!asJson));
    byId('redact').setAttribute('aria-pressed', String(asJson));
    byId('format-help').textContent = t(asJson ? 'redactHelp' : 'shareHelp');
    byId('format-name').textContent = asJson ? 'JSON' : 'Markdown';
    byId('copy').textContent = t(asJson ? 'copyJson' : 'copy');
    byId('copy').disabled = false;
    byId('copy-state').textContent = '';
    byId('download-redacted').hidden = !asJson;
    if (asJson) {
      try {
        replaceText(field, formatJson(api.redact(state.data)));
      } catch {
        byId('copy').disabled = true;
        byId('download-redacted').hidden = true;
        byId('copy-state').textContent = t('unavailable');
      }
    } else {
      replaceText(field, api.share(state.report, language()));
    }
  }

  function share() {
    preview(false);
    byId('public').showModal();
  }

  async function copy() {
    const field = byId('markdown');
    const output = byId('copy-state');
    try {
      await navigator.clipboard.writeText(field.value);
      output.textContent = t('copied');
    } catch {
      field.focus();
      field.select();
      output.textContent = t('manual');
    }
  }

  function bindDialogs() {
    for (const close of document.querySelectorAll('[data-dismiss]')) {
      close.addEventListener('click', () => close.closest('dialog').close());
    }
    byId('edit').addEventListener('click', beginEdit);
    byId('choose').addEventListener('click', () => byId('file').click());
    byId('file').addEventListener('change', chooseFile);
    byId('source').addEventListener('input', () => {
      finishReading();
      problem('');
    });
    editor.addEventListener('close', () => {
      finishReading();
      byId('source').value = '';
    });
    byId('run').addEventListener('click', () => validated(importData));
    byId('save').addEventListener('click', () => validated(download));
    byId('share').addEventListener('click', share);
    byId('summary-tab').addEventListener('click', () => preview(false));
    byId('redact').addEventListener('click', () => preview(true));
    byId('download-redacted').addEventListener('click', () => {
      saveJson(byId('markdown').value, 'ax-replay-sequence.json');
    });
    byId('copy').addEventListener('click', copy);
  }

  function bindControls() {
    byId('language').addEventListener('click', () => {
      document.documentElement.lang = language() === 'en' ? 'zh-TW' : 'en';
      translatePage();
      show(state.scenario, state.data, state.options, true);
    });
    for (const button of cases) {
      button.addEventListener('click', () => switchCase(button.dataset.case));
    }
    for (const claim of ['pending','complete']) {
      byId('claim-' + claim).addEventListener('click', () => adjust({claim}));
    }
    byId('delay').addEventListener('input', event => adjust({delay:event.target.valueAsNumber}));
    byId('reset').addEventListener('click', () => switchCase('early'));
  }

  translatePage();
  if (api && plot) {
    plot.bind();
    bindDialogs();
    bindControls();
    const encoded = document.body.dataset.replay;
    if (encoded) {
      try {
        shared = JSON.parse(decodeURIComponent(encoded));
        show('own',shared.pair);
      } catch (error) {
        byId('fatal').textContent = t('invalidTrace',{error:error.message});
        byId('fatal').hidden = false;
      }
    } else switchCase('early');
  } else {
    byId('fatal').textContent = t('engineError');
    byId('fatal').hidden = false;
    byId('edit').disabled = true;
    byId('language').disabled = true;
  }
})();
