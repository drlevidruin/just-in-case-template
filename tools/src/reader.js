/* The locked file: the six words, then the binders. Nothing is stored on the device. */
(function (J) {
  'use strict';
  var doc = document;
  function $(id) { return doc.getElementById(id); }
  var esc = J.esc;
  var BROWSER = 'Open this file in Chrome, Edge, Safari or Firefox.';
  var kit = null, pages = {}, tab = 'life', query = '', who = doc.title, made = '';

  /* '2030-01-05' as January 5, 2030, read as written so no time zone can move it. */
  function longDate(text) {
    var m = /^(\d{4})-(\d\d)-(\d\d)$/.exec(text || '');
    var months = 'January February March April May June July August September October November December'.split(' ');
    return m && months[m[2] - 1] ? months[m[2] - 1] + ' ' + Number(m[3]) + ', ' + m[1] : '';
  }

  if (!J.canLock()) { $('gate-error').textContent = BROWSER; $('go').disabled = true; }

  $('words').addEventListener('keydown', function (e) {
    if (e.key === 'Enter' && J.sixWords(this.value)) { e.preventDefault(); $('open').requestSubmit(); }
  });
  $('open').addEventListener('submit', async function (e) {
    e.preventDefault();
    if (!J.canLock() || kit) return;
    var typed = J.normalize($('words').value);
    var wrong = J.wordsProblem($('words').value, JSON.parse($('word-list').textContent));
    $('gate-error').textContent = wrong;
    if (wrong) return;
    $('go').disabled = true;
    $('go').textContent = 'Opening';
    var bytes = null;
    try {
      var box = JSON.parse($('locked').textContent);
      bytes = await J.open(box, typed);
      made = longDate(box.made);
    } catch (err) { bytes = null; }
    $('go').disabled = false;
    $('go').textContent = 'Open';
    if (!bytes) { $('gate-error').textContent = 'These words don\u2019t open this file. Check each word against the paper, then try another copy of the file.'; return; }
    $('words').value = '';
    start(J.unpack(bytes));
    /* So a screen reader says that it opened. */
    var name = $('side').querySelector('.who');
    name.tabIndex = -1;
    name.focus({ preventScroll: true });
  });

  function binders() { return J.BINDERS.filter(function (k) { return kit.binders[k]; }); }
  function has(obj, key) { return Object.prototype.hasOwnProperty.call(obj, key); }
  function address(key, slug) { return '#/' + key + '/' + encodeURIComponent(slug); }

  /* A link from one page to another: x.md, or ../work/x.md. */
  function linker(key) {
    return function (url) {
      var m = /^(?:\.\/)?(?:(?:\.\.\/)?(life|work)\/)?([^\/#?]+)\.(?:md|markdown)(?:#.*)?$/i.exec(url);
      if (!m) return null;
      var to = m[1] ? m[1].toLowerCase() : key, slug = m[2];
      try { slug = decodeURIComponent(slug); } catch (e) { /* as written */ }
      return kit.binders[to] && has(kit.binders[to].pages, slug) ? address(to, slug) : null;
    };
  }

  function page(key, slug) {
    var id = key + '/' + slug;
    if (!pages[id]) {
      var made = J.renderPage(kit.binders[key].pages[slug], { link: linker(key) });
      var box = doc.createElement('template');
      box.innerHTML = J.rowsWithCommas(made.html).replace(/<\/(h\d|p|li|td|th|tr)>/g, '</$1> ').replace(/<div class="msg"/g, ' <div class="msg"');
      made.text = box.content.textContent.replace(/\s+/g, ' ').trim();
      pages[id] = made;
    }
    return pages[id];
  }

  function start(data) {
    kit = data;
    tab = binders()[0] || 'life';
    $('gate').hidden = true;
    $('app').hidden = false;
    $('app').innerHTML = '<nav id="side" aria-label="Pages"><p class="who">' + esc(who) + '</p>' +
      (made ? '<p class="made">Made ' + made + '</p>' : '') +
      (binders().length ? '<label class="sr" for="search">Search</label><input class="field" id="search" type="search" placeholder="Search" autocomplete="off" spellcheck="false">' : '') +
      '<p class="sr" role="status" id="count"></p><div id="results" hidden></div><div id="browse"></div></nav><main id="main"></main>';
    if ($('search')) $('search').addEventListener('input', function () { query = this.value; search(); });
    route(true);
  }

  function search() {
    var terms = query.toLowerCase().split(/\s+/).filter(Boolean);
    $('results').hidden = !terms.length;
    $('browse').hidden = !!terms.length;
    if (!terms.length) { $('count').textContent = ''; return; }
    var found = [];
    binders().forEach(function (k) {
      J.order(kit.binders[k]).forEach(function (slug) {
        var p = page(k, slug), low = p.text.toLowerCase();
        if (!terms.every(function (t) { return low.indexOf(t) >= 0; })) return;
        var cut = esc(J.snippet(p.text, terms[0]));
        var mark = esc(terms[0]), where = cut.toLowerCase().indexOf(mark);
        if (where >= 0) cut = cut.slice(0, where) + '<mark>' + cut.substr(where, mark.length) + '</mark>' + cut.slice(where + mark.length);
        found.push('<li class="' + k + '"><a class="item" href="' + address(k, slug) + '"><span>' + esc(p.title) +
          '<small>' + cut + '</small></span><span class="in">' + J.NAMES[k] + '</span></a></li>');
      });
    });
    $('results').innerHTML = found.length ? '<div class="group" style="margin-top:12px"><ul>' + found.join('') + '</ul></div>' : '<p class="none">No page has those words.</p>';
    $('count').textContent = found.length ? found.length + (found.length === 1 ? ' page' : ' pages') : 'No page has those words.';
  }

  /* A page opened from the results shows the line that holds the words, not only its top. */
  function showHit() {
    var term = query.toLowerCase().split(/\s+/).filter(Boolean)[0];
    var hit = term && Array.prototype.find.call($('main').querySelectorAll('h1,h2,h3,p,li,tr'), function (el) {
      return el.textContent.toLowerCase().indexOf(term) >= 0;
    });
    if (hit) hit.scrollIntoView({ block: 'center' });
  }

  function browse(current) {
    var list = binders();
    var html = list.length > 1 ? '<div class="tabs">' + list.map(function (k) {
      return '<a class="' + k + '" href="#/' + k + '"' + (k === tab ? ' aria-current="true"' : '') + '>' + J.NAMES[k] + '</a>';
    }).join('') + '</div>' : '<div style="height:12px"></div>';
    if (kit.binders[tab]) {
      html += '<div class="' + tab + '">' + kit.binders[tab].groups.map(function (g) {
        return '<section class="group"><h2>' + esc(g.name || J.NAMES[tab]) + '</h2><ul>' + g.pages.map(function (slug) {
          return '<li><a class="item" href="' + address(tab, slug) + '"' + (current === tab + '/' + slug ? ' aria-current="page"' : '') + '>' +
            esc(page(tab, slug).title) + '</a></li>';
        }).join('') + '</ul></section>';
      }).join('') + '</div>';
    }
    if (kit.files.length) {
      html += '<div class="group plainbox"><ul><li><a class="item" href="#/files"' + (current === 'files' ? ' aria-current="page"' : '') +
        '><span>Files</span><span class="in">' + kit.files.length + '</span></a></li></ul></div>';
    }
    html += '<div class="tools">' + list.map(function (k) {
      return '<button type="button" class="btn" data-print="' + k + '">Print ' + J.NAMES[k] + '</button>';
    }).join('') + '<button type="button" class="btn" data-lock>Lock</button></div>';
    $('browse').innerHTML = html;
  }

  function route(first) {
    if (!kit) return;
    var wide = window.matchMedia('(min-width: 960px)').matches;
    var m = /^#\/(life|work)(?:\/(.+))?$/.exec(location.hash), slug = null;
    var view = 'home';
    if (location.hash === '#/files' && kit.files.length) view = 'files';
    else if (m && kit.binders[m[1]]) {
      tab = m[1];
      if (m[2]) {
        try { slug = decodeURIComponent(m[2]); } catch (e) { slug = null; }
        if (slug !== null && has(kit.binders[tab].pages, slug)) view = 'page'; else slug = null;
      }
    }
    // Beside the list there is always a page to read.
    if (view === 'home' && wide && kit.binders[tab]) slug = J.order(kit.binders[tab])[0] || null;
    doc.body.dataset.view = view;
    doc.body.classList.remove('has-print');
    var at = $('side').scrollTop;
    browse(view === 'files' ? 'files' : slug !== null ? tab + '/' + slug : '');
    $('side').scrollTop = at;

    var main = $('main');
    if (view === 'files' || (view === 'home' && wide && !kit.binders[tab] && kit.files.length)) main.innerHTML = filesView();
    else if (slug !== null) main.innerHTML = pageView(tab, slug);
    else main.innerHTML = '';
    Array.prototype.forEach.call(main.querySelectorAll('.msg'), function (box) {
      var button = doc.createElement('button');
      button.type = 'button';
      button.className = 'btn';
      button.textContent = 'Copy';
      button.addEventListener('click', function () { copy(page(tab, slug).messages[box.dataset.message], button); });
      box.insertBefore(button, box.firstChild);
    });
    if (first !== true) {
      window.scrollTo(0, 0);
      var h = view === 'home' ? null : main.querySelector('h1');
      if (h) { h.tabIndex = -1; h.focus({ preventScroll: true }); }
      else {
        /* The list was drawn again, so focus goes back to the tab, or to the name. */
        var on = $('side').querySelector('.tabs a[aria-current]');
        if (!on) { on = $('side').querySelector('.who'); on.tabIndex = -1; }
        on.focus({ preventScroll: true });
      }
    }
  }
  window.addEventListener('hashchange', route);
  window.matchMedia('(min-width: 960px)').addEventListener('change', function () { route(true); });

  function pageView(key, slug) {
    var order = J.order(kit.binders[key]), i = order.indexOf(slug);
    function step(n, cls) {
      return order[n] === undefined ? '' : '<a class="btn ' + cls + '" href="' + address(key, order[n]) + '">' + esc(page(key, order[n]).title) + '</a>';
    }
    return '<div class="backbar"><a href="#/' + key + '">\u2039 ' + J.NAMES[key] + '</a></div>' +
      '<article class="doc page">' + page(key, slug).html + '</article>' +
      '<div class="pager">' + step(i - 1, 'prev') + step(i + 1, 'next') + '</div>';
  }

  function filesView() {
    return '<div class="backbar"><a href="#/' + tab + '">\u2039 Back</a></div><article class="doc page"><h1>Files</h1><table><tbody>' +
      kit.files.map(function (f, i) {
        return '<tr><td>' + esc(f.name) + '</td><td>' + J.size(f.size) + '</td><td><button type="button" class="btn" data-save="' + i +
          '" aria-label="Save ' + esc(f.name) + '">Save</button></td></tr>';
      }).join('') + '</tbody></table></article>';
  }

  function oldCopy(text) {
    var area = doc.createElement('textarea');
    area.value = text;
    doc.body.appendChild(area);
    area.select();
    var ok = false;
    try { ok = doc.execCommand('copy'); } catch (e) { ok = false; }
    area.remove();
    return ok;
  }
  async function copy(text, button) {
    var ok = false;
    try { await navigator.clipboard.writeText(text); ok = true; } catch (e) { ok = oldCopy(text); }
    button.textContent = ok ? 'Copied' : 'Select the words and copy';
    setTimeout(function () { button.textContent = 'Copy'; }, 2500);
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

  $('app').addEventListener('click', function (e) {
    if (e.target.closest('#results a')) setTimeout(showHit, 50);
    var t = e.target.closest('button');
    if (!t) return;
    if (t.hasAttribute('data-lock')) {
      // Loading the file again is what forgets everything.
      $('app').innerHTML = '';
      $('print').innerHTML = '';
      kit = null;
      pages = {};
      history.replaceState(null, '', location.pathname + location.search);
      location.reload();
    } else if (t.dataset.print) {
      var key = t.dataset.print, part = J.binderDoc(key, kit.binders[key]);
      $('print').innerHTML = part.html;
      $('print-css').textContent = part.css;
      doc.body.classList.add('has-print');
      window.print();
    } else if (t.dataset.save) {
      var f = kit.files[t.dataset.save];
      J.save(new Blob([f.bytes], { type: 'application/octet-stream' }), f.name.split('/').pop());
    }
  });
  window.addEventListener('afterprint', function () { doc.body.classList.remove('has-print'); });
})(globalThis.JIC);
