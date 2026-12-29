(() => {
  'use strict';

  const {translate: t, seconds} = globalThis.ReplayWords;
  const id = name => document.getElementById(name);
  const sides = ['before', 'after'];
  const marks = {pass:'✓', fail:'×', unknown:'?'};
  let pair;
  let frames = [];
  let index = 0;
  let duration = 0;
  let sequence = false;

  function stamp(at, long = false) {
    if (!sequence) return seconds(at, long);
    return long ? t('position', {count:at}) : '#' + at;
  }

  function node(tag, className, text) {
    const item = document.createElement(tag);
    if (className) item.className = className;
    if (text !== undefined) item.textContent = text;
    return item;
  }

  function badge(status) {
    const item = node('span', 'badge', t(status));
    item.dataset.result = status;
    const mark = node('b', '', marks[status]);
    mark.setAttribute('aria-hidden', 'true');
    item.prepend(mark);
    return item;
  }

  function describe(event) {
    if (event.type === 'reply') return t(event.claim ?? 'reply');
    return t(event.type);
  }

  function snapshot(event) {
    const count = event.ids?.length;
    if (count === undefined) return t('noSnapshot');
    return count === 1 ? t('singleRecord') : t('records', {count});
  }

  function expanded(event, details = false) {
    const parts = [describe(event)];
    if (event.type === 'reply' || event.type === 'settle') parts.push(snapshot(event));
    if (details && typeof event.id === 'string') parts.push(t('id', {id:event.id}));
    if (details && typeof event.version === 'string') parts.push(t('version', {version:event.version}));
    if (details && event.ids?.length) parts.push(event.ids.join(', '));
    return parts.join(' · ');
  }

  function percent(at) {
    return duration ? (at / duration) * 100 : 0;
  }

  function position(element, at) {
    element.style.setProperty('--at', percent(at) + '%');
    return element;
  }

  function label(event, level, name) {
    const item = node('span', 'track-label ' + level);
    item.append(node('strong', '', name || describe(event)), node('span', '', stamp(event.at)));
    return position(item, event.at);
  }

  function markers(events) {
    const marks = node('div', 'markers');
    const unique = new Map();
    for (const event of events) {
      const key = event.at + '/' + event.type;
      unique.set(key, event);
    }
    for (const event of unique.values()) {
      const mark = node('i', 'point ' + event.type);
      mark.title = t('at', {title:describe(event), time:stamp(event.at)});
      marks.append(position(mark, event.at));
    }
    marks.setAttribute('aria-hidden', 'true');
    return marks;
  }

  function highlights(events, scenario) {
    const writes = events.filter(item => item.type === 'commit');
    if (scenario === 'approval') {
      return {top:events.find(item => item.type === 'approve'), base:writes[0]};
    }
    if (scenario === 'retry') {
      const attempts = events.filter(item => item.type === 'attempt');
      const other = writes.find(item => item.id !== writes[0].id);
      if (other) {
        return {top:writes[0], base:other, upper:t('firstWrite'),
          lower:t(other === writes[1] ? 'secondWrite' : 'anotherID')};
      }
      if (attempts.length > 1 && writes.length === 1) {
        return {top:attempts.at(-1), base:writes[0], upper:t('retryAttempt'), lower:t('onlyWrite')};
      }
    }
    return {top:events.find(item => item.type === 'reply'), base:writes[0]};
  }

  // Imported runs have no scenario tag. Keep the relevant event in view after redaction.
  function focusForImport() {
    const runs = sides.map(side => pair[side]);
    const run = runs.find(item => item.status === 'fail') ??
      runs.find(item => item.status === 'unknown') ?? pair.before;
    const failed = code => run.checks.some(item => item.code === code && item.status === 'fail');
    const writes = run.events.filter(item => item.type === 'commit');
    const approval = run.events.findIndex(item => item.type === 'approve');
    if (failed('approval') && writes.length && run.events.indexOf(writes[0]) < approval) {
      return {run, scenario:'approval'};
    }
    if (failed('repeat') && new Set(writes.map(item => item.id)).size > 1) {
      return {run, scenario:'retry'};
    }
    return {run, scenario:'own'};
  }

  function track(result, scenario) {
    const {events} = result;
    const body = node('div', 'track-body');
    const line = node('div', 'line');
    const {top,base,upper,lower} = highlights(events,scenario);
    if (top) body.append(label(top, 'above', upper));
    if (base) body.append(label(base, 'below', lower));
    if (top && base && top.at !== base.at) {
      const first = Math.min(top.at, base.at);
      const gap = position(node('span', 'interval'), first);
      gap.style.width = percent(Math.abs(base.at - top.at)) + '%';
      line.append(gap);
    }
    body.append(line, markers(events), node('i', 'playhead'));
    if (!events.length) body.append(node('p', 'empty-line', t('noEvents')));
    return body;
  }

  function lane(side, scenario) {
    const result = pair[side];
    const row = node('div', 'track');
    row.dataset.side = side;
    row.dataset.result = result.status;
    const lead = node('div', 'side');
    lead.append(node('h3', '', t(side)), badge(result.status));
    row.append(lead, track(result, scenario));
    return row;
  }

  function frame(side, at) {
    const step = node('div', 'step-label');
    const events = pair[side].events.filter(event => event.at === at);
    step.append(node('strong', '', t(side)));
    const descriptions = events.slice(0, 3).map(event => expanded(event));
    if (events.length > 3) descriptions.push(t('more', {count:events.length - 3}));
    const fallback = pair[side].events.length ? 'silent' : 'noEvents';
    step.append(node('span', '', descriptions.join(' / ') || t(fallback)));
    return step;
  }

  function seek(nextIndex) {
    index = Math.max(0, Math.min(frames.length - 1, nextIndex));
    const at = frames[index];
    const cursor = id('cursor');
    cursor.value = String(percent(at) * 100);
    cursor.setAttribute('aria-valuetext', frames.length ? stamp(at, true) : t('noEvents'));
    id('timeline').style.setProperty('--cursor', percent(at) + '%');
    id('previous').disabled = index === 0;
    id('next').disabled = index >= frames.length - 1;
    id('time').textContent = frames.length ? stamp(at) : '—';
    id('frame').replaceChildren(...sides.map(side => frame(side, at)));
  }

  function nearest(value) {
    return frames.reduce((best, at, n) =>
      Math.abs(at - value) < Math.abs(frames[best] - value) ? n : best, 0);
  }

  function sliderInput(event) {
    seek(nearest((event.target.valueAsNumber / 10000) * duration));
  }

  function sliderKey(event) {
    const targets = {
      ArrowRight: index + 1, ArrowUp: index + 1, PageUp: index + 5, End: frames.length - 1,
      ArrowLeft: index - 1, ArrowDown: index - 1, PageDown: index - 5, Home: 0
    };
    if (Object.hasOwn(targets, event.key)) {
      event.preventDefault();
      seek(targets[event.key]);
    }
  }

  function bind() {
    id('previous').addEventListener('click', () => seek(index - 1));
    id('next').addEventListener('click', () => seek(index + 1));
    id('cursor').max = '10000';
    id('cursor').addEventListener('input', sliderInput);
    id('cursor').addEventListener('keydown', sliderKey);
    id('timeline').addEventListener('click', event => {
      const plot = event.target.closest('.track-body');
      if (!plot) return;
      const bounds = plot.getBoundingClientRect();
      seek(nearest((event.clientX - bounds.left) / bounds.width * duration));
    });
    id('records').addEventListener('toggle', buildLog);
  }

  function checkCell(check, side) {
    const cell = node('td');
    const mobile = node('span', 'only-small', t(side));
    mobile.setAttribute('aria-hidden', 'true');
    cell.append(mobile, badge(check.status), node('p', '', check.message));
    return cell;
  }

  function checks() {
    const body = document.querySelector('#checks tbody');
    body.replaceChildren();
    for (const first of pair.before.checks) {
      const next = pair.after.checks.find(item => item.code === first.code);
      const row = node('tr');
      const column = node('th', '', t(first.code + 'Check'));
      column.scope = 'row';
      row.append(column, checkCell(first, 'before'), checkCell(next, 'after'));
      body.append(row);
    }
  }

  function log(side) {
    const column = node('div');
    const list = node('ol');
    column.append(node('h3', '', t(side)), list);
    const events = pair[side].events;
    if (events.length === 0) list.append(node('li', '', t('noEvents')));
    for (const event of events) {
      const item = node('li');
      item.append(node('span', 'when', stamp(event.at)), node('span', '', expanded(event, true)));
      list.append(item);
    }
    return column;
  }

  function buildLog() {
    const columns = id('records').open ? sides.map(log) : [];
    id('logs').replaceChildren(...columns);
  }

  function draw(report, selected, preserve, bySequence) {
    pair = report;
    sequence = bySequence;
    const {run, scenario} = selected === 'own' ? focusForImport() : {run:pair.before, scenario:selected};
    const portion = highlights(run.events, scenario);
    const primary = ['retry','approval'].includes(scenario) ? portion.base : portion.top;
    const focus = preserve ? frames[index] : primary?.at;
    const times = sides.flatMap(side => pair[side].events.map(event => event.at));
    frames = [...new Set(times)].sort((a,b) => a-b);
    duration = frames.at(-1) ?? 0;
    id('timeline').parentElement.classList.toggle('long-time', frames.some(at => stamp(at).length > 5));
    id('timeline').replaceChildren(...sides.map(side => lane(side, scenario)));
    id('cursor').disabled = frames.length < 2;
    id('count').textContent = t('logCount', {count:times.length});
    seek(nearest(focus ?? frames[0]));
    checks();
    buildLog();
  }

  globalThis.ReplayPlot = {bind, draw};
})();
