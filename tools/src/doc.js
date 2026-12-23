/* The printed binder and the printed sheet of words. */
(function (J) {
  'use strict';

  /* A CSS string that nothing in a page title can break out of. */
  J.cssString = function (s) {
    return '"' + Array.from(String(s)).map(function (c) {
      return /[A-Za-z0-9 ]/.test(c) ? c : '\\' + c.codePointAt(0).toString(16) + ' ';
    }).join('') + '"';
  };

  /* What the printed contents calls a page whose title is still a blank: "A project", "A system". */
  J.standIn = function (words) {
    var m = /^name of (?:the |a |an )?(\w+)$/i.exec(words.trim());
    return m ? (/^[aeiou]/i.test(m[1]) ? 'An ' : 'A ') + m[1].toLowerCase() : words;
  };

  /* How tall the writing rows of each blank page can be and still take the same number of sheets.
     Measured by printing them. Measure again when a blank page changes. */
  J.ROOM = {
    'life/start-here': 2.65,
    'life/how-to-get-in': 2.8,
    'life/apple-and-google': 2.8,
    'life/ai-helper': 2.8,
    'life/home': 2.45,
    'life/bills': 2.8,
    'life/papers': 2.8,
    'life/photos-and-files': 2.8,
    'life/side-projects': 2.8,
    'life/project-page': 2.8,
    'life/lawyer-questions': 2.8,
    'work/first-hour': 2.8,
    'work/who-to-call': 2.45,
    'work/first-day-week-month': 2.8,
    'work/how-to-get-in': 2.8,
    'work/ai-helper': 2.8,
    'work/sign-ins': 2.8,
    'work/who-decides': 2.8,
    'work/through-the-year': 2.8,
    'work/busy-season': 2.8,
    'work/quiet-days': 2.8,
    'work/system-page': 2.8,
    'work/main-computer': 2.8,
    'work/when-someone-joins-or-leaves': 2.8,
    'work/if-we-must-close': 2.8,
    'work/bills-to-keep-paid': 2.8,
    'work/find-it-by-name': 2.8
  };

  /* The maker's name, read from the first sentences of the binder, or the blank for it. */
  J.ownerName = function (binder) {
    var found = /\bif (.+?) cannot act\./.exec(binder.pages['start-here'] || '') ||
      /something happened to (.+?), start now\./.exec(binder.pages['first-hour'] || '');
    return found ? found[1] : '[your name]';
  };

  function isBlank(key, slug, text) {
    function plain(t) { return String(t).replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n').trim(); }
    var blank = J.BLANKS && J.BLANKS[key] && J.BLANKS[key][slug + '.md'];
    return !!blank && plain(blank) === plain(text);
  }

  /* binder: from J.readBinder. Returns { html, css }. one: a single page, with no cover and no number. */
  J.binderDoc = function (key, binder, one) {
    var order = J.order(binder), name = J.NAMES[key];
    var made = order.map(function (slug) { return J.renderPage(binder.pages[slug]); });
    var number = 0;
    var html = '<article class="doc sheet cover"><h1>' + J.inline(binder.title || 'Just in Case: ' + name, { blanks: 0, noLinks: true }) + '</h1>' +
      '<p class="whole owner">' + J.inline(J.ownerName(binder), { blanks: 0, noLinks: true }) + '</p>' +
      binder.groups.map(function (g, i) {
        var first = number;
        number += g.pages.length;
        return '<section class="c' + (i % 3) + ' keep">' + (g.name ? '<h2>' + J.esc(g.name) + '</h2>' : '') +
          '<ol start="' + (first + 1) + '" style="counter-reset:step ' + first + '">' + g.pages.map(function (slug) {
            var page = made[order.indexOf(slug)];
            return '<li>' + J.esc(page.blankTitle ? J.standIn(page.title) : page.title) + '</li>';
          }).join('') + '</ol></section>';
      }).join('') + '</article>';
    if (one) html = '';
    var css = '';
    made.forEach(function (page, i) {
      var id = key + (i + 1);
      var room = J.ROOM[key + '/' + order[i]];
      var roomy = room && isBlank(key, order[i], binder.pages[order[i]]);
      html += '<article class="doc sheet' + (roomy ? ' roomy' : '') + '" style="page:' + id + (roomy ? ';--row:' + room + 'em' : '') + '">' + page.html + '</article>';
      var head = (one ? '' : (i + 1) + '.  ') + (page.blankTitle ? '______________________________' : page.title);
      css += '@page ' + id + '{@top-left{content:' + J.cssString(head) + '}@top-right{content:' + J.cssString(name) + '}}\n';
    });
    return { html: html, css: css };
  };

  /* One sheet: the file's name and the six words. Margins of 0 stop the browser adding its own header. */
  J.wordsDoc = function (words, fileName, date) {
    return {
      html: '<article class="words-sheet"><h1>' + J.esc(fileName) + (date ? '<br>' + J.esc(date) : '') + '</h1>' +
        '<p>Opens on a computer, not on a phone.</p><ol>' +
        words.map(function (w) { return '<li>' + J.esc(w) + '</li>'; }).join('') + '</ol></article>',
      css: '@page{margin:0}'
    };
  };
})(globalThis.JIC = globalThis.JIC || {});
