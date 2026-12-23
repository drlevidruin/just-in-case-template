/* Reads the pages: the small part of Markdown they use, the contents list and the blanks. */
(function (J) {
  'use strict';

  J.esc = function (s) {
    return String(s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  };
  var esc = J.esc;

  /* Only these kinds of link are ever made into links. */
  J.safeHref = function (url) {
    var u = String(url).trim();
    if (/[\u0000-\u0020\u007f]/.test(u)) return null;
    return /^(https?:\/\/|mailto:|tel:)/i.test(u) ? u : null;
  };

  /* What is wrong with the six words as typed, or ''. A word can only be wrong if it is not in the list,
     or, when the words are known, not the one on the paper. */
  J.wordsProblem = function (typed, list, words) {
    if (/(?![A-Za-z])\p{L}/u.test(typed)) return 'Switch the keyboard to English.';
    var got = String(typed).toLowerCase().split(/[^a-z]+/).filter(Boolean);
    if (got.length !== 6) return 'Type six words with spaces between them.';
    for (var i = 0; i < 6; i++) if (list.indexOf(got[i]) < 0) return 'Check word ' + (i + 1) + '.';
    for (var n = 0; words && n < 6; n++) if (got[n] !== words[n]) return 'Check word ' + (n + 1) + '.';
    return '';
  };
  /* Return sends the box only when six words are in it. */
  J.sixWords = function (typed) { return String(typed).split(/[^\p{L}\p{M}]+/u).filter(Boolean).length === 6; };

  /* The first line of a message block, and whether a later line ends it. A block nothing ends is not a
     block: its words print as ordinary lines, so nothing under it is swallowed. */
  var OPENS = /^\s*```[ \t]*[\w-]*[ \t]*$/;
  function closes(lines, n) {
    for (var i = n + 1; i < lines.length; i++) if (/^\s*```/.test(lines[i])) return /^\s*```[ \t]*$/.test(lines[i]);
    return false;
  }
  /* A hidden note has its end before the next one starts. */
  function noteEnds(lines, n, from) {
    for (; n < lines.length; n++, from = 0) {
      var end = lines[n].indexOf('-->', from), again = lines[n].indexOf('<!' + '--', from);
      if (end >= 0 && (again < 0 || end < again)) return true;
      if (again >= 0) return false;
    }
    return false;
  }

  /* Takes hidden notes out and keeps the line numbers. Fenced blocks are left as they are.
     A note that is never closed stays on the page; its line number is added to broken, if given. */
  J.stripComments = function (text, broken) {
    var fence = false, note = false;
    var lines = String(text).replace(/^\uFEFF/, '').split(/\r\n?|\n/);
    return lines.map(function (line, n) {
      if (!note && fence) { if (/^\s*```[ \t]*$/.test(line)) fence = false; return line; }
      if (!note && OPENS.test(line) && closes(lines, n)) { fence = true; return line; }
      var out = '', at = 0;
      while (at < line.length) {
        if (note) {
          var end = line.indexOf('-->', at);
          if (end < 0) break;
          note = false; at = end + 3;
        } else {
          /* Inside `backticks` it is only text. */
          var found = new RegExp('`[^`]*`|<!' + '--', 'g');
          found.lastIndex = at;
          var m = found.exec(line);
          if (!m) { out += line.slice(at); break; }
          var stop = m.index + m[0].length;
          if (m[0][0] === '`') { out += line.slice(at, stop); at = stop; }
          else if (noteEnds(lines, n, stop)) { out += line.slice(at, m.index); note = true; at = stop; }
          else { if (broken) broken.push(n + 1); out += line.slice(at, stop); at = stop; }
        }
      }
      return out;
    }).join('\n');
  };

  /* Phone numbers, web addresses and email addresses written as plain words. */
  var FINDABLE = new RegExp([
    '([A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\\.[A-Za-z0-9-]+)+)',
    '((?:https?:\\/\\/|www\\.)[^\\s<>"]+|\\b(?:[A-Za-z0-9-]+\\.)+(?:com|org|net|edu|gov|io|app|co|us|uk|ca|il)\\b(?![-.]?[A-Za-z0-9])(?:\\/[^\\s<>"]*)?)',
    '((?:\\+\\d{1,3}[ .-]?)?(?:\\(\\d{3}\\)[ .-]?|\\b\\d{3}[ .-])\\d{3}[ .-]\\d{4}\\b|\\+\\d[\\d .-]{7,15}\\d\\b)'
  ].join('|'), 'g');

  /* A phone number stays on one line wherever it is printed or shown. */
  var PHONES = /(?:\+\d{1,3}[ .-]?)?(?:\(\d{3}\)[ .-]?|\b\d{3}[ .-])\d{3}[ .-]\d{4}\b|\+\d[\d .-]{7,15}\d\b/g;
  function keepPhones(html) { return html.replace(PHONES, '<span class="nw">$&</span>'); }

  /* The words around a search term, cut between words, with ... where something was cut off. */
  J.snippet = function (text, term) {
    var s = String(text).replace(/(\(\d{3}\)) (?=\d{3}-\d{4})/g, '$1\u00a0');
    var hit = Math.max(0, s.toLowerCase().indexOf(String(term).toLowerCase()));
    var from = s.lastIndexOf(' ', Math.max(0, hit - 30)) + 1, to = from + 90;
    if (to >= s.length) to = s.length;
    else {
      var space = s.lastIndexOf(' ', to);
      if (space < hit + term.length) space = s.indexOf(' ', hit + term.length);
      to = space < 0 ? s.length : space;
    }
    return (from ? '...' : '') + s.slice(from, to).replace(/[,\s]+$/, '') + (to < s.length ? '...' : '');
  };

  /* A comma after each cell of a table row that has another after it, so the cells do not run together. */
  J.rowsWithCommas = function (html) {
    function said(cell) { return cell.replace(/<[^>]*>/g, '').trim(); }
    return html.replace(/<tr>([\s\S]*?)<\/tr>/g, function (row, inside) {
      var cells = inside.match(/<t[dh][^>]*>[\s\S]*?<\/t[dh]>/g) || [];
      return '<tr>' + cells.map(function (cell, i) {
        var words = said(cell);
        if (!words || /[,.;:?!]$/.test(words) || !cells.slice(i + 1).some(said)) return cell;
        return cell.replace(/(<\/t[dh]>)$/, ',$1');
      }).join('') + '</tr>';
    });
  };

  function anchor(href, inner) {
    var away = /^https?:/i.test(href) ? ' target="_blank" rel="noopener noreferrer"' : '';
    return '<a href="' + esc(href) + '"' + away + '>' + inner + '</a>';
  }

  function autolink(text) {
    var out = '', last = 0, m;
    FINDABLE.lastIndex = 0;
    while ((m = FINDABLE.exec(text))) {
      var found = m[0], href;
      if (m[2]) found = found.replace(/[.,;:!?)\]'"]+$/, '');
      if (m[1]) href = 'mailto:' + found;
      else if (m[2]) href = /^https?:/i.test(found) ? found : 'https://' + found;
      else href = 'tel:' + found.replace(/[^\d+]/g, '');
      var safe = J.safeHref(href);
      out += esc(text.slice(last, m.index)) + (safe ? anchor(safe, esc(found)) : esc(found));
      last = m.index + found.length;
      FINDABLE.lastIndex = last;
    }
    return out + esc(text.slice(last));
  }

  function blankHtml(words, typed) {
    var wide = Math.min(34, Math.max(11, Math.ceil(words.length * 0.8)));
    /* A screen reader says it is empty, so it is not heard as a filled line. */
    /* No long line for words typed into a chat, or for the name a pen writes once on the cover. */
    var room = typed || words === 'your name' ? '' : /phone|number|address|place|where|street|email|how to reach/i.test(words) ? ' long' :
      /name|person|\bwho\b|partner|backup|workplace/i.test(words) ? ' mid' : '';
    return '<span class="blank' + room + '" role="img" aria-label="Blank: ' + esc(words) + '" style="min-width:min(' + wide + 'ch,100%)"><small>' + esc(words) + '</small></span>';
  }

  /* o.blanks counts, o.link(url) may turn a link to another page into an address. */
  J.inline = function (s, o) {
    o = o || { blanks: 0 };
    var out = '', plain = '', i = 0, m, rest;
    function flush() { if (plain) out += o.noLinks ? keepPhones(esc(plain)) : autolink(plain); plain = ''; }
    function inner(text, noLinks) {
      var was = o.noLinks;
      o.noLinks = noLinks || was;
      var made = J.inline(text, o);
      o.noLinks = was;
      return made;
    }
    while (i < s.length) {
      var c = s[i];
      rest = s.slice(i);
      if (c === '\\' && /[!-\/:-@[-`{-~]/.test(s[i + 1] || '')) { plain += s[i + 1]; i += 2; continue; }
      if (c === '`' && (m = /^`([^`]+)`/.exec(rest))) {
        flush(); out += '<code>' + esc(m[1]) + '</code>'; i += m[0].length; continue;
      }
      if (c === '[') {
        if ((m = /^\[((?:[^\[\]]|\[[^\[\]]*\])*)\]\(\s*((?:[^()\s]|\([^()\s]*\))*)\s*\)/.exec(rest))) {
          flush();
          var label = inner(m[1], true);
          var href = J.safeHref(m[2]);
          var page = !href && o.link ? o.link(m[2]) : null;
          /* On paper the address is printed after the words, or nobody could follow it. */
          var bare = function (u) { return u.replace(/^https?:\/\//i, '').replace(/^www\./i, '').replace(/\/$/, ''); };
          var said = m[1].replace(/[*`\\]/g, '').trim();
          var short = href ? (/^https?:/i.test(href) ? bare(href) : href.replace(/^(mailto|tel):/i, '')) : '';
          /* When the words are the address or the number, it is not printed a second time. */
          if (short && /^https?:/i.test(href) && bare(said).toLowerCase() === short.toLowerCase()) short = '';
          if (short && /^mailto:/i.test(href) && said.toLowerCase().indexOf(short.toLowerCase()) >= 0) short = '';
          if (short && /^tel:/i.test(href)) {
            var digits = said.replace(/\D/g, '');
            if (digits.length >= 7 && short.replace(/\D/g, '').slice(-digits.length) === digits) short = '';
          }
          /* A number or address that cannot be a link is still printed. A link to a page of the kit is not. */
          var kept = href || page || !m[2] || m[2][0] === '#' || /\.(md|markdown)(#.*)?$/i.test(m[2]) ? label : label + ' (' + esc(m[2]) + ')';
          /* A function, so that a $ in an address stays a $. */
          out += href ? anchor(href, label).replace('<a ', function () { return short ? '<a data-short="' + esc(short) + '" ' : '<a '; }) : page ? '<a href="' + esc(page) + '">' + label + '</a>' : kept;
          i += m[0].length; continue;
        }
        if ((m = /^\[([^\[\]]*[^\[\]\s][^\[\]]*)\]/.exec(rest))) {
          flush(); out += blankHtml(m[1].trim()); o.blanks++; i += m[0].length; continue;
        }
      }
      if (c === '*') {
        if ((m = /^\*\*(\S(?:[\s\S]*?\S)??)\*\*/.exec(rest))) {
          flush(); out += '<strong>' + inner(m[1]) + '</strong>'; i += m[0].length; continue;
        }
        if ((m = /^\*([^*\s](?:[^*]*[^*\s])?)\*/.exec(rest))) {
          flush(); out += '<em>' + inner(m[1]) + '</em>'; i += m[0].length; continue;
        }
      }
      plain += c; i++;
    }
    flush();
    return out;
  };

  function cells(line) {
    var s = line.trim().replace(/^\|/, '').replace(/([^\\])\|$/, '$1').replace(/^\|$/, '');
    var out = [], cell = '';
    for (var i = 0; i < s.length; i++) {
      if (s[i] === '\\' && s[i + 1] === '|') { cell += '|'; i++; }
      else if (s[i] === '|') { out.push(cell.trim()); cell = ''; }
      else cell += s[i];
    }
    out.push(cell.trim());
    return out;
  }
  J.cells = cells;

  /* Lines of a fenced block become paragraphs. A numbered or dashed line keeps its own line. */
  function paragraphs(lines) {
    var out = [], now = '';
    lines.forEach(function (line) {
      var text = line.trim();
      if (!text) { if (now) out.push(now); now = ''; return; }
      now += !now ? text : (/^(\d+[.)]|-)\s/.test(text) ? '\n' : ' ') + text;
    });
    if (now) out.push(now);
    return out;
  }

  var TABLE_RULE = /^\s*\|?\s*:?-+:?\s*(\|\s*:?-+:?\s*)*\|?\s*$/;

  J.parsePage = function (md) {
    var lines = J.stripComments(md).split('\n');
    var page = { title: '', meta: '', sections: [{ head: null, blocks: [] }] };
    var blocks = page.sections[0].blocks, ask = null, i = 0, m;
    function add(block) { (ask ? ask.blocks : blocks).push(block); }
    function listOf(type, start) {
      var list = ask ? ask.blocks : blocks, last = list[list.length - 1];
      if (last && last.type === type && last.open) return last;
      var made = { type: type, items: [], start: start, open: true };
      list.push(made);
      return made;
    }
    function close() {
      var list = ask ? ask.blocks : blocks;
      if (list.length) list[list.length - 1].open = false;
    }
    while (i < lines.length) {
      var line = lines[i], text = line.trim();
      if (!text) { i++; continue; }
      if (OPENS.test(line)) {
        /* A block that nothing ends: only its opening line is dropped. */
        if (!closes(lines, i)) { i++; continue; }
        var held = [];
        for (i++; i < lines.length && !/^\s*```\s*$/.test(lines[i]); i++) held.push(lines[i]);
        i++;
        add({ type: 'message', paras: paragraphs(held) });
        continue;
      }
      if ((m = /^#\s+(.*)$/.exec(text)) && !page.title) { page.title = m[1]; i++; continue; }
      if ((m = /^##\s+(.*)$/.exec(text))) {
        ask = null;
        var section = { head: m[1], blocks: [] };
        page.sections.push(section);
        blocks = section.blocks;
        i++; continue;
      }
      if ((m = /^#{1,6}\s+(.*)$/.exec(text))) {
        ask = null;
        var problem = { type: 'problem', q: m[1], blocks: [] };
        blocks.push(problem);
        ask = problem;
        i++; continue;
      }
      if (/^>/.test(text)) {
        var said = text.replace(/^>\s?/, '');
        if (!page.meta && page.sections.length === 1 && !blocks.length) page.meta = said;
        else add({ type: 'p', text: said, note: true });
        i++; continue;
      }
      if (text[0] === '|' && TABLE_RULE.test(lines[i + 1] || '')) {
        var head = cells(text), rows = [];
        for (i += 2; i < lines.length && lines[i].trim()[0] === '|'; i++) {
          var row = cells(lines[i]);
          while (row.length < head.length) row.push('');
          /* A stray bar makes one cell too many. It joins the last cell, so no words are lost. */
          if (row.length > head.length) row.splice(head.length - 1, row.length, row.slice(head.length - 1).filter(Boolean).join(' | '));
          rows.push(row);
        }
        add({ type: 'table', head: head, rows: rows, facts: head.every(function (h) { return !h; }) });
        continue;
      }
      if (/^(-{3,}|\*{3,})$/.test(text)) { close(); i++; continue; }
      var under = /^(\s{2,}|\t)/.test(line);
      if ((m = /^[-*+]\s+\[([ xX])\](?:\s+(.*))?$/.exec(text))) {
        listOf('check').items.push({ text: m[2] || '', done: m[1] !== ' ', sub: under }); i++; continue;
      }
      if ((m = /^[-*+](?:\s+(.*))?$/.exec(text))) { listOf('ul').items.push({ text: m[1] || '', sub: under }); i++; continue; }
      if ((m = /^(\d{1,3})[.)](?:\s+(.*))?$/.exec(text))) {
        listOf('ol', Number(m[1])).items.push({ text: m[2] || '' }); i++; continue;
      }
      var list = (ask ? ask.blocks : blocks).slice(-1)[0];
      if (/^\s{2,}/.test(line) && list && list.open && list.items) {
        list.items[list.items.length - 1].text += ' ' + text; i++; continue;
      }
      close();
      add({ type: 'p', text: text });
      i++;
    }
    return page;
  };

  function weight(block) {
    if (block.type === 'table') return block.rows.length + 1;
    if (block.items) return block.items.length;
    if (block.type === 'message') return block.paras.join(' ').length / 70 + block.paras.length;
    if (block.type === 'problem') return 3;
    return 1 + block.text.length / 80;
  }

  /* A blank that is all there is in its cell or line can run the full width on paper. */
  function whole(text, more) {
    var names = (more ? more + ' ' : '') + (/^\s*\[[^\[\]]+\][.:]?\s*$/.test(text) ? 'whole' : '');
    return names ? ' class="' + names.trim() + '"' : '';
  }

  function blockHtml(b, o) {
    function t(s) { return J.inline(s, o); }
    if (b.type === 'p') return (b.note ? '<p class="meta">' : '<p' + whole(b.text) + '>') + t(b.text) + '</p>';
    if (b.type === 'ul') return '<ul>' + b.items.map(function (x) { return '<li' + whole(x.text, x.sub && 'sub') + '>' + t(x.text) + '</li>'; }).join('') + '</ul>';
    if (b.type === 'ol') {
      return '<ol start="' + b.start + '" style="counter-reset:step ' + (b.start - 1) + '">' +
        b.items.map(function (x) { return '<li>' + t(x.text) + '</li>'; }).join('') + '</ol>';
    }
    if (b.type === 'check') {
      return '<ul class="check">' + b.items.map(function (x) {
        return '<li' + whole(x.text, x.sub && 'sub') + '><span class="box' + (x.done ? ' done' : '') + '" role="img" aria-label="' +
          (x.done ? 'Done' : 'To do') + '"></span>' + t(x.text) + '</li>';
      }).join('') + '</ul>';
    }
    if (b.type === 'problem') {
      return '<div class="ask"><h3' + whole(b.q) + '>' + t(b.q) + '</h3>' + b.blocks.map(function (x) { return blockHtml(x, o); }).join('') + '</div>';
    }
    if (b.type === 'message') {
      var n = o.messages.push(b.paras.join('\n\n')) - 1;
      return '<div class="msg" data-message="' + n + '">' + b.paras.map(function (p) {
        return '<p>' + keepPhones(esc(p)).replace(/\[([^\[\]]*[^\[\]\s][^\[\]]*)\](?!\()/g, function (all, words) {
          o.blanks++;
          return blankHtml(words.replace(/&#39;/g, "'").replace(/&quot;/g, '"').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>'), true);
        }) + '</p>';
      }).join('') + '</div>';
    }
    /* A row with nothing in it is a spare line to write on, not a blank left over. */
    var used = b.rows.some(function (r) { return r.some(Boolean); });
    function cell(value) {
      if (value) return t(value);
      return '';
    }
    b.rows.forEach(function (r) {
      if (used && !r.some(Boolean)) return;
      r.forEach(function (value) { if (!value) o.blanks++; });
    });
    var headed = b.facts ? '' : '<thead><tr>' + b.head.map(function (h) { return '<th scope="col">' + t(h) + '</th>'; }).join('') + '</tr></thead>';
    /* Two columns that hold a label and a line to write a name, or a place, on. */
    var kind = b.head.length === 2 && /^(name and phone|where or who)$/i.test(b.head[1]) ? ' lines' :
      b.head.length === 4 && b.head[0] && b.head[0] === b.head[2] && b.head[1] === b.head[3] ? ' pairs' : '';
    return '<table class="' + (b.facts ? 'facts' : 'data') + ' cols-' + b.head.length + kind + '">' + headed + '<tbody>' +
      b.rows.map(function (r) {
        return '<tr>' + r.map(function (value, c) {
          /* In a paired table the third cell is a label too, so it is not named. */
          var label = !b.facts && c && b.head[c] && !(c === 2 && kind === ' pairs') ? ' data-label="' + esc(b.head[c].replace(/[*`\[\]]/g, '')) + '"' : '';
          return '<td' + label + (value ? whole(value) : ' class="empty"') + '>' + cell(value) + '</td>';
        }).join('') + '</tr>';
      }).join('') + '</tbody></table>';
  }

  /* One page as HTML. Returns { title, html, blanks, messages }. */
  J.renderPage = function (md, opts) {
    var page = J.parsePage(md), o = { blanks: 0, link: opts && opts.link, messages: [] };
    var html = '<h1>' + J.inline(page.title, o) + '</h1>';
    if (page.meta) html += '<p class="meta">' + J.inline(page.meta, o) + '</p>';
    var colour = 0;
    page.sections.forEach(function (s) {
      if (s.head === null) {
        if (s.blocks.length) html += '<div class="intro">' + s.blocks.map(function (b) { return blockHtml(b, o); }).join('') + '</div>';
        return;
      }
      var head = '<h2>' + J.inline(s.head, o) + '</h2>';
      var parts = s.blocks.map(function (b) { return blockHtml(b, o); });
      var total = s.blocks.reduce(function (sum, b) { return sum + weight(b); }, 0);
      var first = s.blocks[0];
      /* A heading never sits alone at the foot of a sheet. */
      if (first && weight(first) <= 9) parts[0] = '<div class="keep">' + head + parts[0] + '</div>';
      else parts.unshift(head);
      html += '<section class="c' + (colour++ % 3) + (total <= 9 ? ' keep' : '') + '">' + parts.join('') + '</section>';
    });
    var plain = page.title.replace(/[*`]/g, '').replace(/\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/\[([^\]]*)\]/g, '$1');
    return { title: plain, blankTitle: /^\s*\[[^\]]*\]\s*$/.test(page.title), html: html, blanks: o.blanks, messages: o.messages };
  };

  /* contents.md: a title, groups, and the pages of each group in reading order. */
  J.parseContents = function (md) {
    var out = { title: '', groups: [] }, group = null;
    J.stripComments(md).split('\n').forEach(function (line) {
      var text = line.trim(), m;
      if ((m = /^#\s+(.*)$/.exec(text))) out.title = out.title || m[1];
      else if ((m = /^#{2,}\s+(.*)$/.exec(text))) out.groups.push(group = { name: m[1], items: [] });
      else if ((m = /^(?:[-*+]|\d+[.)])\s+\[([^\]]*)\]\(\s*<?([^)>]*?)>?\s*\)/.exec(text))) {
        if (!group) out.groups.push(group = { name: '', items: [] });
        group.items.push({ title: m[1], file: m[2].replace(/^\.\//, '').replace(/#.*$/, '') });
      }
    });
    return out;
  };

  J.slug = function (file) { return file.replace(/\.(md|markdown)$/i, ''); };
})(globalThis.JIC = globalThis.JIC || {});
