(() => {
  'use strict';

  const { get, make, pair, tr, redrawLabels, ports, assertSize, header, renderQueries } = globalThis.tsoUI;
  const engine = globalThis.ToolDiff;
  const view = { input: null, report: null, selected: null, active: null, source: 'example' };
  const { tools, questions } = globalThis.tsoUI;
  const selected = list => tools(list).find(tool => tool.name === view.active);
  const language = () => document.documentElement.lang;

  function descriptionDiff(id, thisSide, otherSide) {
    const output = get(id);
    output.replaceChildren();
    if (!thisSide?.description) {
      output.append(make('span', 'muted', tr(thisSide ? 'empty' : 'absent')));
      return;
    }
    const text = thisSide.description;
    // Only emphasize changed words which actually contributed to a different result.
    const changed = view.report.rows.filter(row => row.change !== 'unchanged');
    const hits = new Set(changed.flatMap(row =>
      row[id].ranking.find(entry => entry.name === thisSide.name)?.terms ?? []
    ));
    const pattern = /\p{Script=Han}|(?:(?!\p{Script=Han})[\p{L}\p{N}])+/gu;
    const other = new Set(otherSide?.description?.toLowerCase().match(pattern));
    let offset = 0;
    for (const match of text.matchAll(pattern)) {
      const term = match[0].normalize('NFKC').toLowerCase();
      if (other.has(term) || !hits.has(term)) continue;
      output.append(text.slice(offset, match.index), make('mark', '', match[0]));
      offset = match.index + match[0].length;
    }
    output.append(text.slice(offset));
  }

  function displayTool() {
    const original = selected(view.input.before);
    const proposed = selected(view.input.after);
    descriptionDiff('before', original, proposed);
    descriptionDiff('after', proposed, original);
    const blocked = !proposed || view.report.recorded > 0;
    get('edit').disabled = blocked;
    get('edit').hidden = blocked;
    get('demo-hint').hidden = view.source !== 'example' || view.active !== tools(view.input.after)[0].name;
    get('reset').hidden = view.source !== 'modified';
  }

  function populateTools() {
    const before = tools(view.input.before);
    const after = tools(view.input.after);
    const old = new Map(before.map(item => [item.name, item.description]));
    const current = new Map(after.map(item => [item.name, item.description]));
    const names = [...new Set([...current.keys(), ...old.keys()])];
    const key = name => {
      if (!old.has(name)) return 'added';
      if (!current.has(name)) return 'removed';
      if (current.get(name) !== old.get(name)) return 'changed';
      return '';
    };
    names.sort((a, b) => Number(!key(a)) - Number(!key(b)));
    if (!names.includes(view.active)) view.active = names[0];
    const entries = names.map(name => {
      const suffix = key(name);
      const option = make('option', '', suffix ? name + ' · ' + tr(suffix) : name);
      option.value = name;
      return option;
    });
    get('tool').replaceChildren(...entries);
    get('tool').value = view.active;
    displayTool();
  }

  function draw() {
    get('source').textContent = tr(view.source);
    const { recorded, summary } = view.report;
    const locked = recorded > 0;
    get('k').disabled = locked;
    get('k').hidden = recorded === summary.total;
    get('both').disabled = locked;
    get('add').disabled = locked || summary.total >= 200;
    get('add').hidden = locked;
    get('k').value = String(view.report.k);
    get('general-error').textContent = '';
    header(view.report);
    populateTools();
    renderQueries(view);
  }

  function compare(input, source, reset = false, selection = null) {
    assertSize(input);
    const report = engine.compare(input, language());
    if (reset) {
      view.selected = selection?.id ?? null;
      view.active = selection?.expected[0] ?? null;
      get('filter').value = 'all';
    }
    Object.assign(view, { input, report, source });
    draw();
  }

  function toggleEditor(editing) {
    get('editor').hidden = !editing;
    get('after').hidden = editing;
    get('edit').hidden = editing;
    get('edit-error').textContent = '';
    get('description').removeAttribute('aria-invalid');
    for (const id of ['load','tool','k','share','reset','both','lang']) get(id).disabled = editing;
    get('add').disabled = editing || view.report.rows.length >= 200;
    if (editing) {
      get('description').value = selected(view.input.after).description ?? '';
      get('description').focus();
    } else {
      get('edit').focus();
    }
  }

  function revise(description) {
    const change = structuredClone(view.input);
    selected(change.after).description = description;
    compare(change, ['custom','shared'].includes(view.source) ? 'custom' : 'modified');
  }

  function saveEdit() {
    try {
      revise(get('description').value);
      toggleEditor(false);
    } catch (error) {
      get('edit-error').textContent = error.message;
      get('description').setAttribute('aria-invalid', 'true');
      get('description').focus();
    }
  }

  function setEditor() {
    get('tool').onchange = event => {
      view.active = event.target.value;
      displayTool();
    };
    get('edit').onclick = () => toggleEditor(true);
    get('cancel-edit').onclick = () => toggleEditor(false);
    get('compare').onclick = saveEdit;
    get('description').onkeydown = event => {
      if (event.isComposing) return;
      if (event.key === 'Escape') toggleEditor(false);
      if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) {
        event.preventDefault();
        saveEdit();
      }
    };
    get('both').onclick = () => {
      try {
        const combined = [view.input.before, view.input.after].map(list => selected(list).description).join(' ');
        revise(combined);
        get('reset').focus();
      } catch (error) {
        get('general-error').textContent = error.message;
      }
    };
    get('reset').onclick = () => {
      compare(engine.example(), 'example', true);
      get('edit').focus();
    };
  }

  function choices() {
    for (let i = 1; i <= 20; i++) {
      const option = make('option', '', pair('Top ' + i, '前 ' + i + ' 名'));
      option.value = String(i);
      get('k').append(option);
    }
  }

  function start() {
    setEditor();
    ports(view, compare, questions(view, compare));
    get('filter').onchange = () => renderQueries(view);
    get('k').onchange = () => {
      try {
        compare({ ...view.input, k: Number(get('k').value) }, view.source);
      } catch (error) {
        get('k').value = String(view.report.k);
        get('general-error').textContent = error.message;
      }
    };
    get('lang').onclick = () => {
      document.documentElement.lang = pair('zh-TW', 'en');
      redrawLabels();
      get('k').replaceChildren();
      choices();
      compare(view.input, view.source);
    };
    redrawLabels();
    choices();
    const replay = document.body.dataset.replay;
    if (replay) {
      try { compare(JSON.parse(decodeURIComponent(replay)), 'shared', true); }
      catch (error) {
        get('boot').textContent = 'Invalid shared case. 無法重播此檔案。 ' + error.message;
        return;
      }
    } else compare(engine.example(), 'example', true);
    get('boot').hidden = true;
    get('app').hidden = false;
    get('load').disabled = false;
  }

  if (engine) start();
})();
