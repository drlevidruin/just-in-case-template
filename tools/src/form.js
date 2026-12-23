/* The blank pages as a form: every place to fill, the chat's short lines of answers, and the filled pages.
   A "binder" here is the blank pages as text: { 'contents.md': text, 'start-here.md': text }.
   Answers are only ever data. Nothing in them is run, linked by itself or used as a path. */
(function (J) {
  'use strict';

  /* A place whose label, blank or heading holds one of these is private: health, and where or with whom
     the keys, codes and passwords are. A chat never asks for it; the person types it on their own computer. */
  J.PRIVATE_WORDS = ['doctor', 'medicine', 'allerg', 'illness', 'implant',
    'spare key', 'has keys', 'keys are', 'key is', 'access key', 'alarm code', 'door codes', 'codes are', 'backup code',
    'recovery code', 'code is', 'passcode', 'password notebook', 'notebook is', 'its sign-in is kept', 'printed sheet', 'sheet is', 'stick', 'six words'];
  /* A pet's food and medicine are not anybody's health record. */
  var NOT_PRIVATE_LABEL = /^pets$/i;

  var NOTE_OPEN = '<!' + '--', NOTE_CLOSE = '--' + '>';
  var BLANK = /\[([^\[\]]*[^\[\]\s][^\[\]]*)\](?!\()/g;
  var TABLE_RULE = /^\s*\|?\s*:?-+:?\s*(\|\s*:?-+:?\s*)*\|?\s*$/;
  var PHONE = /^(.*?[^\s,;:(])\s*[,;:\u2013-]?\s+((?:\+\d{1,3}[ .-]?)?(?:\(\d{3}\)|\d{3})[ .-]?\d{3}[ .-]?\d{4}|\+\d[\d .-]{7,15}\d)\.?$/;
  var LEAVE_OUT = /^leave[ -]?(?:it |this )?out\.?$/i;
  var NONE = /^none\.?$/i;
  var NEW = /\.new(-\d+)?$/;
  /* "to-do: ..." written where an answer goes: something still to find out, not the answer. */
  var TODO = /^to[- ]?do(?:\s*[:\u2013\u2014-]\s*|\s*$)/i;

  var BARE_PHONE = /^(?:(?:\+\d{1,3}[ .-]?)?(?:\(\d{3}\)|\d{3})[ .-]?\d{3}[ .-]?\d{4}|\+\d[\d .-]{7,15}\d)\.?$/;
  /* A final period that belongs to the word, so it stays. */
  var SHORTENED = /(?:\b(?:[A-Za-z]\.){2,}|\b(?:Jr|Sr|Inc|Ltd|Co|St|Ave|Rd|Dr|etc)\.)$/;
  var WAITS = /^(?:one|two|three|four|five|six|seven|eight|nine|ten|twelve|twenty|a|an|about|half|at|some|the)\b/i;
  var PLACED = /^(?:in|on|at|under|behind|inside|with|by|beside|next|above|below|the)\s/i;

  var own = function (o, k) { return Object.prototype.hasOwnProperty.call(o, k); };

  /* The two staff parts a one-person business can leave out, though each is one name used in a sentence. */
  J.SOLO = { 'second-person-at-work': 'second', 'first-hour.who-handles-staff-matters': 'staff' };
  /* Stands where the second person was, until their sentence or their cell is dealt with. */
  var MARK = '\u0002';

  /* The line without the sentence about somebody who is not there. null when the whole line goes. */
  function withoutSentence(text) {
    var m = /^(\s*(?:[-*+]|\d+[.)])\s+)?(.*)$/.exec(text), item = m[1] || '', body = m[2];
    /* A step that opens by asking them is nothing without them. */
    if (item && /^[^.!?]*\u0002/.test(body)) return null;
    var rest = body.replace(/[^.!?\u0002]*\u0002[^.!?]*[.!?]?["\u201d]?/g, ' ').replace(/ {2,}/g, ' ').trim();
    return rest ? item + rest : null;
  }

  function slug(text) {
    return String(text).toLowerCase().replace(/['\u2019]/g, '').replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '').split('-').slice(0, 7).join('-');
  }
  function plain(text) { return String(text).replace(/[*`]/g, '').replace(/\[([^\[\]]*)\](?!\()/g, '$1').trim(); }

  function blanksIn(text) {
    var out = [], m;
    BLANK.lastIndex = 0;
    while ((m = BLANK.exec(text))) {
      if (/^\s*[-*+]\s+$/.test(text.slice(0, m.index)) && /^[ xX]$/.test(m[1])) continue;
      out.push({ words: m[1].trim().replace(/\s+/g, ' '), start: m.index, end: m.index + m[0].length });
    }
    return out;
  }

  /* The same rules as core.js. A message block or a hidden note that nothing ends is ordinary text. */
  var OPENS = /^\s*```[ \t]*[\w-]*[ \t]*$/, SHUTS = /^\s*```[ \t]*$/;
  function closes(lines, n) {
    for (var i = n + 1; i < lines.length; i++) if (/^\s*```/.test(lines[i])) return SHUTS.test(lines[i]);
    return false;
  }
  function noteEnds(lines, n, from) {
    for (; n < lines.length; n++, from = 0) {
      var end = lines[n].indexOf(NOTE_CLOSE, from), again = lines[n].indexOf(NOTE_OPEN, from);
      if (end >= 0 && (again < 0 || end < again)) return true;
      if (again >= 0) return false;
    }
    return false;
  }

  /* The text with hidden notes turned into spaces, so that lines and positions stay where they were.
     .fence says which lines open or close a message block ('edge') and which are inside one ('in'). */
  function hideNotes(lines) {
    var note = false, fence = false, marks = [];
    var out = lines.map(function (line, n) {
      if (!note && fence) {
        fence = !SHUTS.test(line);
        marks[n] = fence ? 'in' : 'edge';
        return line;
      }
      if (!note && OPENS.test(line) && closes(lines, n)) { fence = true; marks[n] = 'edge'; return line; }
      var out = '', at = 0, hide = function (to) { out += new Array(to - at + 1).join(' '); at = to; };
      while (at < line.length) {
        if (note) {
          var end = line.indexOf(NOTE_CLOSE, at);
          if (end < 0) { hide(line.length); break; }
          hide(end + NOTE_CLOSE.length);
          note = false;
        } else {
          /* Inside `backticks` it is only text. */
          var found = new RegExp('`[^`]*`|' + NOTE_OPEN, 'g');
          found.lastIndex = at;
          var m = found.exec(line);
          if (!m) { out += line.slice(at); break; }
          var stop = m.index + m[0].length, opens = m[0] === NOTE_OPEN && noteEnds(lines, n, stop);
          out += line.slice(at, opens ? m.index : stop);
          at = opens ? m.index : stop;
          if (opens) { hide(stop); note = true; }
        }
      }
      return out;
    });
    out.fence = marks;
    return out;
  }

  /* One blank page: its lines, its blanks outside tables, and its tables. */
  function readPage(file, text) {
    var lines = String(text).split('\n'), seen = hideNotes(lines.map(function (l) { return l.replace(/\r$/, ''); }));
    var page = { file: file, slug: J.slug(file), lines: lines, spots: [], tables: [], wrapped: [], title: '', titleWords: null };
    /* A blank may wrap onto the next line. It is read, and later filled, as one line. */
    for (var w = 0; w + 1 < seen.length; w++) {
      if (/\[[^\[\]]*$/.test(seen[w]) && /^[^\[\]]*\]/.test(seen[w + 1])) {
        seen[w] += ' ' + seen[w + 1].trim();
        seen[w + 1] = '';
        page.wrapped.push(w);
      }
    }
    var h2 = '', h3 = '';
    for (var i = 0; i < seen.length; i++) {
      var line = seen[i], trim = line.trim(), m, fence = seen.fence[i] === 'in';
      if (seen.fence[i] === 'edge') continue;
      if (!fence && (m = /^(#{1,6})\s+(.*)$/.exec(trim))) {
        if (m[1] === '#' && !page.title) {
          page.title = plain(m[2]);
          var whole = /^\[([^\[\]]+)\]$/.exec(m[2].trim());
          if (whole) page.titleWords = whole[1].trim();
        } else if (m[1] === '##') { h2 = plain(m[2]); h3 = ''; } else h3 = plain(m[2]);
      }
      if (!fence && /^>\s*Checked\b/i.test(trim)) continue;
      if (!fence && trim[0] === '|' && TABLE_RULE.test(seen[i + 1] || '')) {
        var table = { head: J.cells(line).map(plain), line: i, heading: h3 || h2, rows: [] };
        for (i += 2; i < seen.length && seen[i].trim()[0] === '|'; i++) {
          var cells = J.cells(seen[i]);
          while (cells.length < table.head.length) cells.push('');
          table.rows.push({ line: i, cells: cells });
        }
        i--;
        page.tables.push(table);
        spots(table.line);
        continue;
      }
      spots(i);
    }
    function spots(i) {
      var line = seen[i];
      blanksIn(line).forEach(function (b, k) {
        page.spots.push({ line: i, index: k, words: b.words, heading: h3 || h2, h3: h3, fence: fence });
      });
    }
    return page;
  }

  function fileOrder(binder) {
    var listed = [];
    if (own(binder, 'contents.md')) {
      J.parseContents(binder['contents.md']).groups.forEach(function (g) {
        g.items.forEach(function (item) { if (own(binder, item.file) && listed.indexOf(item.file) < 0) listed.push(item.file); });
      });
    }
    Object.keys(binder).sort().forEach(function (f) { if (f !== 'contents.md' && listed.indexOf(f) < 0) listed.push(f); });
    return listed;
  }

  function isPrivate(label, texts) {
    if (NOT_PRIVATE_LABEL.test(label)) return false;
    var all = texts.join(' ; ').toLowerCase();
    return J.PRIVATE_WORDS.some(function (w) { return all.indexOf(w) >= 0; });
  }

  /* Everything fill and the reader need to know about one binder's blank pages. */
  function model(binder) {
    var pages = fileOrder(binder).map(function (f) { return readPage(f, binder[f]); });
    var said = {};   /* blank words that stand in a sentence somewhere */
    function low(words) { return words.toLowerCase(); }
    function mine(page, words) { return page.titleWords !== null && low(page.titleWords) === low(words); }
    pages.forEach(function (p) {
      p.spots.forEach(function (s) { if (!mine(p, s.words)) said[low(s.words)] = true; });
      p.tables.forEach(function (t) {
        t.rows.forEach(function (r) {
          r.cells.forEach(function (c) {
            if (!/^\[[^\[\]]+\]$/.test(c)) blanksIn(c).forEach(function (b) { if (!mine(p, b.words)) said[low(b.words)] = true; });
          });
        });
      });
    });
    function whole(cell) { var m = /^\[([^\[\]]+)\]$/.exec(cell); return m ? m[1].trim().replace(/\s+/g, ' ') : null; }
    function shared(page, words) { return mine(page, words) || own(said, low(words)); }

    var rows = [], uses = [], places = [];
    pages.forEach(function (p) {
      p.spots.forEach(function (s) { uses.push({ page: p, spot: s, key: p.file + ':' + s.line + ':-:' + s.index }); });
      p.tables.forEach(function (t, tn) {
        var head = t.head, half = head.length / 2;
        var paired = head.length >= 4 && head.length % 2 === 0 && head.slice(0, half).join('|') === head.slice(half).join('|');
        var width = paired ? half : head.length;
        t.rows.forEach(function (r) {
          for (var from = 0; from < head.length; from += width) {
            var part = r.cells.slice(from, from + width), words = part.map(whole);
            var blankCells = words.filter(function (w) { return w !== null; }).length;
            var template = words[0] !== null && part.every(function (c, i) { return !c || words[i] !== null; }) &&
              (!shared(p, words[0]) || (blankCells > 1 && words.some(function (w) { return w !== null && !shared(p, w); })));
            var spare = template || !part[0];
            var cols = [], open = false;
            for (var c = spare ? 0 : 1; c < part.length; c++) {
              var w = words[c];
              if (!spare && blanksIn(part[c]).length && (w === null || shared(p, w))) continue;
              cols.push(from + c);
              if (!part[c] || w !== null) open = true;
            }
            /* Blanks that are not part of this row's own place keep their own names. */
            part.forEach(function (c, i) {
              if (cols.indexOf(from + i) >= 0 && open) return;
              blanksIn(c).forEach(function (b, k) {
                uses.push({ page: p, key: p.file + ':' + r.line + ':' + (from + i) + ':' + k,
                  spot: { line: r.line, words: b.words, heading: t.heading, h3: '' } });
              });
            });
            if (open) rows.push({ page: p, table: t, tn: tn, line: r.line, from: from, width: width, cols: cols, spare: spare });
          }
        });
      });
    });

    /* Blanks: one name for the same words, the same every time. */
    var pagesOf = {}, headsOf = {};
    uses.forEach(function (u) {
      var words = low(u.spot.words);
      if (!mine(u.page, words)) {
        if (!own(pagesOf, words)) pagesOf[words] = [];
        if (pagesOf[words].indexOf(u.page.slug) < 0) pagesOf[words].push(u.page.slug);
      }
      var at = u.page.slug + '\n' + words;
      if (!own(headsOf, at)) headsOf[at] = [];
      if (u.spot.h3 && headsOf[at].indexOf(u.spot.h3) < 0) headsOf[at].push(u.spot.h3);
    });
    var taken = {}, byName = {}, byKey = {};
    function unique(prefix, heading, last) {
      var name = prefix + last, n = 2;
      if (own(taken, name) && heading) name = prefix + slug(heading) + '.' + last;
      var base = name;
      while (own(taken, name)) name = base + '-' + n++;
      taken[name] = true;
      return name;
    }
    uses.forEach(function (u) {
      var label = u.spot.words, words = low(label), p = u.page;
      var global = !mine(p, words) && own(pagesOf, words) && pagesOf[words].length > 1;
      var split = !global && headsOf[p.slug + '\n' + words].length > 1 ? u.spot.h3 : '';
      var key = (global ? '' : p.slug + '\n') + words + '\n' + split;
      if (!own(byName, key)) {
        var last = (split ? slug(split) + '.' : '') + slug(words);
        byName[key] = { name: global ? unique('', '', last) : unique(p.slug + '.', u.spot.heading, last),
          page: p.slug, heading: u.spot.heading, label: label, hint: label, columns: [], kind: 'blank',
          shared: global, pattern: !global && p.titleWords !== null, private: isPrivate(words, [words]), at: [] };
        places.push(byName[key]);
      }
      byName[key].at.push(u.key);
      byKey[u.key] = byName[key];
    });

    /* Rows: the empty cells beside a label, and the empty rows of a table. */
    var groups = {};
    rows.forEach(function (r) {
      var t = r.table, p = r.page, cells = t.rows.filter(function (x) { return x.line === r.line; })[0].cells;
      var label = r.spare ? '' : plain(cells[r.from]);
      var columns = r.cols.map(function (c) { return t.head[c] || ''; });
      var hints = r.cols.map(function (c) { return whole(cells[c]) || ''; }).filter(Boolean);
      var group = p.slug + '\n' + r.tn, place;
      /* A row labelled with a person, with room for their number beside it, is that person's own place,
         so the screen asks once. The name the row used to have still reads as the same place. */
      var named = !r.spare && r.cols.length === 1 && !cells[r.cols[0]] && /phone/i.test(columns[0]) &&
        whole(cells[r.from]) !== null && byKey[p.file + ':' + r.line + ':' + r.from + ':0'];
      if (named && named.shared && /\bperson at\b/i.test(named.label)) {
        named.at.push(p.file + ':' + r.line + ':' + r.cols[0]);
        (named.was = named.was || []).push(unique(p.slug + '.', t.heading, slug(label)));
        r.place = named;
        r.person = true;
        return;
      }
      var twin = !r.spare && r.cols.length === 1 && !cells[r.cols[0]] &&
        places.filter(function (x) { return x.kind === 'blank' && !x.shared && x.name === p.slug + '.' + slug(label); })[0];
      if (twin) {
        place = twin;
        if (isPrivate(label, [t.heading, label])) place.private = true;
      } else if (r.spare && own(groups, group)) place = groups[group];
      else {
        var last = r.spare ? (slug(t.heading) || slug(t.head[0]) || 'table') + '.new' : slug(label) || 'row';
        var name = unique(p.slug + '.', r.spare ? '' : t.heading, last);
        place = { name: name, page: p.slug, heading: t.heading, label: r.spare ? t.heading || t.head[0] : label,
          hint: hints.join(', '), columns: columns, kind: r.spare ? 'new' : r.cols.length > 1 ? 'row' : 'cell',
          shared: false, pattern: p.titleWords !== null,
          private: isPrivate(label, [t.heading, label].concat(columns, hints)),
          printed: r.spare ? [] : r.cols.map(function (c) { return whole(cells[c]) === null ? cells[c] : ''; }), at: [] };
        places.push(place);
        if (r.spare) groups[group] = place;
      }
      r.cols.forEach(function (c) {
        if (!cells[c]) place.at.push(p.file + ':' + r.line + ':' + c);
        else if (whole(cells[c]) !== null) place.at.push(p.file + ':' + r.line + ':' + c + ':0');
      });
      r.place = place;
    });

    /* Reading order: page by page, and down each page. */
    var order = pages.map(function (p) { return p.slug; });
    function lineOf(x) { return x.at.length ? Number(x.at[0].split(':')[1]) : 0; }
    places.sort(function (a, b) { return (b.name === 'your-name') - (a.name === 'your-name') || order.indexOf(a.page) - order.indexOf(b.page) || lineOf(a) - lineOf(b); });
    return { pages: pages, places: places, byKey: byKey, rows: rows };
  }

  function copiesIn(names) {
    var out = {};
    names.forEach(function (name) {
      var m = /^([a-z0-9-]+):([a-z0-9-]+)(?=\.|$)/.exec(name);
      if (!m) return;
      if (!own(out, m[1])) out[m[1]] = [];
      if (out[m[1]].indexOf(m[2]) < 0) out[m[1]].push(m[2]);
    });
    return out;
  }
  function copyName(name, page, copy) { return page + ':' + copy + name.slice(page.length); }

  /* Every place to fill, in reading order. With answers, a pattern page appears once for each copy. */
  J.places = function (binder, answers) {
    var made = model(binder).places, copies = answers ? copiesIn(Object.keys(answers.values)) : {};
    var out = [], done = {};
    made.forEach(function (x) {
      if (!x.pattern || !own(copies, x.page)) { out.push(x); return; }
      if (done[x.page]) return;
      done[x.page] = true;
      var all = made.filter(function (y) { return y.pattern && y.page === x.page; });
      copies[x.page].forEach(function (copy) {
        all.forEach(function (y) {
          var one = {};
          Object.keys(y).forEach(function (k) { one[k] = y[k]; });
          one.name = copyName(y.name, y.page, copy);
          one.copy = copy;
          out.push(one);
        });
      });
    });
    return out;
  };

  /* ---- Reading what the chat gave back ---- */

  J.binderKey = function (binder) {
    var m = /^#\s.*\b(life|work)\b/im.exec(binder['contents.md'] || '');
    return m ? m[1].toLowerCase() : null;
  };

  function cleanName(name) {
    var out = String(name).toLowerCase().replace(/['\u2019]/g, '').trim().replace(/\s*([.:])\s*/g, '$1')
      .replace(/[\s_]+/g, '-').replace(/[^a-z0-9.:-]+/g, '').replace(/-{2,}/g, '-').replace(/^[-.:]+|[-.:]+$/g, '');
    return out === 'todo' ? 'to-do' : out.slice(0, 200);
  }

  function index(binder) {
    var m = model(binder), out = { names: {}, was: {}, tight: {}, pages: {}, titles: {}, patterns: {}, places: m.places };
    m.places.forEach(function (x) {
      out.names[x.name] = x;
      out.tight[x.name.replace(/-/g, '')] = x;
      (x.was || []).forEach(function (old) { out.was[old] = x.name; });
    });
    m.pages.forEach(function (p) {
      out.pages[p.slug] = true;
      out.titles[p.slug] = p.title;
      if (p.titleWords !== null) out.patterns[p.slug] = true;
    });
    return out;
  }

  /* The name of the place that was meant, or null when nothing in this binder fits. */
  function resolve(name, at) {
    var copy = '', base = name, m = /^([a-z0-9-]+):([a-z0-9-]+)(\..*)?$/.exec(name);
    if (m && own(at.patterns, m[1])) { copy = m[2]; base = m[1] + (m[3] || ''); }
    function back(place) {
      return copy && !place.shared && place.name.indexOf(base.split('.')[0] + '.') === 0 ?
        copyName(place.name, place.page, copy) : place.name;
    }
    var tight = base.replace(/-/g, '');
    if (own(at.was, base)) return at.was[base];
    if (own(at.names, base)) return back(at.names[base]);
    if (own(at.tight, tight)) return back(at.tight[tight]);
    if (own(at.pages, base)) return name;
    if (own(at.names, base + '.new')) return back(at.names[base + '.new']);
    var parts = base.split('.'), last = parts[parts.length - 1];
    if (parts.length > 1 && own(at.names, last) && at.names[last].shared) return last;
    var like = at.places.filter(function (x) {
      if (parts.length === 1) return x.name.slice(-base.length - 1) === '.' + base;
      return x.page === parts[0] && (last === 'new' ? x.kind === 'new' : x.name.slice(-last.length - 1) === '.' + last);
    });
    if (like.length === 1) return back(like[0]);
    return own(at.pages, parts[0]) ? name : null;
  }

  /* "The house: Gas shut-off: find out where it is", so the to-do says which place it was. */
  function todoLine(name, said, at) {
    var page = name.split('.')[0].split(':'), bare = name.replace(/:[a-z0-9-]+/, '');
    var place = at && own(at.names, bare) ? at.names[bare] : null;
    var label = place ? plain(place.label) : words(name.split('.').pop());
    var where = place && place.shared ? '' : page[1] ? words(page[1]) : (place && place.heading) || (at && at.titles[page[0]]) || words(page[0]);
    label = label.charAt(0).toUpperCase() + label.slice(1);
    return [where, where.toLowerCase() === label.toLowerCase() ? '' : label, said].filter(Boolean).join(': ');
  }

  function decode(value) {
    return value.replace(/\s*\\$/, '').replace(/\\([!-\/:-@\[-`{-~])/g, '$1')
      .replace(/\\u([0-9a-fA-F]{4})/g, function (all, hex) { return String.fromCharCode(parseInt(hex, 16)); });
  }
  var NOTHING = /^(skip(ped)?|later|blank|not answered( yet)?|\.\.\.|\u2026|<[^<>]*>|\[[^\[\]]*\])?\.?$/i;

  function guessKey(found, blanks) {
    var best = null, most = 0;
    Object.keys(blanks).forEach(function (key) {
      var at = index(blanks[key]);
      /* A name spelled exactly as the binder has it counts for more than one that is only close. */
      var n = found.reduce(function (sum, f) { return sum + (own(at.names, f[0]) || own(at.was, f[0]) ? 2 : f[0] !== 'to-do' && resolve(f[0], at) ? 1 : 0); }, 0);
      if (n > most) { most = n; best = key; }
    });
    return best;
  }

  /* A box with no first line, pasted after another one. It goes where the last one went, unless more of
     its lines have a place in the other binder. Null when the last binder takes none of it. */
  J.readAfter = function (text, blanks, last) {
    var same = J.readAnswers(text, blanks[last]), any = J.readAnswers(text, blanks);
    if (any.binder && any.binder !== last && any.unplaced.length < same.unplaced.length) return any;
    return Object.keys(same.values).length || same.todo.length ? same : null;
  };

  /* The chat's text as { binder, values, todo, cut, unplaced }. blanks is the blank binder, or both as
     { life: texts, work: texts }. Without it (and without J.BLANKS) nothing can be called "no place". */
  J.readAnswers = function (text, blanks) {
    blanks = blanks || J.BLANKS || null;
    if (blanks && blanks['contents.md']) { var one = {}; one[J.binderKey(blanks) || 'life'] = blanks; blanks = one; }

    var clean = String(text).replace(/^\uFEFF/, '').replace(/\r\n?|\u2028|\u2029/g, '\n')
      .replace(/[\u00a0\u2000-\u200a\u202f]/g, ' ').replace(/[\u200b-\u200d\u2060\ufffc\u0001]/g, '')
      .replace(/\uE200[^\uE201]*\uE201/g, '').replace(/\u3010[^\u3011]*\u3011/g, '')
      .replace(/:?contentReference\[[^\]]*\](\{[^}]*\})?/g, '')
      .replace(/[ \t]*\\?\[\s*cite[^\]\n]*\]/gi, '')
      .replace(/\*\*/g, '').replace(/(```|~~~)[ \t]*(text|plaintext|markdown|md)?[ \t]*(?=\n|$)|~~~|```/gi, '\n');
    var key = null;
    clean = clean.replace(/(?:(?:\\?=){3,}[ \t]*)?JUST\s+IN\s+CASE\s+ANSWERS\s*:?\s*(life|work)\b(?:[ \t]*(?:\\?=){3,})?/gi,
      function (all, k) { key = k.toLowerCase(); return '\n\u0001H\n'; })
      .replace(/(?:\\?=){3,}[ \t]*END[ \t]*(?:(?:\\?=){3,})?/gi, '\n\u0001E\n');

    /* Names that may start in the middle of a line, when lines have run together. */
    var known = { 'to-do': true }, placed = {};
    if (blanks) {
      Object.keys(blanks).forEach(function (k) {
        model(blanks[k]).places.forEach(function (x) {
          [x.name].concat(x.was || []).forEach(function (n) { known[n] = placed[n] = true; });
        });
        Object.keys(blanks[k]).forEach(function (f) { if (f !== 'contents.md') known[J.slug(f)] = true; });
      });
    }
    function pattern(names) {
      return Object.keys(names).sort(function (a, b) { return b.length - a.length; }).map(function (n) {
        return n.replace(/\./g, '\\.').replace(/-/g, '[- _]');
      }).join('|');
    }
    /* "name: what goes there = answer": the words after the colon were copied along from the list. */
    var hint = blanks ? '|(?:' + pattern(placed) + '|[a-z]+-page:[\\w-]+(?:\\.[\\w-]+)+):[ \\t]+[^=|]{0,100}?(?:\\|[^=|]{0,100}?){0,4}' : '';
    var hinted = /^([A-Za-z][\w .:'\u2019-]{0,160}?):[ \t]+[^=]{0,200}?[ \t]*(=(?!=).*)$/;
    function noHint(bit) {
      var m = hinted.exec(bit);
      if (!m) return bit;
      var name = cleanName(m[1]);
      return own(placed, name) || own(placed, name.replace(/^([a-z0-9-]+):[a-z0-9-]+/, '$1')) ? m[1] + ' ' + m[2] : bit;
    }
    var dotted = '[a-z][\\w\'\u2019-]*(?:[.:][\\w\'\u2019-]+)+';
    var loose = blanks ? '' : '|[a-z][\\w\'\u2019]*(?:-[\\w\'\u2019]+)+';
    var inside = new RegExp('(^|\\s)(?=((?:(?:' + pattern(known) + ')' + hint + '|' + dotted + loose + ')[ \\t]*=)(?!=))', 'gi');

    var found = [], last = '', emptyEnd = false;
    clean.split('\n').forEach(function (line) {
      if (line === '\u0001H') { last = 'head'; return; }
      if (line === '\u0001E') { last = 'end'; emptyEnd = false; return; }
      line = line.replace(/^\s*(?:(?:[>\u2022\u00b7\u25aa\u25e6+|]|[-*](?=\s)|\d{1,3}[.)](?=\s))\s*)+/, '').trim();
      if (/^["'`\u201c]/.test(line)) line = line.slice(1).replace(/["'`\u201d],?$/, '');
      var starts = [0], m;
      inside.lastIndex = 0;
      while ((m = inside.exec(line))) {
        var at = m.index + m[1].length;
        if (at > 0 && !/=\s*$/.test(line.slice(0, at))) starts.push(at);
        /* Past the whole name, so that "Start here.family" is not cut again at "here". */
        inside.lastIndex = at + m[2].length;
      }
      starts.forEach(function (from, i) {
        var bit = noHint(line.slice(from, starts[i + 1]).trim());
        var said = /^([A-Za-z][\w .:'\u2019-]{0,160}?)[ \t]*=(?!=)[ \t]*(.*)$/.exec(bit);
        if (!said || said[1].split(/\s+/).length > 10) return;
        var name = cleanName(said[1]), raw = said[2].trim();
        if (!name) return;
        emptyEnd = !raw;
        if (!NOTHING.test(raw)) found.push([name, decode(raw)]);
      });
    });

    if (!key && blanks) key = guessKey(found, blanks);
    var at = blanks && own(blanks, key || '') ? index(blanks[key]) : null;
    var out = { binder: key, values: {}, todo: [], cut: last === 'head' || (last !== 'end' && emptyEnd), unplaced: [] };
    var old = {};
    found.forEach(function (f) {
      var name = f[0], value = f[1];
      if (name === 'to-do') { if (out.todo.indexOf(value) < 0) out.todo.push(value); return; }
      var real = at ? resolve(name, at) : name;
      if (at && !real) {
        if (!out.unplaced.some(function (u) { return u.name === name && u.value === value; })) out.unplaced.push({ name: name, value: value });
        return;
      }
      var parts = value.split('|').map(function (p) { return p.trim(); });
      if (parts.some(function (p) { return TODO.test(p); })) {
        parts = parts.map(function (p) {
          if (!TODO.test(p)) return p;
          var line = todoLine(real, p.replace(TODO, ''), at);
          if (out.todo.indexOf(line) < 0) out.todo.push(line);
          return '';
        });
        if (!parts.some(Boolean)) return;
        value = parts.join(' | ').trim();
      }
      var place = at && own(at.names, real) ? at.names[real] : null;
      if (place && place.kind !== 'new' && place.columns.length <= 1 && twoPart(parts)) value = parts.join(' ');
      var before = at && own(at.was, name);
      if ((before || own(old, real)) && own(out.values, real)) value = together(out.values[real], value);
      if (before) old[real] = true;
      /* A name is only small letters, digits, hyphens, dots and a colon, so it can never be __proto__. */
      if (NEW.test(real)) {
        if (!own(out.values, real)) out.values[real] = [];
        if (out.values[real].indexOf(value) < 0) out.values[real].push(value);
      } else if (real !== 'constructor') out.values[real] = value;
    });
    return out;
  };

  /* ---- Putting the answers into the pages ---- */

  /* A name and a phone number given as two parts. */
  function twoPart(parts) { return parts.length === 2 && !!parts[0] && BARE_PHONE.test(parts[1]) && !BARE_PHONE.test(parts[0]); }

  /* Two lines about one person, one under the name the row used to have. The later one wins, but a
     name alone and a number alone are put together. */
  function together(first, later) {
    if (LEAVE_OUT.test(later) || NONE.test(later)) return first;
    var had = PHONE.exec(first), has = PHONE.exec(later);
    if (BARE_PHONE.test(later)) return BARE_PHONE.test(first) || LEAVE_OUT.test(first) || NONE.test(first) ? later : (had ? had[1] : first) + ' ' + later;
    if (has) return later;
    if (BARE_PHONE.test(first)) return later + ' ' + first;
    return had && had[1].indexOf(later.replace(/\.$/, '')) === 0 ? first : later;
  }

  function oneLine(value) { return String(value).replace(/\s+/g, ' ').trim(); }

  /* A value as it may stand in a page: never a link, a blank, a table edge or a hidden note of its own. */
  function safe(value, fence) {
    if (fence) return value.replace(/\[/g, '(').replace(/\]/g, ')').replace(/`{3,}/g, "'");
    return value.replace(/[\\`*\[\]|]/g, '\\$&').split(NOTE_OPEN).join('<\\!--');
  }
  function atLineStart(value) {
    return value.replace(/^([#>+-])/, '\\$1').replace(/^(\d{1,3})([.)])(\s|$)/, '$1\\$2$3');
  }

  /* Several parts where there is room for one are written with commas, never with | signs. */
  function joinParts(value) {
    value = String(value);
    if (value.indexOf('|') < 0) return value;
    var parts = value.split('|').map(oneLine);
    return twoPart(parts) ? parts.join(' ') : parts.filter(Boolean).join(', ');
  }

  /* Puts values into the blanks of one line or cell. */
  function putBlanks(text, spot, sentenceStart) {
    var out = '', done = 0;
    blanksIn(text).forEach(function (b, k) {
      var value = spot(k);
      if (value === null) return;
      var before = text.slice(0, b.start), after = text.slice(b.end);
      var starts = /[.!?]["\u201d]?\s+$/.test(before) || (sentenceStart && /^\s*(?:(?:[-*+]|\d+[.)]|#{1,6})\s+|\*+)*$/.test(before));
      if (starts && !/^\S*[@.\/]/.test(value)) value = value.charAt(0).toUpperCase() + value.slice(1);
      /* Inside a sentence the answer brings no period of its own. */
      var inside = (before.replace(/^\s*(?:(?:[-*+]|\d+[.)]|#{1,6})\s+)?/, '') + after).replace(/[\s*.:]/g, '');
      if (inside && !SHORTENED.test(value)) value = value.replace(/(?!^)[\s.]+$/, '');
      if (after[0] === '.') value = value.replace(/\.+$/, '');
      if (inside && b.words.toLowerCase() === 'how long to wait') {
        value = value.replace(/^wait\s+(?=\S)/i, '');
        if (WAITS.test(value)) value = value.charAt(0).toLowerCase() + value.slice(1);
      }
      /* "The list is In the green binder" reads wrong. Only for places, so a name keeps its capital. */
      if (inside && !starts && /^where\b|\bplace\b/i.test(b.words) && PLACED.test(value)) value = value.charAt(0).toLowerCase() + value.slice(1);
      out += text.slice(done, b.start) + (before.trim() ? value : atLineStart(value));
      done = b.end;
    });
    return out + text.slice(done);
  }

  function row(cells) {
    return '|' + cells.map(function (c) { return c ? ' ' + c + ' ' : ' '; }).join('|') + '|';
  }

  function writeCells(cells, cols, parts) {
    var open = cols.filter(function (c) { return !cells[c] || /^\[[^\[\]]+\]$/.test(cells[c]); });
    var to = parts.length === open.length && open.length < cols.length ? open : cols;
    /* More parts than cells: the extra ones join the first cell, so that the last cells stay right. */
    while (parts.length > to.length && !parts[parts.length - 1]) parts = parts.slice(0, -1);
    var extra = parts.length - to.length;
    if (extra > 0) parts = [parts.slice(0, extra + 1).filter(Boolean).join(', ')].concat(parts.slice(extra + 1));
    parts.forEach(function (part, i) { if (part) cells[to[i]] = atLineStart(safe(part, false)); });
  }

  /* A numbered list counts on from where it began, after a step was taken out. */
  function renumber(lines) {
    var next = 0;
    lines.forEach(function (line) {
      var m = /^(\d{1,3})([.)]\s.*)$/.exec(line.text);
      if (!m) { if (!line.gone) next = 0; return; }
      if (line.gone) { if (!next) next = Number(m[1]); return; }
      if (next && next !== Number(m[1])) { line.text = next + m[2]; line.changed = true; }
      next = (next || Number(m[1])) + 1;
    });
  }

  /* A heading goes when everything under it was taken out. Hidden notes do not count as something. */
  function dropHeadings(lines) {
    var marked = hideNotes(lines.map(function (l) { return l.text; }));
    var seen = marked.map(function (t) { return t.trim(); });
    var level = seen.map(function (t, i) {
      var m = !marked.fence[i] && /^(#{1,6})\s/.exec(t);
      return m ? m[1].length : 0;
    });
    for (var i = lines.length - 1; i >= 0; i--) {
      if (level[i] < 2) continue;
      var end = i + 1, taken = false, kept = false;
      for (; end < lines.length && !(level[end] && level[end] <= level[i]); end++) {
        if (!seen[end]) continue;
        if (lines[end].gone) taken = true;
        else kept = true;
      }
      if (!taken || kept) continue;
      lines[i].gone = true;
      for (var k = i + 1; k < end; k++) if (!lines[k].raw.trim()) lines[k].gone = true;
    }
  }

  function also(text, items) {
    var block = '\n## Also\n\n' + items.map(function (x) { return '- ' + x; }).join('\n') + '\n';
    var note = text.lastIndexOf('\n' + NOTE_OPEN);
    var trailing = note >= 0 && text.slice(note).trim().slice(-3) === NOTE_CLOSE;
    var head = (trailing ? text.slice(0, note) : text).replace(/\s+$/, '');
    return head + '\n' + block + (trailing ? '\n' + text.slice(note).replace(/^\n+/, '') : '');
  }

  function words(part) {
    var s = part.replace(/-/g, ' ');
    return s.charAt(0).toUpperCase() + s.slice(1);
  }

  /* One page with its answers. get(place) is the value or undefined. */
  function fillPage(m, page, get, full, lost) {
    var lines = page.lines.map(function (t) { return { text: t.replace(/\r$/, ''), raw: t, changed: false, gone: false, more: [] }; });
    var apart = page.wrapped.map(function (i) {
      var was = lines[i].text;
      lines[i].text += ' ' + lines[i + 1].text.trim();
      return { at: i, was: was };
    });
    function set(i, text) { if (text !== lines[i].text) { lines[i].text = text; lines[i].changed = true; } }
    function drop(i) { lines[i].gone = true; }
    function valueOf(key) {
      var place = m.byKey[key], v = place && (own(full, key) ? full[key] : get(place));
      if (v === undefined || v === null || (Array.isArray(v) && !v.length)) return null;
      v = oneLine(Array.isArray(v) ? v[v.length - 1] : v).split(MARK).join('');
      return v && !LEAVE_OUT.test(v) ? (NONE.test(v) ? 'None' : v) : null;
    }
    /* "leave out" takes a step or a row away. A name used on many pages only stays blank. */
    function out(key) {
      var place = m.byKey[key], v = place && !place.shared && get(place);
      return typeof v === 'string' && LEAVE_OUT.test(v.trim());
    }
    function solo(key) {
      var place = m.byKey[key], kind = place && own(J.SOLO, place.name) && J.SOLO[place.name], v = kind && get(place);
      return typeof v === 'string' && LEAVE_OUT.test(v.trim()) ? kind : '';
    }

    var byLine = {};
    page.spots.forEach(function (s) { byLine[s.line] = s; });
    Object.keys(byLine).forEach(function (n) {
      var i = Number(n), s = byLine[n], key = function (k) { return page.file + ':' + i + ':-:' + k; };
      var item = /^\s*([-*+]|\d+[.)])\s/.test(lines[i].text) || /^\s*\[[^\[\]]+\][.:]?\s*$/.test(lines[i].text);
      if (!s.fence && item && blanksIn(lines[i].text).some(function (b, k) { return out(key(k)); })) { drop(i); return; }
      if (blanksIn(lines[i].text).some(function (b, k) { return solo(key(k)) === 'staff'; })) {
        drop(i);
        if (i && !lines[i - 1].text.trim() && lines[i + 1] && !lines[i + 1].text.trim()) drop(i + 1);
        return;
      }
      var above = i ? lines[i - 1].text.trim() : '';
      var made = putBlanks(lines[i].text, function (k) {
        if (solo(key(k)) === 'second') return MARK;
        var v = valueOf(key(k));
        return v === null ? null : safe(v, s.fence);
      }, !s.fence || !above || /([.:!?]|```\w*)$/.test(above));
      if (made.indexOf(MARK) >= 0) made = withoutSentence(made);
      if (made === null) drop(i);
      else set(i, made);
    });

    page.tables.forEach(function (t) {
      var rows = t.rows.map(function (r) { return { line: r.line, cells: r.cells.slice(), was: r.cells, changed: false, gone: false }; });
      var spare = [];
      rows.forEach(function (r) {
        r.cells.forEach(function (c, col) {
          var made = putBlanks(c, function (k) {
            var at = page.file + ':' + r.line + ':' + col + ':' + k;
            if (solo(at) === 'second') return MARK;
            var v = valueOf(at);
            return v === null ? null : safe(v, false);
          }, true).split(MARK).join('None');
          if (made !== c) { r.cells[col] = made; r.changed = true; }
        });
        if (r.was.some(function (c, col) { return blanksIn(c).some(function (b, k) { return out(page.file + ':' + r.line + ':' + col + ':' + k); }); })) r.gone = true;
      });
      m.rows.forEach(function (x) {
        if (x.page !== page || x.table !== t) return;
        var r = rows.filter(function (y) { return y.line === x.line; })[0];
        if (x.spare) { spare.push({ x: x, r: r }); return; }
        /* The person's own row: the name is in its label, and only the number goes beside it. */
        if (x.person) {
          var number = full[page.file + ':' + x.line + ':' + x.cols[0]];
          if (number) { r.cells[x.cols[0]] = safe(number, false); r.changed = true; }
          return;
        }
        var v = get(x.place);
        if (v === undefined || v === null) return;
        v = String(Array.isArray(v) ? v.join(', ') : v).trim();
        if (LEAVE_OUT.test(v)) {
          /* One half of a two-pair row is emptied; the other pair stays. */
          if (x.width < t.head.length) for (var c = x.from; c < x.from + x.width; c++) { r.cells[c] = ''; r.changed = r.emptied = true; }
          else r.gone = true;
          return;
        }
        var parts = NONE.test(v) ? ['None'] : x.cols.length > 1 ? v.split('|').map(oneLine) : [oneLine(v)];
        if (!parts.some(Boolean)) return;
        writeCells(r.cells, x.cols, parts);
        r.changed = true;
      });
      /* A row that sends the reader to a page that was left out goes with the page. */
      t.head.forEach(function (name, col) {
        if (!/^page( in this binder)?$/i.test(name)) return;
        rows.forEach(function (r) { if (own(lost, plain(r.was[col]).replace(/["\u201c\u201d]/g, '').toLowerCase())) r.gone = true; });
      });
      var added = [];
      if (spare.length) {
        var v = get(spare[0].x.place);
        var list = v === undefined || v === null ? [] : [].concat(v).map(String);
        if (list.length === 1 && LEAVE_OUT.test(list[0].trim())) spare.forEach(function (s) { s.r.gone = true; });
        else list.filter(function (e) { return oneLine(e) && !LEAVE_OUT.test(e.trim()); }).forEach(function (entry, i) {
          var cols = spare[0].x.cols, parts = NONE.test(entry.trim()) ? ['None'] : entry.split('|').map(oneLine);
          var cells = i < spare.length ? spare[i].r.cells : t.head.map(function () { return ''; });
          /* The hints of an empty row go once something is written in it. */
          cols.forEach(function (c) { cells[c] = ''; });
          writeCells(cells, cols, parts);
          if (i < spare.length) spare[i].r.changed = true;
          else added.push(row(cells));
        });
      }
      /* A row labelled with a person's name does not say the name again beside it. */
      m.rows.forEach(function (x) {
        if (x.page !== page || x.table !== t || x.spare) return;
        var r = rows.filter(function (y) { return y.line === x.line; })[0], name = r.cells[x.from];
        if (!/^\[[^\[\]]+\]$/.test(r.was[x.from]) || !name) return;
        x.cols.forEach(function (c) {
          if (r.cells[c].indexOf(name) !== 0) return;
          var more = /^(?:\s*[,;:\u2013-]\s*|\s+(?=[(+\d]))(\S.*)$/.exec(r.cells[c].slice(name.length));
          if (more) { r.cells[c] = more[1]; r.changed = true; }
        });
      });
      rows.forEach(function (r) {
        /* Both halves of a two-in-one row were left out: the empty row goes too. */
        if (r.emptied && r.cells.every(function (c) { return !c; })) r.gone = true;
        if (r.gone) drop(r.line);
        else if (r.changed) set(r.line, row(r.cells));
      });
      if (added.length) lines[t.rows[t.rows.length - 1].line].more = added;
      if (rows.length && !added.length && rows.every(function (r) { return r.gone; })) { drop(t.line); drop(t.line + 1); }
    });

    apart.forEach(function (x) {
      if (lines[x.at].changed || lines[x.at].gone) lines[x.at + 1].gone = true;
      else lines[x.at].text = x.was;
    });
    if (lines.some(function (l) { return l.gone; })) { dropHeadings(lines); renumber(lines); }
    return lines.reduce(function (all, l) {
      if (!l.gone) all.push(l.changed ? l.text : l.raw);
      return all.concat(l.more);
    }, []).join('\n');
  }

  /* A name with a phone number. Where the page has room for the number, in a "Name and phone" cell or an
     empty phone cell beside the name, the sentences get the name alone. Returns the cells that keep both. */
  function splitPeople(m, values) {
    var changed = {}, full = {};
    m.places.forEach(function (x) {
      if (x.kind !== 'blank' || !own(values, x.name) || /phone/i.test(x.hint)) return;
      var said = PHONE.exec(oneLine(values[x.name]));
      if (!said) return;
      var beside = [], both = [], nameRows = [];
      x.at.forEach(function (key) {
        var k = key.split(':');
        if (k[2] === '-') return;
        m.pages.forEach(function (p) {
          if (p.file !== k[0]) return;
          p.tables.forEach(function (t) {
            var head = t.head[Number(k[2])] || '';
            if (/name/i.test(head) && /phone/i.test(head) && t.rows.some(function (r) { return r.line === Number(k[1]); })) both.push(key);
          });
        });
        m.rows.forEach(function (r) {
          if (r.person && r.page.file === k[0] && r.line === Number(k[1]) && r.cols[0] === Number(k[2])) nameRows.push(key);
          if (r.page.file === k[0] && r.line === Number(k[1]) && !r.spare && !r.person && r.cols.length === 1 && r.cols[0] === Number(k[2]) + 1 &&
              /phone/i.test(r.place.columns[0])) beside.push(r.place);
        });
      });
      var digits = said[2].replace(/\D/g, '');
      var fits = (beside.length || both.length || nameRows.length) && beside.every(function (p) {
        return !own(values, p.name) || String(values[p.name]).replace(/\D/g, '').indexOf(digits) >= 0;
      });
      if (!fits) return;
      beside.forEach(function (p) {
        if (!own(values, p.name)) changed[p.name] = /name/i.test(p.columns[0]) ? oneLine(values[x.name]) : said[2];
      });
      nameRows.forEach(function (key) { full[key] = said[2]; });
      changed[x.name] = said[1];
      both.forEach(function (key) { full[key] = oneLine(values[x.name]); });
    });
    Object.keys(changed).forEach(function (k) { values[k] = changed[k]; });
    return full;
  }

  /* For the screens. A page or a project marked left out there takes its answers with it, since they are
     no longer on the screen. They stay with the answers, so Bring it back returns them. */
  J.withoutLeft = function (values) {
    var out = {};
    Object.keys(values).forEach(function (name) {
      var page = name.split('.')[0];
      var under = [page.split(':')[0], page].some(function (p) {
        return p !== name && own(values, p) && LEAVE_OUT.test(String(values[p]).trim());
      });
      if (!under) out[name] = values[name];
    });
    return out;
  };

  /* The filled pages, contents.md included, as { 'file.md': text }. */
  J.fill = function (binder, answers) {
    var m = model(binder), values = {};
    var given = (answers && answers.values) || {};
    var one = {};
    m.places.forEach(function (x) { if (x.kind !== 'new' && x.columns.length <= 1) one[x.name] = true; });
    Object.keys(given).forEach(function (k) {
      values[k] = own(one, k.replace(/:[a-z0-9-]+/, '')) && !Array.isArray(given[k]) ? joinParts(given[k]) : given[k];
    });
    var full = splitPeople(m, values);

    var known = {}, copies = copiesIn(Object.keys(values)), out = {}, contents = binder['contents.md'];
    m.places.forEach(function (x) { known[x.name] = true; });
    function leftOut(name) {
      return own(values, name) && [].concat(values[name]).every(function (v) { return LEAVE_OUT.test(String(v).trim()); });
    }
    /* The page was left out, by its own name or by every place a chat may ask for on it. An answer that
       is still there for the page keeps it, so that nothing is lost. */
    function pageLeftOut(page, copy) {
      var here = copy ? page.slug + ':' + copy : page.slug;
      var listed = m.places.filter(function (x) { return x.page === page.slug && !x.shared && !x.private; });
      var every = listed.length && listed.every(function (x) { return leftOut(copy ? copyName(x.name, page.slug, copy) : x.name); });
      if (!leftOut(here) && !every) return false;
      return Object.keys(values).every(function (name) { return name.indexOf(here + '.') !== 0 || leftOut(name); });
    }

    function make(page, copy) {
      var here = copy ? page.slug + ':' + copy : page.slug;
      var text = fillPage(m, page, function (place) {
        var name = copy && !place.shared && place.page === page.slug ? copyName(place.name, page.slug, copy) : place.name;
        return own(values, name) ? values[name] : undefined;
      }, full, lost);
      var items = [];
      Object.keys(values).forEach(function (name) {
        var parts = name.split('.');
        if (parts[0] !== here || leftOut(name)) return;
        if (own(known, copy ? page.slug + name.slice(here.length) : name)) return;
        var label = parts.slice(1).filter(function (p) { return !/^new(-\d+)?$/.test(p); }).map(words).join(', ');
        [].concat(values[name]).forEach(function (v) {
          v = oneLine(joinParts(v));
          if (v) items.push((label ? safe(label, false) + ': ' : '') + safe(NONE.test(v) ? 'None' : v, false));
        });
      });
      return items.length ? also(text, items) : text;
    }

    function relink(file, instead) {
      if (contents === undefined) return;
      contents = contents.split('\n').reduce(function (all, line) {
        var link = /^\s*(?:[-*+]|\d+[.)])\s+\[[^\]]*\]\(\s*<?(?:\.\/)?([^)>#\s]+)/.exec(line);
        return all.concat(link && link[1] === file ? instead : [line]);
      }, []).join('\n');
    }

    function copiesOfPage(page) { return page.titleWords !== null && own(copies, page.slug) ? copies[page.slug] : null; }
    var lost = {};
    m.pages.forEach(function (page) {
      if (page.titleWords === null && pageLeftOut(page, '')) lost[page.title.toLowerCase()] = true;
    });

    m.pages.forEach(function (page) {
      var mine = copiesOfPage(page);
      if (mine ? leftOut(page.slug) : pageLeftOut(page, '')) { relink(page.file, []); return; }
      if (!mine) { out[page.file] = make(page, ''); return; }
      var links = [];
      var title = m.places.filter(function (x) {
        return x.page === page.slug && x.kind === 'blank' && x.label.toLowerCase() === String(page.titleWords).toLowerCase();
      })[0];
      mine.forEach(function (copy) {
        if (pageLeftOut(page, copy)) return;
        var file = copy.slice(0, 60) + '.md';
        if (own(binder, file) || own(out, file)) file = page.slug + '-' + copy.slice(0, 60) + '.md';
        var name = title && copyName(title.name, page.slug, copy), named = name && own(values, name);
        var heading = (named ? oneLine(values[name]) : '').replace(/[\[\]()<>\\|*`]/g, '').trim() || words(copy);
        var text = make(page, copy);
        if (!named) text = text.replace('# [' + page.titleWords + ']', function () { return '# ' + heading; });
        out[file] = text;
        links.push('- [' + heading + '](' + file + ')');
      });
      relink(page.file, links);
    });
    if (contents !== undefined) {
      /* A group in the contents with no page left in it goes too. */
      out['contents.md'] = contents === binder['contents.md'] ? contents : contents.replace(/^## .*\n\s*(?=^## |(?![\s\S]))/gm, '');
    }
    return out;
  };

  /* ---- Saving the answers ---- */

  /* Anything the reader would treat as formatting is written as \uXXXX, which it turns back. */
  function encode(value) {
    function u(c) { return '\\u' + ('000' + c.charCodeAt(0).toString(16)).slice(-4); }
    var out = String(value)
      .replace(/[\\=*~`\u0000-\u001f\u007f\u00a0\u2000-\u200d\u2028\u2029\u202f\u2060\ufeff\ufffc\u3010\ue200]/g, u)
      .replace(/\[(?=\s*cite)/gi, u).replace(/contentReference/g, function (w) { return u('c') + w.slice(1); })
      .replace(/JUST(?=\s+IN\s+CASE\s+ANSWERS)/gi, function (w) { return u(w.charAt(0)) + w.slice(1); })
      .replace(/^\s|\s$/g, u);
    return out && NOTHING.test(out) ? u(out.charAt(0)) + out.slice(1) : out;
  }

  /* The text of my-answers-life.txt. It reads back to the same answers. */
  J.writeAnswers = function (binder, answers) {
    var values = answers.values || {}, done = {}, lines = [];
    function write(name) {
      if (own(done, name) || !own(values, name)) return;
      done[name] = true;
      [].concat(values[name]).forEach(function (v) { if (String(v).trim()) lines.push(name + ' = ' + encode(v)); });
    }
    J.places(binder, answers).forEach(function (x) { write(x.name); });
    Object.keys(values).forEach(write);
    (answers.todo || []).forEach(function (t) { lines.push('to-do = ' + encode(t)); });
    (answers.unplaced || []).forEach(function (u) { lines.push(u.name + ' = ' + encode(u.value)); });
    var key = J.binderKey(binder) || answers.binder || 'life';
    return ['===== JUST IN CASE ANSWERS: ' + key + ' ====='].concat(lines, '===== END =====').join('\n') + '\n';
  };
})(globalThis.JIC = globalThis.JIC || {});
