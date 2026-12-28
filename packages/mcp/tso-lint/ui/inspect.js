(() => {
  'use strict';

  const {tr, get, make, pair, count} = globalThis.tsoUI;
  const order = { regression: 0, gain: 1, uncertain: 2, unchanged: 3 };

  function describeMode({total, before, after}, k, recorded) {
    const mixed = recorded > 0 && total !== recorded;
    const mode = tr(mixed ? 'mixedMode' : recorded ? 'traceMode' : 'model');
    document.querySelector('[data-text="model"]').textContent = mode;
    document.querySelector('[data-text="scope"]').textContent = tr(recorded ? 'traceScope' : 'scope');
    const label = recorded ? pair(recorded + ' recorded · read-only', '觀測 ' + recorded + ' 題 · 唯讀') : '';
    const top = recorded === total ? '' : pair('Top ' + k, '取前 ' + k + ' 名');
    const countText = pair(
      before + '/' + total + ' queries passed before, ' + after + '/' + total + ' after.',
      '原版通過 ' + before + '/' + total + ' 題，新版通過 ' + after + '/' + total + ' 題。'
    );
    return [label, top, countText].filter(Boolean).join(' · ');
  }

  function header({summary, k, warnings, invalidLabels, recorded}) {
    const {regressions, gains, uncertain} = summary;
    const parts = [];
    if (regressions || gains || !uncertain) {
      const lost = pair(count(regressions, 'regression', 'regressions'), regressions + ' 題退步');
      const got = pair(count(gains, 'gain', 'gains'), gains + ' 題改善');
      parts.push(make('span', regressions ? 'regression' : '', lost), make('span', gains ? 'gain' : '', got));
    }
    if (uncertain) parts.push(make('span', 'uncertain', pair(uncertain + ' uncertain', uncertain + ' 題未定')));
    get('heading').replaceChildren(...parts);
    get('summary').textContent = describeMode(summary, k, recorded);
    get('warnings').hidden = !warnings.length;
    get('warnings').open = invalidLabels > 0;
    get('warning-label').textContent = pair(count(warnings.length, 'warning', 'warnings'), warnings.length + ' 則提醒');
    get('warning-list').replaceChildren(...warnings.map(message => make('li', '', message)));
  }

  function status(side, verdict) {
    const el = make('span', 'outcome ' + verdict.status);
    const symbol = { fail: '×', pass: '✓', unknown: '?' };
    const icon = make('span', 'symbol', symbol[verdict.status]);
    icon.setAttribute('aria-hidden', 'true');
    el.append(icon, make('span', 'sr', tr(side) + ' ' + tr(verdict.status)));
    return el;
  }

  function detailRank(entry) {
    const line = make('li', 'ranking');
    const rank = make('span', 'rank', '#' + entry.rank);
    const score = make('span', 'score', entry.score.toLocaleString('en-US', { maximumFractionDigits: 8 }));
    score.prepend(make('span','sr',tr('score') + ' '));
    rank.prepend(make('span','sr',tr('toolRank') + ' '));
    line.append(rank, make('bdi', 'tool-name', entry.name), score);
    const chips = make('span', 'terms');
    chips.append(make('span', 'sr', tr('lexemes') + ' '));
    entry.terms.forEach(word => chips.append(make('bdi', 'term', word)));
    if (!entry.terms.length) chips.append(make('span', 'muted', tr('noMatch')));
    line.append(chips);
    return line;
  }

  function traceView(trace) {
    const list = make('dl', 'trace');
    const flag = value => tr(value ? 'yes' : 'no');
    const label = value => {
      if (value === undefined) return tr('unrecorded');
      if (value === null) return tr('noChoice');
      if (Array.isArray(value)) return value.join(' → ') || tr('noChoice');
      return typeof value === 'boolean' ? flag(value) : value;
    };
    for (const key of ['versionMatches', 'searched', 'candidates', 'chosen', 'argumentsMatch']) {
      const detail = make('dd', '', label(trace?.[key]));
      detail.dir = 'auto';
      list.append(make('dt', '', tr(key)), detail);
    }
    return list;
  }

  function ranking(side, verdict, k, traces) {
    const part = make('div', 'evidence');
    const title = make('h3', verdict.status);
    const symbol = status(side, verdict);
    symbol.setAttribute('aria-hidden', 'true');
    title.append(symbol, make('span', 'side', tr(side)), make('span', '', tr(verdict.status)));
    part.append(title, make('p', 'why', verdict.reason));
    if (traces) {
      part.append(traceView(traces[side]));
      return part;
    }
    const matches = verdict.ranking;
    if (!matches.length) {
      part.append(make('p', 'no-rank', tr('noRank')));
      return part;
    }
    const list = make('ol');
    const n = verdict.status === 'unknown' ? Math.max(3, k + 1) : Math.min(3, k);
    list.append(...matches.slice(0, n).map(detailRank));
    part.append(list);
    if (matches.length <= n) return part;
    const rest = make('details');
    const more = matches.length - n;
    const label = pair(count(more, 'more match', 'more matches'), '其餘 ' + more + ' 筆比對');
    const extras = make('ol');
    rest.append(make('summary', '', label), extras);
    rest.ontoggle = () => {
      if (rest.open && !extras.childElementCount) extras.append(...matches.slice(n).map(detailRank));
    };
    part.append(rest);
    return part;
  }

  function explain(row, view) {
    const k = view.report.k;
    const traces = view.input.cases.find(task => task.id === row.id).observed;
    const pane = get('details');
    const topic = make('div', 'detail-intro');
    const title = make('h2', 'question', row.query);
    title.dir = 'auto';
    const expected = make('p', 'expected');
    expected.append(make('span', '', tr('expected')));
    if (row.expected.length) {
      row.expected.forEach(name => expected.append(make('bdi', 'tool-name', name)));
    } else {
      expected.append(make('span', 'none', tr('none')));
    }
    topic.append(make('span', 'muted', tr(traces ? 'observed' : 'details')), title, expected);
    const back = make('button', 'plain back', tr('back'));
    back.type = 'button';
    back.onclick = () => get('queries').querySelector('[aria-pressed=true]')?.focus();
    pane.replaceChildren(topic, ranking('before', row.before, k, traces), ranking('after', row.after, k, traces), back);
  }

  function renderQueries(view) {
    const {rows, recorded} = view.report;
    const filter = get('filter').value;
    const visible = rows.filter(row => filter === 'all' || row.change === filter);
    visible.sort((a, b) => order[a.change] - order[b.change]);
    const output = get('queries');
    const pane = get('details');
    get('count').textContent = visible.length === rows.length ? rows.length : visible.length + '/' + rows.length;
    output.replaceChildren();
    pane.hidden = !visible.length;
    if (!visible.length) {
      const all = make('button', 'as-link', tr('showAll'));
      all.type = 'button';
      all.onclick = () => {
        get('filter').value = 'all';
        renderQueries(view);
        get('filter').focus();
      };
      output.append(make('p', 'muted', tr('noRows')), all);
      return;
    }
    const selected = visible.find(row => row.id === view.selected) ?? visible[0];
    view.selected = selected.id;
    for (const row of visible) {
      const button = make('button', 'query');
      button.type = 'button';
      button.dataset.change = row.change;
      button.setAttribute('aria-pressed', String(row === selected));
      button.setAttribute('aria-controls', 'details');
      const text = make('span', 'query-text');
      const index = rows.indexOf(row) + 1;
      const kind = view.input.cases[index - 1].observed ? 'observed' : 'model';
      const context = recorded ? ' · ' + tr(kind) : '';
      text.append(make('bdi', '', row.query), make('span', 'query-type', '#' + index + ' · ' + tr(row.group) + context));
      const badge = make('span', 'change ' + row.change, tr(row.change));
      button.append(text, status('before', row.before), status('after', row.after), badge);
      button.onclick = () => {
        view.selected = row.id;
        output.querySelector('[aria-pressed=true]')?.setAttribute('aria-pressed','false');
        button.setAttribute('aria-pressed','true');
        explain(row, view);
        pane.scrollTop = 0;
        if (matchMedia('(max-width: 899px)').matches) {
          pane.focus({ preventScroll: true });
          pane.scrollIntoView({ block: 'start' });
        }
      };
      output.append(button);
    }
    explain(selected, view);
    pane.scrollTop = 0;
  }

  Object.assign(globalThis.tsoUI, {header, renderQueries});
})();
