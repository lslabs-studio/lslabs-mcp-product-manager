(() => {
  'use strict';

  const { tr, get } = globalThis.tsoUI;
  const limit = 2_000_000;
  const fields = { 'before-json': 'beforeList', 'after-json': 'afterList', 'cases-json': 'cases', project: 'project' };
  const stringify = value => JSON.stringify(value, null, 2);

  function assertSize(input) {
    if (new Blob([JSON.stringify(input)]).size > limit) throw new Error(tr('limit'));
  }

  function read(id) {
    const field = get(id);
    try {
      return JSON.parse(field.value);
    } catch (cause) {
      field.setAttribute('aria-invalid', 'true');
      field.focus();
      throw new Error(tr(fields[id]) + ' · ' + tr('invalid'), { cause });
    }
  }

  function inputError(message) {
    get('input-error').textContent = message;
    get('input-error').scrollIntoView({block: 'nearest'});
  }

  function fill(input) {
    get('project').value = stringify(input);
    get('before-json').value = stringify(input.before);
    get('after-json').value = stringify(input.after);
    get('cases-json').value = stringify(input.cases);
    get('input-error').textContent = '';
    Object.keys(fields).forEach(id => get(id).removeAttribute('aria-invalid'));
  }

  function mode(split) {
    get('full').hidden = split;
    get('split').hidden = !split;
    get('split-mode').setAttribute('aria-pressed', String(split));
    get('full-mode').setAttribute('aria-pressed', String(!split));
    get('input-error').textContent = '';
  }

  function setBusy(value) {
    const controls = get('imports').querySelectorAll('button:not([data-dismiss]), input, textarea');
    controls.forEach(control => { control.disabled = value; });
    get('imports').setAttribute('aria-busy', String(value));
  }

  async function openFile(button, current) {
    const file = button.files[0];
    if (!file) return;
    const field = get(button.dataset.for);
    setBusy(true);
    try {
      if (file.size > limit) throw new Error(tr('limit'));
      const bytes = await file.arrayBuffer();
      const text = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
      if (current()) {
        field.value = text;
        field.removeAttribute('aria-invalid');
        get('input-error').textContent = '';
      }
    } catch (error) {
      if (current()) inputError(file.size > limit ? error.message : tr('readError'));
    } finally {
      button.value = '';
      if (current()) setBusy(false);
    }
  }

  function setupImport(view, compare, ask) {
    let revision = 0;
    let bundle;

    function inputs() {
      if (!get('full').hidden) return read('project');
      return {
        ...bundle, before: read('before-json'), after: read('after-json'), cases: read('cases-json')
      };
    }

    function transition(split) {
      if (split === get('full').hidden) return;
      try {
        bundle = inputs();
        if (!bundle || !bundle.before || !bundle.after || !Array.isArray(bundle.cases)) {
          inputError(tr('required'));
          return;
        }
        fill(bundle);
        mode(split);
      } catch (error) {
        inputError(error.message);
      }
    }

    get('load').onclick = () => {
      revision++;
      bundle = view.input;
      setBusy(false);
      fill(bundle);
      mode(false);
      get('imports').showModal();
    };
    get('full-mode').onclick = () => transition(false);
    get('split-mode').onclick = () => transition(true);
    get('example').onclick = () => {
      bundle = globalThis.ToolDiff.example();
      fill(bundle);
      mode(false);
      get('project').focus();
    };
    for (const field of get('imports').querySelectorAll('[data-for]')) {
      field.onchange = () => {
        const task = ++revision;
        openFile(field, () => task === revision && get('imports').open);
      };
    }
    Object.keys(fields).forEach(id => {
      get(id).oninput = () => {
        get(id).removeAttribute('aria-invalid');
        get('input-error').textContent = '';
      };
    });
    get('load-run').onclick = () => {
      try {
        const input = inputs();
        if (!input?.cases && (Array.isArray(input) || input?.tools || input?.result)) {
          ask(input);
          return;
        }
        const sample = JSON.stringify(input) === JSON.stringify(globalThis.ToolDiff.example());
        compare(input, sample ? 'example' : 'custom', true);
        get('imports').close();
        get('heading').scrollIntoView({block: 'nearest'});
      } catch (error) {
        inputError(error.message);
      }
    };
  }

  async function copySummary() {
    const value = get('summary-text').value;
    try {
      await navigator.clipboard.writeText(value);
      get('copy-status').textContent = tr('copied');
    } catch {
      // Local files can be denied clipboard access. Keep the exact text ready to copy manually.
      get('summary-text').focus();
      get('summary-text').select();
      get('copy-status').textContent = tr('manual');
    }
  }

  function saveReplay(input, filename) {
    const replay = new Blob([JSON.stringify(input)], { type: 'application/json' });
    const url = URL.createObjectURL(replay);
    const link = document.createElement('a');
    link.download = filename;
    link.href = url;
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
  }

  function redacted(input) {
    try {
      const safe = globalThis.ToolDiff.redact(input);
      if (!safe || safe === input || JSON.stringify(safe) === JSON.stringify(input)) throw new Error(tr('redactFailed'));
      get('redact-error').textContent = '';
      saveReplay(safe, 'tso-lint-redacted.json');
    } catch {
      // Do not expose raw inputs, including in validation messages, if redaction fails.
      get('redact-error').textContent = tr('redactFailed');
    }
  }

  function ports(view, compare, ask) {
    document.querySelectorAll('[data-dismiss]').forEach(el => {
      el.onclick = () => get(el.dataset.dismiss).close();
    });
    setupImport(view, compare, ask);
    get('share').onclick = () => {
      get('copy-status').textContent = '';
      get('redact-error').textContent = '';
      const language = document.documentElement.lang;
      get('summary-text').value = globalThis.ToolDiff.share(view.report, language);
      get('exports').showModal();
    };
    get('copy').onclick = copySummary;
    get('redact').onclick = () => redacted(view.input);
    get('download').onclick = () => saveReplay(view.input, 'tso-lint-replay.json');
  }

  Object.assign(globalThis.tsoUI, { assertSize, ports });
})();
