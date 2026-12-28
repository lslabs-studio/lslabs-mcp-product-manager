(() => {
  'use strict';

  const { get, make, tr, assertSize } = globalThis.tsoUI;

  function tools(list) {
    const body = list?.result ?? list;
    return Array.isArray(body) ? body : body?.tools;
  }

  function newInput(catalog) {
    const items = tools(catalog);
    if (!Array.isArray(items) || !items.length || items.length > 500 ||
      !items.every(item => typeof item?.name === 'string' && item.name.trim())) {
      throw new Error(tr('provideList'));
    }
    const input = { before: catalog, after: structuredClone(catalog), k: 1, cases: [] };
    assertSize(input);
    return input;
  }

  function queryCase(cases) {
    const query = get('query-text').value.trim();
    if (!query) {
      get('query-text').focus();
      throw new Error(tr('enterQuery'));
    }
    const tool = get('expected').value;
    const kind = get('direct').checked ? 'direct' : 'indirect';
    const ids = new Set(cases.map(task => task.id));
    let index = cases.length + 1;
    while (ids.has('q' + index)) index++;
    return {id: 'q' + index, query, expected: tool ? [tool] : [], group: tool ? kind : 'negative'};
  }

  function choices(input, active) {
    const items = [...tools(input.after), ...tools(input.before)];
    const names = [...new Set(items.map(tool => tool.name))];
    const options = names.map(name => {
      const option = make('option', '', name);
      option.value = name;
      return option;
    });
    const none = make('option', '', tr('noTarget'));
    none.value = '';
    get('expected').replaceChildren(...options, none);
    if (names.includes(active)) get('expected').value = active;
  }

  function questions(view, compare) {
    let input;

    function ask(catalog) {
      input = catalog ? newInput(catalog) : view.input;
      choices(input, catalog ? null : view.active);
      get('case-intro').textContent = tr(catalog ? 'first' : 'another');
      get('case-error').textContent = '';
      get('query-text').value = '';
      get('direct').checked = false;
      get('named').hidden = false;
      get('question').showModal();
    }

    get('add').onclick = () => ask();
    get('expected').onchange = () => { get('named').hidden = !get('expected').value; };
    get('add-case').onclick = () => {
      try {
        const task = queryCase(input.cases);
        const next = { ...input, cases: [...input.cases, task] };
        compare(next, 'custom', true, task);
        get('question').close();
        if (get('imports').open) get('imports').close();
        get('queries').querySelector('[aria-pressed=true]')?.focus();
      } catch (error) {
        get('case-error').textContent = error.message;
      }
    };
    return ask;
  }

  Object.assign(globalThis.tsoUI, {tools, questions});
})();
