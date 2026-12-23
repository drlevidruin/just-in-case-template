/* The kit maker: choose a folder, paste from a chat or fill it in, then check, print and lock. Nothing leaves this computer. */
(function (J) {
  'use strict';
  var doc = document;
  function $(id) { return doc.getElementById(id); }
  var esc = J.esc;
  var own = function (o, k) { return Object.prototype.hasOwnProperty.call(o, k); };
  var wide = window.matchMedia('(min-width: 960px)');
  var kit = null;          // what is being checked, printed and locked
  var words = null;        // the six words, only until the locked file is made
  var made = null;         // { blob, name } of the last locked file
  var run = 0;             // goes up when the kit changes, so slow work for the old one is dropped
  var printed = {};        // the binders of this kit that have been printed
  var MAX_TEXT = 5 * 1024 * 1024;
  var LEFT = 'leave out';
  var LOOKS_LEFT = /^leave[ -]?(?:it |this )?out\.?$/i;

  var phone = /iPhone|iPad|iPod|Android/.test(navigator.userAgent) ||
    (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
  var canPick = 'webkitdirectory' in $('picker') && !phone;

  // A phone cannot hand over a folder, so the other two ways are the way in there.
  if (!canPick) {
    $('drop').querySelector('.folder-way').hidden = true;
    $('drop').querySelector('.ways').classList.add('two');
  }

  function plural(n, one) { return n + ' ' + one + (n === 1 ? '' : 's'); }
  function upper(s) { return s.charAt(0).toUpperCase() + s.slice(1); }

  // ── The answers, typed or pasted. Kept only while the page is open. ──

  var answers = {};        // { life: { values, todo, unplaced, added, came, dirty, rev } }
  var last = null;         // the binder last pasted into or filled in

  function store(key) {
    return answers[key] || (answers[key] = { values: {}, todo: [], unplaced: [], added: {}, came: {}, dirty: false, rev: 0 });
  }
  function changed(key) {
    var a = store(key);
    a.dirty = true;
    a.rev++;
  }

  function isEmpty(v) {
    if (Array.isArray(v)) return v.every(isEmpty);
    return v === undefined || v === null || !String(v).replace(/[|\s]+/g, '');
  }

  /* The answers as the engine takes them: nothing empty in them. */
  function pruned(key) {
    var a = store(key), values = {};
    Object.keys(a.values).forEach(function (name) {
      var v = a.values[name];
      if (isEmpty(v)) return;
      values[name] = Array.isArray(v) ? v.filter(function (x) { return !isEmpty(x); }) : v;
    });
    return { binder: key, values: values, todo: a.todo, unplaced: a.unplaced };
  }

  function typed(key) { return Object.keys(pruned(key).values).length > 0 || store(key).todo.length > 0; }

  var titles = {};
  /* The pages of one blank binder, in reading order: { slug, title, pattern }. */
  function pagesOf(key) {
    if (titles[key]) return titles[key];
    var texts = J.BLANKS[key], out = [];
    J.parseContents(texts['contents.md']).groups.forEach(function (g) {
      g.items.forEach(function (item) {
        if (!own(texts, item.file)) return;
        var title = J.parsePage(texts[item.file]).title.replace(/[*`]/g, '');
        var whole = /^\[([^\[\]]+)\]$/.exec(title);
        out.push({ slug: J.slug(item.file), file: item.file, pattern: !!whole, title: whole ? J.standIn(whole[1]) : title.replace(/[\[\]]/g, '') });
      });
    });
    return (titles[key] = out);
  }

  function copiesOf(key, page) {
    var a = store(key), list = (a.added[page] || []).slice(), at = new RegExp('^' + page + ':([a-z0-9-]+)(?=\\.|$)');
    Object.keys(a.values).forEach(function (name) {
      var m = at.exec(name);
      if (m && list.indexOf(m[1]) < 0 && (!isEmpty(a.values[name]))) list.push(m[1]);
    });
    return list;
  }

  function newCopy(key, page) {
    var a = store(key), word = page.split('-')[0], n = 1;
    while (copiesOf(key, page).indexOf(word + '-' + n) >= 0) n++;
    (a.added[page] = a.added[page] || []).push(word + '-' + n);
    return word + '-' + n;
  }

  /* A chat or a saved file may name a project page with no name of a copy. The screen shows copies only,
     so it becomes a copy of its own, or fills the gaps of the first one. */
  function settle(key) {
    var a = store(key);
    pagesOf(key).forEach(function (p) {
      if (!p.pattern) return;
      var loose = Object.keys(a.values).filter(function (n) { return n.indexOf(p.slug + '.') === 0 && !isEmpty(a.values[n]); });
      if (!loose.length) return;
      var copy = copiesOf(key, p.slug)[0] || newCopy(key, p.slug);
      var clash = loose.some(function (n) { return !isEmpty(a.values[p.slug + ':' + copy + n.slice(p.slug.length)]); });
      if (clash) copy = newCopy(key, p.slug);
      loose.forEach(function (n) {
        var to = p.slug + ':' + copy + n.slice(p.slug.length);
        a.values[to] = a.values[n];
        if (a.came[n]) a.came[to] = true;
        delete a.values[n];
        delete a.came[n];
      });
    });
  }

  function placesOf(key) {
    var a = store(key), seen = {};
    Object.keys(a.values).forEach(function (n) { if (!isEmpty(a.values[n])) seen[n] = a.values[n]; });
    pagesOf(key).forEach(function (p) {
      if (p.pattern) (a.added[p.slug] || []).forEach(function (c) { seen[p.slug + ':' + c] = seen[p.slug + ':' + c] || ''; });
    });
    var all = J.places(J.BLANKS[key], { values: seen });
    var pages = {};
    pagesOf(key).forEach(function (p) { pages[p.slug] = p; });
    /* A project page with no project yet asks nothing. Some places are written on the day, or fill
       themselves; one of those shows only when something is in it. */
    return all.filter(function (x) {
      return pages[x.page] && !(x.pattern && !x.copy) && (J.UNLISTED.indexOf(x.name) < 0 || !isEmpty(a.values[x.name]));
    });
  }

  /* A chat may name a place of its own on a known page. It prints under "Also" at the end of that page. */
  function alsoOf(key) {
    var a = store(key), known = {}, pages = {};
    pagesOf(key).forEach(function (p) { pages[p.slug] = p; });
    J.places(J.BLANKS[key], { values: a.values }).concat(J.places(J.BLANKS[key])).forEach(function (x) { known[x.name] = true; });
    return Object.keys(a.values).filter(function (name) {
      var page = name.split('.')[0].split(':')[0];
      /* A page's own name carries "leave out", or words for that page. */
      return own(pages, page) && !own(known, name) && !isEmpty(a.values[name]) && !left(key, name);
    }).map(function (name) {
      var parts = name.split('.'), head = parts[0].split(':');
      var label = parts.slice(1).filter(function (p) { return !/^new(-\d+)?$/.test(p); }).join(', ').replace(/-/g, ' ');
      return { name: name, page: head[0], copy: head[1], title: pages[head[0]].title, heading: 'Also',
        label: label || 'also', hint: '', columns: [''], kind: 'cell', shared: false, at: [] };
    });
  }

  function left(key, name) {
    var v = store(key).values[name];
    return typeof v === 'string' && LOOKS_LEFT.test(v.trim());
  }
  function gone(key, x) {
    if (x.shared) return false;
    return left(key, x.page) || (!!x.copy && left(key, x.page + ':' + x.copy));
  }
  function isOut(key, x) { return gone(key, x) || left(key, x.name); }
  function empty(key, x) { return !isOut(key, x) && isEmpty(store(key).values[x.name]); }

  /* The answers as the pages take them: a project that was added and not yet written in has its page too. */
  function forFill(key) {
    var given = pruned(key), a = store(key);
    Object.keys(a.added).forEach(function (page) {
      a.added[page].forEach(function (copy) {
        var name = page + ':' + copy;
        var has = Object.keys(given.values).some(function (n) { return n === name || n.indexOf(name + '.') === 0; });
        if (!has) given.values[name] = '';
      });
    });
    return given;
  }

  /* The filled pages, and how many places are still empty on each. */
  function build(key) {
    var out = J.fill(J.BLANKS[key], forFill(key));
    var checked = J.checkBinder(out), counts = {}, total = 0;
    /* The same places the screen counts, and no others. */
    placesOf(key).forEach(function (x) {
      var slug = x.page, n = empty(key, x) ? 1 : 0;
      if (x.copy) slug = own(out, x.copy + '.md') && !own(J.BLANKS[key], x.copy + '.md') ? x.copy : x.page + '-' + x.copy;
      counts[slug] = (counts[slug] || 0) + n;
      total += n;
    });
    return { checked: checked, counts: counts, total: total };
  }

  // ── 1. A folder ──

  async function load(list, label) {
    var mine = ++run;
    $(errorSpot()).textContent = '';
    var found = J.organize(list);
    if (found.error) return fail(found.error);
    var binders = {}, fileSecrets = [];
    try {
      for (var i = 0; i < J.BINDERS.length; i++) {
        var key = J.BINDERS[i], b = found.binders[key];
        if (!b) continue;
        var texts = {};
        var names = Object.keys(b.texts);
        for (var n = 0; n < names.length; n++) texts[names[n]] = await b.texts[names[n]].text();
        binders[key] = J.checkBinder(texts);
      }
      for (var f = 0; f < found.files.length; f++) {
        var one = found.files[f];
        if (!/\.(txt|md|markdown|csv)$/i.test(one.name) || one.file.size > MAX_TEXT) continue;
        J.findFileSecrets(one.name, await one.file.text()).forEach(function (s) {
          fileSecrets.push({ name: one.name, line: s.line, kind: s.kind });
        });
      }
    } catch (e) {
      return fail('That folder could not be read.');
    }
    if (mine !== run) return;
    var keys = Object.keys(binders);
    if (!keys.some(function (k) { return binders[k].pages.length; })) return fail('The contents.md file lists no pages that are there.');
    var first = String(list[0] && list[0].path || '').replace(/^\/+/, '').split('/')[0];
    show({ binders: binders, files: found.files, fileSecrets: fileSecrets, left: found.left }, label || first || 'Folder');
    if (location.hash) history.replaceState(null, '', location.pathname + location.search);
    route();
  }

  function show(next, name) {
    kit = next;
    words = null; made = null; printed = {};
    var mine = !!kit.answers;
    $('folder-error').textContent = '';
    $('steps').classList.remove('empty');
    $('folder-card').classList.add('loaded');
    $('source').hidden = false;
    $('source').textContent = name;
    $('choose').textContent = mine ? 'Choose folder' : 'Choose another';
    $('choose').classList.remove('primary');
    $('to-fill').textContent = 'Change answers';
    $('to-fill').classList.remove('primary');
    $('to-fill').parentNode.hidden = !mine;
    $('to-paste').parentNode.hidden = !mine;
    ['check-card', 'print-card', 'lock-card'].forEach(function (id) { $(id).hidden = false; });
    showCheck();
    showPrint();
    showPick();
  }

  /* The message line of the screen that is showing. */
  function errorSpot() {
    return /^#\/paste/.test(location.hash) ? 'paste-error' : /^#\/fill/.test(location.hash) ? 'fill-error' : 'folder-error';
  }
  function fail(message) { $(errorSpot()).textContent = message; }

  /* The kit made from the answers, built again only when they have changed. */
  function fromAnswers() {
    var keys = J.BINDERS.filter(function (k) { return answers[k] && (typed(k) || k === last); });
    if (!keys.length) return false;
    var stamp = keys.map(function (k) { return k + answers[k].rev; }).join(' ');
    if (kit && kit.answers === stamp) return true;
    var binders = {}, counts = {}, total = {};
    keys.forEach(function (k) {
      var one = build(k);
      binders[k] = one.checked;
      counts[k] = one.counts;
      total[k] = one.total;
    });
    run++;
    show({ binders: binders, files: [], fileSecrets: [], left: [], answers: stamp, counts: counts, total: total }, 'Your answers');
    return true;
  }

  $('choose').addEventListener('click', function () { $('picker').click(); });
  $('picker').addEventListener('change', function () {
    var list = Array.prototype.map.call(this.files, function (f) { return { path: f.webkitRelativePath || f.name, file: f }; });
    if (list.length) load(list);
    this.value = '';
  });

  // Chrome and Edge give folder handles; Firefox and Safari give entries.
  async function walkHandle(handle, path, out) {
    if (handle.name[0] === '.' || handle.name === 'node_modules') return;
    if (handle.kind === 'file') { out.push({ path: path + handle.name, file: await handle.getFile() }); return; }
    for await (var child of handle.values()) await walkHandle(child, path + handle.name + '/', out);
  }
  async function walkEntry(entry, out) {
    if (entry.name[0] === '.' || entry.name === 'node_modules') return;
    if (entry.isFile) {
      var file = await new Promise(function (ok, no) { entry.file(ok, no); });
      out.push({ path: entry.fullPath, file: file });
      return;
    }
    var reader = entry.createReader(), batch;
    do {
      batch = await new Promise(function (ok, no) { reader.readEntries(ok, no); });
      for (var i = 0; i < batch.length; i++) await walkEntry(batch[i], out);
    } while (batch.length);
  }
  // One text file of saved answers, chosen or dropped.
  async function readText(file) {
    var here = errorSpot();
    $(here).textContent = '';
    if (/\.(docx?|pages|odt|rtf)$/i.test(file.name)) { $(here).textContent = J.WORD_FILE; return; }
    var text = '';
    try { if (file.size <= MAX_TEXT) text = await file.text(); } catch (e) { text = ''; }
    if (!/=/.test(text)) { $(here).textContent = 'No answers are in that file.'; return; }
    var clean = !J.BINDERS.some(function (k) { return answers[k] && answers[k].dirty; });
    goPaste();
    add(text, 'No answers are in that file.', clean, null, true);
  }

  async function dropped(data) {
    // Everything must be asked for before the first wait, while the drop is still live.
    var items = Array.prototype.filter.call(data.items || [], function (i) { return i.kind === 'file'; });
    var only = data.files && data.files.length === 1 && /\.(txt|docx?|pages|odt|rtf)$/i.test(data.files[0].name) && data.files[0];
    var folder = items[0] && items[0].webkitGetAsEntry && items[0].webkitGetAsEntry();
    if (only && !(folder && folder.isDirectory)) return readText(only);
    var handles = items.map(function (i) { return i.getAsFileSystemHandle ? i.getAsFileSystemHandle().catch(function () { return null; }) : null; });
    var entries = items.map(function (i) { return i.webkitGetAsEntry ? i.webkitGetAsEntry() : null; });
    var out = [];
    try {
      var got = await Promise.all(handles);
      for (var n = 0; n < items.length; n++) {
        if (got[n]) await walkHandle(got[n], '', out);
        else if (entries[n]) await walkEntry(entries[n], out);
      }
    } catch (e) { out = []; }
    if (!out.length) return fail('The drop did not work here. Use Choose folder.');
    history.replaceState(null, '', location.pathname + location.search);
    route();
    load(out);
  }

  if (canPick) {
    var holdsFiles = function (e) { return e.dataTransfer && Array.prototype.indexOf.call(e.dataTransfer.types, 'Files') >= 0; };
    doc.addEventListener('dragover', function (e) { if (!holdsFiles(e)) return; e.preventDefault(); $('drop').classList.add('over'); });
    doc.addEventListener('dragleave', function (e) { if (!e.relatedTarget) $('drop').classList.remove('over'); });
    doc.addEventListener('drop', function (e) {
      if (!holdsFiles(e)) return;
      e.preventDefault();
      $('drop').classList.remove('over');
      if (e.dataTransfer && !doc.body.classList.contains('view-print')) dropped(e.dataTransfer);
    });
  }

  $('open-saved').addEventListener('click', function () { $('saved-picker').click(); });
  $('saved-picker').addEventListener('change', function () {
    if (this.files[0]) readText(this.files[0]);
    this.value = '';
  });

  // ── Addresses ──

  function go(hash) {
    if (location.hash === hash) route();
    else location.hash = hash;
  }

  // ── Paste from a chat ──

  var pushed = false;   // true when Back would leave the paste screen for the one before
  var waiting = null;   // pasted text whose binder cannot be told
  var wasCut = false;
  function goPaste() {
    if (location.hash === '#/paste') return;
    pushed = true;
    go('#/paste');
  }
  function leavePaste() {
    if (pushed) { pushed = false; history.back(); return; }
    history.replaceState(null, '', location.pathname + location.search);
    route();
  }

  function cameCount() {
    return J.BINDERS.reduce(function (sum, k) {
      var a = answers[k];
      if (!a) return sum;
      return sum + Object.keys(a.came).reduce(function (n, name) {
        var v = a.values[name];
        return n + (isEmpty(v) ? 0 : Array.isArray(v) ? v.length : 1);
      }, 0);
    }, 0);
  }

  function all(field) {
    return J.BINDERS.reduce(function (out, k) { return out.concat(answers[k] ? answers[k][field] : []); }, []);
  }

  function group(title, items) {
    if (!items.length) return '';
    return '<div class="came-group"><h3>' + title + '</h3><ul>' + items.map(function (x) { return '<li>' + esc(x) + '</li>'; }).join('') + '</ul></div>';
  }

  function showCame() {
    var count = cameCount();
    var lost = all('unplaced').map(function (u) { return u.name + ' = ' + u.value; });
    var todo = all('todo');
    var some = J.BINDERS.some(function (k) { return answers[k] && typed(k); });
    $('came').hidden = !some && !lost.length && !waiting && !wasCut;
    $('came-title').textContent = waiting ? 'Life or Work?' : plural(count, 'answer') + ' came in';
    var html = wasCut ? '<div class="warn" role="status"><p>The end did not come in. Paste the rest.</p></div>' : '';
    if (waiting) {
      html += '<div class="came-group binder-ask"><button type="button" class="btn" data-binder="life">Life</button>' +
        '<button type="button" class="btn" data-binder="work">Work</button></div>';
    }
    var also = J.BINDERS.reduce(function (out, k) {
      return out.concat(answers[k] ? alsoOf(k).map(function (x) { return x.title + ': ' + upper(x.label) + ', ' + [].concat(answers[k].values[x.name]).join(', '); }) : []);
    }, []);
    html += group('Added at the bottom of a page', also) + group('No place found', lost) + group('To do', todo);
    $('came-list').innerHTML = html;
    $('next').hidden = !some || !!waiting;
  }

  function merge(key, got, saved) {
    var a = store(key);
    /* A saved file opens on everything it holds, not only on what is still empty. */
    a.opened = !!saved;
    Object.keys(got.values).forEach(function (name) {
      var v = got.values[name];
      if (Array.isArray(v)) {
        var have = isEmpty(a.values[name]) ? [] : [].concat(a.values[name]);
        v.forEach(function (entry) {
          if (have.indexOf(entry) >= 0) return;
          /* The line a cut paste broke off comes again, whole. */
          var half = wasCut ? have.findIndex(function (h) { return h && entry.indexOf(h) === 0; }) : -1;
          if (half >= 0) have[half] = entry;
          else have.push(entry);
        });
        a.values[name] = have.filter(function (x) { return !isEmpty(x); });
      } else a.values[name] = v;
      a.came[name] = true;
    });
    got.todo.forEach(function (t) { if (a.todo.indexOf(t) < 0) a.todo.push(t); });
    got.unplaced.forEach(function (u) {
      if (!a.unplaced.some(function (x) { return x.name === u.name && x.value === u.value; })) a.unplaced.push(u);
    });
    changed(key);
    settle(key);
    last = key;
  }

  function add(text, none, clean, chosen, saved) {
    $('paste-error').textContent = '';
    if (!text.trim()) { $('paste-error').textContent = none; return; }
    var got = null;
    /* The second half of a long answer has no first line, so it goes where the first half went. */
    if (chosen) got = J.readAnswers(text, J.BLANKS[chosen]);
    else if (last && !/JUST\s+IN\s+CASE\s+ANSWERS/i.test(text)) {
      got = J.readAnswers(text, J.BLANKS[last]);
      if (!Object.keys(got.values).length && !got.todo.length) got = null;
    }
    if (!got) got = J.readAnswers(text);
    var key = chosen || got.binder || last;
    var found = Object.keys(got.values).length + got.todo.length + got.unplaced.length;
    if (!found) { $('paste-error').textContent = none; return; }
    waiting = null;
    if (!key) waiting = { text: text, clean: clean, saved: saved };
    else {
      merge(key, got, saved);
      if (clean) J.BINDERS.forEach(function (k) { if (answers[k]) answers[k].dirty = false; });
    }
    wasCut = got.cut;
    $('pasted').value = '';
    showCame();
    if (!wide.matches) $('came').scrollIntoView();
  }

  $('to-paste').addEventListener('click', goPaste);
  $('paste-back').addEventListener('click', leavePaste);
  $('add').addEventListener('click', function () {
    add($('pasted').value, $('pasted').value.trim() ? 'No answers are in that text.' : 'Paste the answers first.');
  });
  $('came-list').addEventListener('click', function (e) {
    var key = e.target.getAttribute('data-binder');
    if (key && waiting) add(waiting.text, 'No answers are in that text.', waiting.clean, key, waiting.saved);
  });
  $('next').addEventListener('click', function () {
    var key = last || J.BINDERS.filter(function (k) { return answers[k]; })[0];
    if (!key) return;
    pushed = false;
    if (!store(key).opened) startRest(key);
    else {
      if (rest) delete rest[key];
      showAll = true;
    }
    go('#/fill/' + key + '/' + firstPage(key));
  });

  // ── Fill it in ──

  var rest = null;          // after a paste: the names that were empty, per binder
  var showAll = true;
  var at = { key: null, slug: null };
  var shown = [];           // the places on the page that is showing

  function startRest(key) {
    var names = {};
    placesOf(key).forEach(function (x) { if (empty(key, x)) names[x.name] = true; });
    rest = rest || {};
    rest[key] = names;
    showAll = !Object.keys(names).length;
  }
  function inRest(x) {
    /* A box that looks like a secret is never out of sight. */
    if (showAll || !rest || !rest[at.key] || secretOf(at.key, x)) return true;
    /* A project added since the paste is all new. */
    return rest[at.key][x.name] || (!!x.copy && (store(at.key).added[x.page] || []).indexOf(x.copy) >= 0);
  }

  function pageList(key, places) {
    var list = places || placesOf(key);
    return pagesOf(key).map(function (p, i) {
      var mine = list.filter(function (x) { return x.page === p.slug; });
      var open = mine.filter(function (x) { return empty(key, x); }).length;
      var wanted = showAll || !rest || !rest[key] || mine.some(function (x) { return rest[key][x.name]; }) ||
        (p.pattern && !copiesOf(key, p.slug).length) || p.slug === at.slug;
      var state = open ? open + ' empty' : left(key, p.slug) ? 'Left out' : mine.length ? 'Filled' : '';
      return { slug: p.slug, title: p.title, pattern: p.pattern, n: i + 1, state: state, ok: !open, wanted: wanted };
    }).filter(function (p) { return p.wanted; });
  }
  function firstPage(key) {
    var was = at.slug;
    at.slug = null;
    var list = pageList(key);
    at.slug = was;
    var first = list.filter(function (p) { return !p.ok; })[0] || list[0];
    return first.slug;
  }

  function status() {
    var places = placesOf(at.key);
    var open = places.filter(function (x) { return empty(at.key, x); }).length;
    $('filled').textContent = open ? open + ' empty' : 'Filled';
    var list = pageList(at.key, places), href = '#/fill/' + at.key + '/';
    $('page-list').innerHTML = '<ol>' + list.map(function (p) {
      return '<li><a href="' + href + p.slug + '"' + (p.slug === at.slug ? ' aria-current="page"' : '') + '><span class="i">' + p.n +
        '</span><span class="t">' + esc(p.title) + '</span><span class="state' + (p.ok ? ' ok' : '') + '">' + p.state + '</span></a></li>';
    }).join('') + '</ol>';
    $('page-select').innerHTML = list.map(function (p) {
      return '<option value="' + p.slug + '"' + (p.slug === at.slug ? ' selected' : '') + '>' + p.n + '. ' + esc(p.title) +
        (p.state ? ' (' + p.state.replace(' empty', '') + ')' : '') + '</option>';
    }).join('');
    var i = list.map(function (p) { return p.slug; }).indexOf(at.slug);
    $('page-back').disabled = i <= 0;
    $('page-next').textContent = i >= list.length - 1 ? 'Check and print' : 'Next page';
    saveState();
  }

  function saveState() {
    var a = store(at.key), line = $('save-state');
    line.textContent = a.dirty ? 'Not saved' : a.saved ? savedLine(a) : '';
    line.classList.toggle('ok', !a.dirty);
  }

  function savedLine(a) {
    return 'Saved ' + a.savedName + ', usually to Downloads. Not locked: anyone can read it.';
  }

  /* Before a name is typed the pages speak to the person: "Your phone", not "Your name's phone". */
  function toYou(text) {
    var out = text.replace(/^(.+?) of your name\b/i, function (all, what) { return 'Your ' + what.charAt(0).toLowerCase() + what.slice(1); })
      .replace(/your name['\u2019]s\b/gi, 'your').replace(/your name (uses|is|has)\b/gi, function (all, verb) {
        return 'you ' + { uses: 'use', is: 'are', has: 'have' }[verb.toLowerCase()];
      }).replace(/\byour name\b/gi, 'you');
    return out === text ? text : upperIf(text, out);
  }
  function upperIf(was, now) { return was.charAt(0) === was.charAt(0).toUpperCase() ? upper(now) : now; }

  function you(text) {
    var v = store(at.key).values['your-name'];
    if (isEmpty(v)) return toYou(text);
    var name = String(v).split(',')[0].trim();
    return text.replace(/\byour name\b/gi, function () { return name; });
  }

  var boxes = 0;
  /* One box and, when it looks like a secret, the warning. An empty label means one is written beside it already. */
  function box(x, id, label, value, hint, c, e, said) {
    var kind = J.boxSecret(said, value);
    return '<div class="one">' + (label ? '<label class="label" for="' + id + '">' + esc(label) + '</label>' : '') +
      '<textarea class="field" id="' + id + '" rows="1" autocomplete="off" data-n="' + esc(x.name) + '" data-c="' + c + '" data-e="' + e + '" data-said="' + esc(said) + '"' +
      (hint ? ' placeholder="' + esc(hint) + '"' : '') + '>' + esc(value) + '</textarea>' +
      '<p class="secret" role="status">' + (kind ? 'Looks like a secret: ' + kind : '') + '</p></div>';
  }

  /* The names of the boxes in one row. A table with no headings takes them from the words under its lines. */
  function columnNames(x, name) {
    var hints = x.hint.split(', ');
    return x.columns.map(function (c, i) { return c || upper(hints[i] || name + ' ' + (i + 1)); });
  }
  function split(value, n) {
    var parts = isEmpty(value) ? [] : String(value).split('|').map(function (p) { return p.trim(); });
    if (parts.length > n) parts = parts.slice(0, n - 1).concat(parts.slice(n - 1).filter(Boolean).join(', '));
    while (parts.length < n) parts.push('');
    return parts;
  }

  function canLeave(x) {
    if (own(J.SOLO, x.name)) return true;
    if (x.shared) return false;
    if (x.kind !== 'blank') return true;
    /* A blank can be left out when it stands in a step, a list or a table, which then goes. */
    return x.at.some(function (where) {
      var part = where.split(':'), line = J.BLANKS[at.key][part[0]].split('\n')[Number(part[1])];
      return part[2] !== '-' || /^\s*([-*+]|\d+[.)])\s/.test(line);
    });
  }

  function leaveButton(name, label, words, hidden) {
    words = words || 'Leave out';
    return '<button type="button" class="drop-out" data-leave="' + esc(name) + '" aria-label="' + esc(words + ': ' + label) + '"' +
      (hidden ? ' hidden' : '') + '>' + words + '</button>';
  }
  function leftLine(name, label) {
    return '<div class="left-out"><span>Left out</span><button type="button" class="btn" data-back="' + esc(name) + '" aria-label="' +
      esc('Bring it back: ' + label) + '">Bring it back</button></div>';
  }

  function labelOf(x, before) {
    if (x.name === 'your-name') return 'Your name';
    if (x.label === 'phone' && before) return 'Phone: ' + you(before.label);
    return upper(you(x.label || x.heading || 'Also'));
  }
  /* The words beside one box, which the secret warning reads with it. */
  function saidBeside(x, label, name) {
    return label + ' ' + name + ' ' + x.hint;
  }

  /* Whether anything typed in a place looks like a secret, and which kind. */
  function secretOf(key, x) {
    var value = store(key).values[x.name];
    if (isEmpty(value) || left(key, x.name)) return '';
    var label = labelOf(x), several = x.kind === 'new' || x.columns.length > 1, kind = '';
    var names = several ? columnNames(x, label) : [x.columns[0] || ''];
    [].concat(value).forEach(function (entry) {
      (several ? split(entry, names.length) : [String(entry)]).forEach(function (part, c) {
        kind = kind || J.boxSecret(saidBeside(x, label, names[c]), part);
      });
    });
    return kind;
  }

  function placeHtml(x, before) {
    var value = store(at.key).values[x.name];
    if (x.kind !== 'new' && Array.isArray(value)) value = value.join(', ');
    var label = labelOf(x, before);
    var out = left(at.key, x.name);
    var rows = x.kind === 'new', several = rows || x.columns.length > 1;
    /* One press must not take away rows somebody wrote, so it is offered only while they are all empty. */
    var leave = !out && canLeave(x) ? leaveButton(x.name, label, rows ? 'Leave out these rows' : '', rows && !isEmpty(value)) : '';
    var has = leave ? (rows ? ' has-rows' : ' has-out') : '';
    if (!several) {
      var id = 'box' + (++boxes);
      var hint = x.kind === 'blank' ? '' : x.hint || (x.columns[0] !== label ? x.columns[0] : '');
      if (x.printed && x.printed[0]) hint = x.printed[0];
      var name = out ? '<span class="name">' + esc(label) + '</span>' : '<label class="name" for="' + id + '">' + esc(label) + '</label>';
      return '<div class="place' + has + '"><div class="place-top">' + name + '</div>' + (out ? leftLine(x.name, label) :
        box(x, id, '', isEmpty(value) ? '' : String(value), hint, -1, -1, saidBeside(x, label, x.columns[0] || ''))) + leave + '</div>';
    }
    /* A table's empty rows are often named for the heading just above, which is then not written twice. */
    var twice = rows && x.heading && label === upper(you(x.heading));
    var head = twice ? '' : '<div class="place-top"><span class="name">' + esc(label) + '</span></div>';
    if (out) return '<div class="place wide">' + head + leftLine(x.name, label) + '</div>';
    var names = columnNames(x, label);
    var list = rows ? (value === undefined || !value.length ? [''] : [].concat(value)) : [value];
    var sets = list.map(function (entry, e) {
      var parts = split(entry, names.length);
      var legend = rows ? label + ', row ' + (e + 1) : label;
      return '<fieldset class="entry"><legend class="sr">' + esc(legend) + '</legend><div class="cols">' + names.map(function (n, c) {
        var printed = x.printed && x.printed[c] || '';
        return box(x, 'box' + (++boxes), you(n), parts[c], printed, c, rows ? e : -1, saidBeside(x, label, n));
      }).join('') + '</div></fieldset>';
    }).join('');
    return '<div class="place wide' + (twice ? '' : has) + '">' + head + sets +
      (rows ? '<div class="row-end"><button type="button" class="btn" data-row="' + esc(x.name) + '" aria-label="' + esc('Add a row: ' + label) + '">Add a row</button>' +
        (twice ? leave : '') + '</div>' : '') + (twice ? '' : leave) + '</div>';
  }

  function sections(list) {
    var html = '', heading = null, open = false, before = null;
    list.forEach(function (x) {
      if (x.heading !== heading) {
        if (open) html += '</div>';
        heading = x.heading;
        if (heading) html += '<h4>' + esc(upper(you(heading))) + '</h4>';
        html += '<div class="places">';
        open = true;
      }
      html += placeHtml(x, before);
      before = x;
    });
    return html + (open ? '</div>' : '');
  }

  function drawPage() {
    var key = at.key, p = pagesOf(key).filter(function (x) { return x.slug === at.slug; })[0];
    var places = placesOf(key);
    shown = places.filter(function (x) { return x.page === p.slug; });
    var out = left(key, p.slug);
    var also = alsoOf(key).filter(function (x) { return x.page === p.slug; });
    /* At the top on a wide screen, at the foot on a phone. */
    var print = function (where) {
      return out ? '' : '<button type="button" class="btn ' + where + '" data-print-page="' + p.slug + '">Print this page</button>';
    };
    var head = '<div class="page-head"><h3 tabindex="-1">' + esc(p.title) + '</h3><div class="page-tools">' + print('print-top') + '</div></div>';
    var body = '';
    if (out) {
      body = '<div class="places"><div class="place wide">' + leftLine(p.slug, p.title) + '</div></div>';
      var kept = shown.filter(function (x) { return x.shared && inRest(x); });
      body += sections(kept);
    } else if (p.pattern) {
      var word = p.title.replace(/^An? /, '');
      body = copiesOf(key, p.slug).map(function (copy, i) {
        var name = p.slug + ':' + copy;
        var list = shown.filter(function (x) { return x.copy === copy && inRest(x); });
        var titled = shown.filter(function (x) { return x.copy === copy && x.kind === 'blank' && /^name of /i.test(x.label); })[0];
        var v = titled && store(key).values[titled.name];
        var title = isEmpty(v) ? upper(word) + ' ' + (i + 1) : String(v);
        list = list.concat(also.filter(function (x) { return x.copy === copy && showAll; }));
        return '<div class="copy" role="group" aria-label="' + esc(title) + '"><div class="copy-head"><h4>' + esc(title) + '</h4>' +
          (left(key, name) ? '' : leaveButton(name, title)) + '</div>' +
          (left(key, name) ? leftLine(name, title) : sections(list)) + '</div>';
      }).join('') + '<button type="button" class="btn primary add" data-copy="' + p.slug + '">Add ' + esc(p.title.charAt(0).toLowerCase() + p.title.slice(1)) + '</button>';
    } else {
      body = sections(shown.filter(inRest).concat(showAll ? also : []));
    }
    if (!out) body += '<div class="page-end">' + print('print-foot') + '<button type="button" class="drop-out" data-leave="' + p.slug + '">Leave this page out</button></div>';
    $('page').innerHTML = head + '<div class="page-body">' + body + '</div>';
    grow();
  }

  function grow() {
    Array.prototype.forEach.call($('page').querySelectorAll('textarea'), size);
  }
  function size(t) {
    t.style.height = 'auto';
    t.style.height = (t.scrollHeight + 3) + 'px';
  }

  function showFill(key, slug) {
    var choosing = !key;
    var after = !!(key && rest && rest[key]);
    $('fill-title').textContent = after ? 'Fill in the rest' : 'Fill it in';
    $('pick-binder').hidden = !choosing;
    $('fill-grid').hidden = choosing;
    $('savebar').hidden = choosing;
    $('private-line').hidden = choosing;
    $('everything-label').hidden = !after;
    $('tabs').hidden = choosing;
    $('filled').hidden = choosing;
    $('fill').classList.toggle('choosing', choosing);
    $('fill-error').textContent = '';
    if (choosing) { $('fill-title').focus(); return; }
    at.key = key;
    last = key;
    store(key);
    settle(key);
    if (after) $('everything').checked = showAll;
    var pages = pagesOf(key);
    if (!pages.some(function (p) { return p.slug === slug; })) {
      at.slug = after ? firstPage(key) : pages[0].slug;
      history.replaceState(null, '', '#/fill/' + key + '/' + at.slug);
    } else at.slug = slug;
    $('tabs').innerHTML = J.BINDERS.map(function (k) {
      return '<a href="#/fill/' + k + '"' + (k === key ? ' aria-current="true"' : '') + '>' + J.NAMES[k] + '</a>';
    }).join('');
    drawPage();
    status();
  }

  function step(by) {
    var list = pageList(at.key), i = list.map(function (p) { return p.slug; }).indexOf(at.slug) + by;
    if (i >= list.length) { go('#/check'); return; }
    if (i >= 0) go('#/fill/' + at.key + '/' + list[i].slug);
  }

  /* One box was typed in: its row, or its place, is written again from the boxes. */
  function write(t) {
    var name = t.getAttribute('data-n'), e = Number(t.getAttribute('data-e')), c = Number(t.getAttribute('data-c'));
    var a = store(at.key), value;
    if (c < 0) value = t.value;
    else {
      var boxes = t.closest('.cols').querySelectorAll('textarea');
      var parts = Array.prototype.map.call(boxes, function (b) { return b.value.replace(/\|/g, '/').replace(/\s+/g, ' ').trim(); });
      value = parts.some(Boolean) ? (parts.length > 1 ? parts.join(' | ') : parts[0]) : '';
    }
    if (e < 0) a.values[name] = value;
    else {
      var list = Array.prototype.map.call(t.closest('.place').querySelectorAll('.entry'), function (set) {
        var v = Array.prototype.map.call(set.querySelectorAll('textarea'), function (b) { return b.value.replace(/\|/g, '/').replace(/\s+/g, ' ').trim(); });
        return v.some(Boolean) ? (v.length > 1 ? v.join(' | ') : v[0]) : '';
      });
      a.values[name] = list;
    }
    changed(at.key);
  }

  var later = 0;
  $('page').addEventListener('input', function (e) {
    var t = e.target;
    if (!t.matches('textarea')) return;
    size(t);
    write(t);
    var place = t.closest('.place'), rows = t.getAttribute('data-e') !== '-1' && place.querySelector('[data-leave]');
    if (rows) rows.hidden = Array.prototype.some.call(place.querySelectorAll('textarea'), function (b) { return b.value.trim(); });
    var kind = J.boxSecret(t.getAttribute('data-said'), t.value);
    var line = t.parentNode.querySelector('.secret');
    var said = kind ? 'Looks like a secret: ' + kind : '';
    if (line && line.textContent !== said) line.textContent = said;
    saveState();
    clearTimeout(later);
    later = setTimeout(status, 250);
  });

  $('page').addEventListener('keydown', function (e) {
    if (e.key !== 'Enter' || !e.target.matches('textarea') || e.isComposing) return;
    e.preventDefault();
    var boxes = Array.prototype.slice.call($('page').querySelectorAll('textarea'));
    var next = boxes[boxes.indexOf(e.target) + (e.shiftKey ? -1 : 1)];
    if (next) next.focus();
    else if (!e.shiftKey) $('page-next').focus();
  });

  function find(attr, value) {
    return Array.prototype.filter.call($('page').querySelectorAll('[' + attr + ']'), function (x) { return x.getAttribute(attr) === value; });
  }

  $('page').addEventListener('click', function (e) {
    var b = e.target.closest('button');
    if (!b) return;
    var a = store(at.key), name;
    if ((name = b.getAttribute('data-leave'))) {
      var added = /^([a-z0-9-]+):([a-z0-9-]+)$/.exec(name);
      var nothing = added && !Object.keys(a.values).some(function (n) { return n.indexOf(name + '.') === 0 && !isEmpty(a.values[n]); });
      if (nothing) {
        a.added[added[1]] = (a.added[added[1]] || []).filter(function (c) { return c !== added[2]; });
        delete a.values[name];
      } else {
        a.before = a.before || {};
        a.before[name] = a.values[name];
        a.values[name] = LEFT;
      }
      changed(at.key); drawPage(); status();
      var undo = find('data-back', name)[0] || find('data-copy', added ? added[1] : name)[0];
      if (undo) undo.focus();
    } else if ((name = b.getAttribute('data-back'))) {
      var was = a.before && a.before[name];
      if (was === undefined) delete a.values[name]; else a.values[name] = was;
      changed(at.key); drawPage(); status();
      var again = find('data-leave', name)[0] || find('data-n', name)[0];
      if (again) again.focus();
    } else if ((name = b.getAttribute('data-row'))) {
      var have = [].concat(a.values[name] === undefined ? [] : a.values[name]);
      if (!have.length) have.push('');
      have.push('');
      a.values[name] = have;
      drawPage();
      var boxes = find('data-n', name).filter(function (x) { return x.getAttribute('data-e') === String(have.length - 1); });
      if (boxes[0]) boxes[0].focus();
    } else if ((name = b.getAttribute('data-copy'))) {
      var copy = newCopy(at.key, name);
      changed(at.key); drawPage(); status();
      var first = $('page').querySelectorAll('[data-n^="' + name + ':' + copy + '."]')[0];
      if (first) first.focus();
    } else if ((name = b.getAttribute('data-print-page'))) {
      go('#/print/' + at.key + '/' + name);
    }
  });

  $('fill').addEventListener('click', function (e) {
    var b = e.target.closest('[data-step]');
    if (b) step(Number(b.getAttribute('data-step')));
  });
  $('page-select').addEventListener('change', function () { go('#/fill/' + at.key + '/' + this.value); });
  $('everything').addEventListener('change', function () {
    showAll = this.checked;
    drawPage();
    status();
  });
  $('to-fill').addEventListener('click', function () {
    var mine = J.BINDERS.filter(function (k) { return answers[k] && typed(k); });
    var key = mine.indexOf(last) >= 0 ? last : mine[0];
    go(key ? '#/fill/' + key : '#/fill');
  });
  $('fill-start').addEventListener('click', function () { go('#/'); });
  $('done').addEventListener('click', function () { last = at.key; store(at.key); go('#/check'); });

  function saveAnswers(key) {
    var a = store(key), now = new Date();
    var two = function (n) { return String(n + 100).slice(1); };
    /* The day and the time are in the name, so that the newest one can be told. */
    a.savedName = 'my-answers-' + key + '-' + now.getFullYear() + '-' + two(now.getMonth() + 1) + '-' + two(now.getDate()) + '-' +
      two(now.getHours()) + two(now.getMinutes()) + '.txt';
    J.save(new Blob([J.writeAnswers(J.BLANKS[key], pruned(key))], { type: 'text/plain' }), a.savedName);
    a.dirty = false;
    a.saved = true;
  }
  $('save').addEventListener('click', function () { saveAnswers(at.key); saveState(); });

  window.addEventListener('beforeunload', function (e) {
    if (words || J.BINDERS.some(function (k) { return answers[k] && answers[k].dirty && typed(k); })) {
      e.preventDefault();
      e.returnValue = '';
    }
  });

  // ── 2. Check ──

  function filesSize() { return kit.files.reduce(function (sum, f) { return sum + f.file.size; }, 0); }

  function showCheck() {
    var keys = Object.keys(kit.binders);
    var secrets = [];
    var mine = kit.answers;
    keys.forEach(function (k) {
      /* From answers, the box is named and linked. What no box shows is named by its page. */
      var told = {}, was = at.key;
      if (mine) {
        at.key = k;
        var titles = {};
        pagesOf(k).forEach(function (p) { titles[p.slug] = p.title; });
        placesOf(k).concat(alsoOf(k)).forEach(function (x) {
          var kind = !isOut(k, x) && secretOf(k, x);
          if (!kind) return;
          var copy = x.copy && store(k).values[x.page + ':' + x.copy + '.name-of-the-' + x.page.split('-')[0]];
          var title = isEmpty(copy) ? titles[x.page] : String(copy);
          told[title] = true;
          told[titles[x.page]] = true;
          secrets.push('<li><a href="#/fill/' + k + '/' + x.page + '">' + J.NAMES[k] + ', ' + esc(title) + ', ' + esc(labelOf(x)) + '</a>: ' + kind + '</li>');
        });
        at.key = was;
      }
      kit.binders[k].secrets.forEach(function (s) {
        if (told[s.title]) return;
        var one = '<li>' + J.NAMES[k] + ', ' + esc(s.title) + (mine ? '' : ', line ' + s.line) + ': ' + s.kind + '</li>';
        if (secrets.indexOf(one) < 0) secrets.push(one);
      });
    });
    kit.fileSecrets.forEach(function (s) {
      secrets.push('<li>files/' + esc(s.name) + ', line ' + s.line + ': ' + s.kind + '</li>');
    });
    var html = secrets.length ? '<div class="warn" role="status"><h3>Looks like a secret</h3><ul>' + secrets.join('') + '</ul></div>' : '';
    if (kit.left.length) {
      html += '<div class="warn" role="status"><h3>Left out</h3><ul>' + kit.left.map(function (l) {
        return '<li>' + esc(l.path) + ': ' + esc(l.why) + '</li>';
      }).join('') + '</ul></div>';
    }
    var notes = [];
    keys.forEach(function (k) {
      kit.binders[k].open.forEach(function (n) { notes.push('<li>' + J.NAMES[k] + ', ' + esc(n.title) + ', line ' + n.line + '</li>'); });
    });
    if (notes.length) html += '<div class="warn" role="status"><h3>A hidden note is not closed</h3><ul>' + notes.join('') + '</ul></div>';
    var todo = mine ? all('todo') : [];
    if (todo.length) html += group('To do', todo);
    html += '<div class="binders' + (keys.length > 1 ? ' two' : '') + '">' + keys.map(function (k) {
      var b = kit.binders[k];
      var counts = mine && kit.counts[k];
      var open = function (p) { return counts ? counts[p.slug] || 0 : p.blanks; };
      var word = counts ? ' empty' : null;
      var total = counts ? kit.total[k] : b.pages.reduce(function (sum, p) { return sum + open(p); }, 0);
      /* A page that was left out can still hold a name that other pages need. */
      var apart = !counts ? '' : pagesOf(k).filter(function (p) {
        return counts[p.slug] && !b.pages.some(function (q) { return q.slug === p.slug; });
      }).map(function (p) {
        return '<li><span class="i"></span><span class="name">' + esc(p.title) + '</span><span class="state">' + say(counts[p.slug]) + '</span></li>';
      }).join('');
      var say = function (n) { return word ? n + word : plural(n, 'blank'); };
      return '<details class="binder ' + k + '"' + (wide.matches ? ' open' : '') + '><summary><b>' + J.NAMES[k] + '</b>' +
        '<span class="count">' + plural(b.pages.length, 'page') + '</span><span class="count">' + say(total) + '</span></summary><ol>' +
        b.pages.map(function (p, i) {
          var blank = counts && pagesOf(k).filter(function (x) { return x.pattern && x.slug === p.slug; })[0];
          /* A page that only repeats a name asked for elsewhere is not Filled while its lines are blank. */
          var state = open(p) ? '">' + say(open(p)) : counts && p.blanks && !(p.slug in counts) ? '">' : ' ok">Filled';
          return '<li><span class="i">' + (i + 1) + '</span><span class="name">' + esc(blank ? blank.title : p.title) + '</span><span class="state' +
            state + '</span></li>';
        }).join('') + apart +
        b.missing.map(function (m) {
          return '<li><span class="i"></span><span class="name">' + esc(m.title) + ' (' + esc(m.file) + ')</span><span class="state bad">' + (m.empty ? 'Empty' : 'Missing') + '</span></li>';
        }).join('') +
        b.extra.map(function (name) {
          return '<li><span class="i"></span><span class="name">' + esc(name) + '</span><span class="state bad">Not in contents</span></li>';
        }).join('') + '</ol></details>';
    }).join('') + '</div>';
    if (kit.files.length) {
      html += '<details class="binder" style="margin-top:14px"><summary><b>Files</b><span class="count">' + plural(kit.files.length, 'file') +
        '</span><span class="count">' + J.size(filesSize()) + '</span></summary><ul>' + kit.files.map(function (f) {
          return '<li><span class="name">' + esc(f.name) + '</span><span class="count">' + J.size(f.file.size) + '</span></li>';
        }).join('') + '</ul></details>';
    }
    if (mine) {
      html += '<div class="save-pages">' + keys.map(function (k) {
        return '<button type="button" class="btn" data-save="' + k + '">Save my answers' + (keys.length > 1 ? ' for ' + J.NAMES[k] : '') + '</button>';
      }).join('') + '</div><p class="save-note" id="save-note" role="status"></p>';
    }
    $('check').innerHTML = html;
  }

  $('check').addEventListener('click', function (e) {
    var key = e.target.getAttribute('data-save');
    if (!key) return;
    saveAnswers(key);
    $('save-note').textContent = savedLine(store(key));
  });

  // ── 3. Print ──

  function showPrint() {
    $('print-buttons').innerHTML = Object.keys(kit.binders).map(function (k) {
      return '<button type="button" class="btn' + (printed[k] ? '' : ' primary') + '" data-print="' + k + '">Print ' + J.NAMES[k] + '</button>';
    }).join('');
  }
  $('print-buttons').addEventListener('click', function (e) {
    var key = e.target.getAttribute('data-print');
    if (key) go('#/print/' + key);
  });

  function setPrint(part) {
    $('print').innerHTML = part ? part.html : '';
    $('print-css').textContent = part ? part.css : '';
    doc.body.classList.toggle('has-print', !!part);
  }

  /* What a print address shows: a whole binder of the kit, or one page as it is being filled in. */
  function printPart(key, slug) {
    if (!slug) return kit && kit.binders[key] ? J.binderDoc(key, kit.binders[key].binder, J.onePage) : null;
    if (!answers[key]) return null;
    var binder = J.readBinder(J.fill(J.BLANKS[key], forFill(key)));
    var mine = J.order(binder).filter(function (s) {
      return s === slug || copiesOf(key, slug).some(function (c) { return s === c || s === slug + '-' + c; });
    });
    if (!mine.length) return null;
    return J.binderDoc(key, { title: binder.title, groups: [{ name: '', pages: mine }], pages: binder.pages }, true);
  }

  var scrolled = 0, opener = null;
  async function route() {
    var hash = location.hash;
    var printing = /^#\/print\/(life|work)(?:\/([a-z0-9-]+))?$/.exec(hash);
    var filling = /^#\/fill(?:\/(life|work)(?:\/([a-z0-9-]+))?)?$/.exec(hash);
    var pasting = hash === '#/paste';
    var viewing = doc.body.classList.contains('view-print');
    if (!pasting) pushed = false;
    if (printing) {
      var part = printPart(printing[1], printing[2]);
      if (part) {
        if (!viewing) { scrolled = window.scrollY; opener = doc.activeElement; }
        setPrint(part);
        doc.body.classList.add('view-print');
        $('viewbar').hidden = false;
        doc.title = 'Just in Case ' + J.NAMES[printing[1]];
        window.scrollTo(0, 0);
        $('print-now').focus();
        try { await doc.fonts.ready; } catch (e) { /* print anyway */ }
        if (location.hash !== hash) return;
        window.print();
        if (!printing[2]) {
          printed[printing[1]] = true;
          var done = $('print-buttons').querySelector('[data-print="' + printing[1] + '"]');
          if (done) done.classList.remove('primary');
        }
        return;
      }
    }
    if (viewing) {
      doc.body.classList.remove('view-print');
      $('viewbar').hidden = true;
      doc.title = 'Just in Case kit maker';
      // A words sheet waiting to be printed was replaced by the binder, so make it ready again.
      if (words && lockStage === 'words') readyWords(); else setPrint(null);
    }
    var checking = hash === '#/check';
    if (checking && !fromAnswers() && !kit) checking = false;
    if (hash && hash !== '#/' && !pasting && !filling && !checking) history.replaceState(null, '', location.pathname + location.search);
    if (!pasting && !filling && !checking && kit && kit.answers) fromAnswers();
    doc.body.classList.toggle('view-paste', pasting);
    doc.body.classList.toggle('view-fill', !!filling);
    $('paste').hidden = !pasting;
    $('fill').hidden = !filling;
    $('steps').hidden = pasting || !!filling;
    if (pasting) showCame();
    if (filling) {
      var same = viewing && at.key === filling[1] && at.slug === filling[2];
      showFill(filling[1], filling[2]);
      if (!same) {
        window.scrollTo(0, 0);
        var title = $('page').querySelector('h3');
        if (filling[1] && title) title.focus({ preventScroll: true });
      }
    }
    if (viewing) {
      window.scrollTo(0, scrolled);
      var back = opener && opener.getAttribute && (opener.getAttribute('data-print') || opener.getAttribute('data-print-page'));
      if (back) {
        var button = doc.querySelector('[data-print="' + back + '"], [data-print-page="' + back + '"]');
        if (button) button.focus({ preventScroll: true });
      }
    }
  }
  window.addEventListener('hashchange', route);
  $('back').addEventListener('click', function () { history.back(); });
  $('print-now').addEventListener('click', function () { window.print(); });

  // ── 4. Lock ──

  var lockStage = 'pick';
  var focusLock = false;   // true once a lock step was taken by hand
  var choice = { who: '', in: {} };

  function fileNameNow() { return J.fileName(choice.who); }
  function readyWords() {
    /* After a second lock there are two sheets, so each says its day. */
    var date = new Date().toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' });
    setPrint(J.wordsDoc(words, fileNameNow(), date));
  }

  function showPick() {
    lockStage = 'pick';
    words = null; made = null;
    setPrint(null);
    if (!J.canLock()) { $('lock').innerHTML = '<p class="error">Open this file in Chrome, Edge, Safari or Firefox.</p>'; return; }
    var rows = Object.keys(kit.binders).map(function (k) { return [k, J.NAMES[k]]; });
    if (kit.files.length) rows.push(['files', 'Files, ' + J.size(filesSize())]);
    $('lock').innerHTML = '<form id="pick" novalidate><fieldset><legend class="label">What goes in</legend>' + rows.map(function (r) {
      return '<label class="tick"><input type="checkbox" name="' + r[0] + '"' + (choice.in[r[0]] === false ? '' : ' checked') + '>' + r[1] + '</label>';
    }).join('') + '</fieldset><label class="label" for="who">Who it is for</label>' +
      '<input class="field" id="who" type="text" maxlength="60" autocomplete="off" spellcheck="false" value="' + esc(choice.who) + '">' +
      '<p class="error" id="lock-error" role="alert"></p><div class="lock-actions"><button class="btn primary">Make six words</button></div></form>';
    $('pick').addEventListener('submit', function (e) {
      e.preventDefault();
      var picked = {}, any = false;
      Array.prototype.forEach.call(this.querySelectorAll('input[type=checkbox]'), function (box) {
        picked[box.name] = box.checked;
        if (box.checked) any = true;
      });
      choice = { who: $('who').value.trim(), in: picked };
      var wrong = !any ? 'Tick what goes in.' : !choice.who ? 'Type a name.' :
        picked.files && filesSize() > J.MAX_FILES ? 'The files are ' + J.size(filesSize()) + '. The most is 100 MB.' : '';
      $('lock-error').textContent = wrong;
      if (!wrong) { focusLock = true; showWords(); }
    });
  }

  function showWords() {
    lockStage = 'words';
    made = null;
    words = J.pickWords(JSON.parse($('word-list').textContent));
    readyWords();
    $('lock').innerHTML = '<ol class="words">' + words.map(function (w) { return '<li>' + w + '</li>'; }).join('') + '</ol>' +
      '<div class="lock-actions"><button type="button" class="btn primary" data-do="print">Print the words</button>' +
      '<button type="button" class="btn" data-do="type">Type them back</button>' +
      '<button type="button" class="btn" data-do="new">New words</button></div>';
    var list = $('lock').querySelector('.words');
    list.tabIndex = -1;
    if (focusLock) list.focus();
  }

  function showType() {
    lockStage = 'type';
    setPrint(null);
    $('lock').innerHTML = '<form id="typed" novalidate><label class="label" for="again">Six words from the paper</label>' +
      '<textarea class="field" id="again" rows="6" autocomplete="off" autocapitalize="none" autocorrect="off" spellcheck="false"></textarea>' +
      '<p class="error" id="lock-error" role="alert"></p><div class="lock-actions"><button class="btn primary" id="make">Make the locked file</button>' +
      '<button type="button" class="btn" data-do="new">New words</button></div></form>';
    $('again').focus();
    $('again').addEventListener('keydown', function (e) {
      if (e.key === 'Enter' && J.sixWords(this.value)) { e.preventDefault(); $('typed').requestSubmit(); }
    });
    $('typed').addEventListener('submit', function (e) { e.preventDefault(); makeFile(); });
  }

  async function makeFile() {
    if (!words) return;
    var wrong = J.wordsProblem($('again').value, JSON.parse($('word-list').textContent), words);
    $('lock-error').textContent = wrong;
    if (wrong) return;
    var mine = run, six = words.join(' ');
    var button = $('make');
    button.disabled = true;
    button.textContent = 'Locking';
    $('lock').querySelector('[data-do=new]').disabled = true;
    $('again').value = '';
    try {
      var inside = {};
      Object.keys(kit.binders).forEach(function (k) {
        if (!choice.in[k]) return;
        var b = kit.binders[k].binder;
        inside[k] = { title: b.title, groups: b.groups, pages: b.pages };
      });
      var files = [];
      if (choice.in.files) {
        for (var i = 0; i < kit.files.length; i++) {
          files.push({ name: kit.files[i].name, bytes: new Uint8Array(await kit.files[i].file.arrayBuffer()) });
        }
      }
      var now = new Date();
      var date = now.getFullYear() + '-' + String(now.getMonth() + 101).slice(1) + '-' + String(now.getDate() + 100).slice(1);
      var block = await J.seal(J.pack(inside, files), six, choice.who, date);
      if (mine !== run) return;
      var parts = J.lockedFile(JSON.parse($('reader-template').textContent), $('fonts').textContent, choice.who, block);
      made = { blob: new Blob(parts, { type: 'text/html' }), name: fileNameNow() };
    } catch (e) {
      if (mine !== run) return;
      button.disabled = false;
      button.textContent = 'Make the locked file';
      $('lock').querySelector('[data-do=new]').disabled = false;
      $('lock-error').textContent = 'The locked file could not be made. A file may have moved.';
      return;
    }
    words = null;
    lockStage = 'done';
    $('lock').innerHTML = '<div class="saved-panel"><span class="ok-tick" aria-hidden="true"></span><p class="saved" role="status">Saved: ' +
      esc(made.name) + '</p></div><div class="lock-actions">' +
      '<button type="button" class="btn" data-do="save">Save it again</button>' +
      '<button type="button" class="btn" data-do="over">Start again</button></div>';
    var done = $('lock').querySelector('.saved');
    done.tabIndex = -1;
    done.focus();
    J.save(made.blob, made.name);
  }

  J.save = function (blob, name) {
    var a = doc.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = name;
    doc.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(function () { URL.revokeObjectURL(a.href); }, 60000);
  };

  $('lock').addEventListener('click', function (e) {
    var act = e.target.getAttribute('data-do');
    if (act === 'print') window.print();
    else if (act === 'type') showType();
    else if (act === 'new') showWords();
    else if (act === 'save') J.save(made.blob, made.name);
    else if (act === 'over') { showPick(); var first = $('lock').querySelector('input'); if (first) first.focus(); }
  });

  // A reload of the paste screen or of a form page lands on it again. Anything else starts at the beginning.
  if (/^#\/(paste|fill)/.test(location.hash)) route();
  else if (location.hash) history.replaceState(null, '', location.pathname + location.search);
  J.maker = { load: load };
})(globalThis.JIC);
