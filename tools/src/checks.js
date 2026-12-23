/* Looks for lines that look like a secret. It never hands back the secret itself. */
(function (J) {
  'use strict';

  /* Words that show the sentence says where a secret is kept, or who has it. */
  var ORDINARY = ('a an the is are was were be been in on at of to for with by from under inside behind near ' +
    'kept keep keeps saved stored written held found managed shared changed reset sent given set lives ' +
    'not never no none same different needed required asked ask see look call text email get use ' +
    'this that these it its our your their his her my we they you he she ' +
    'where what who how when why which if or and but then here there ' +
    'safe drawer notebook envelope folder binder cabinet desk wallet phone office home house keychain ' +
    'box book sheet paper card page list app manager vault computer ' +
    '1password lastpass bitwarden dashlane icloud google apple chrome safari keeper ' +
    'protected locked unknown blank empty written-down ' +
    'wrong right correct incorrect expired missing old new working different changed forgotten rejected').split(' ');
  var ordinary = {};
  ORDINARY.forEach(function (w) { ordinary[w] = true; });

  var KEY = 'pass[ -]?words?|pass[ -]?codes?|pass[ -]?phrase|pwd|pins?(?: (?:code|number))?|' +
    '(?:alarm|door|gate|safe|entry|lock|garage|security) (?:code|combination|combo)|wi-?fi key|recovery key|pw|pass(?=\\s*:)|cvv|(?:recovery|backup) codes?|(?:secret|api) key|two-factor secret|' +
    '(?:atm|voicemail|keypad|lock ?box) code|keypad|lock ?box|safe combo|bike lock|code (?:for|to) the (?:alarm|door|gate|safe|garage)|code to unlock [^:=.|]{0,20}phone|' +
    '(?:elevator|building|storage(?: unit)?|shed|locker|suitcase|wi-?fi)(?: lock)? (?:code|combo)|door opener code|' +
    'security answer|maiden name answer|secret word|secret_key|api token|access token|cvc';

  function looksLikeValue(value, after, direct) {
    var v = value.replace(/^["'“‘(]+/, '').replace(/["'”’)\]}.,;:!?]+$/, '');
    if (!v || v[0] === '[' || ordinary[v.toLowerCase()]) return false;
    /* A date, a price or a place to look is not a secret. */
    if (/^(\d{4}-\d\d-\d\d|\d{1,2}\/\d{1,2}\/\d{2,4}|\$?\d+\.\d\d|memorized|monthly|yearly|varies|(?:envelope|drawer|page|router|sheet|binder|folder|box)-\w+)$/i.test(v)) return false;
    if (/^\d+$/.test(v)) return v.length >= 3 && !/^\s*(digits?|characters?|letters?|numbers?|minutes?|days?|times)\b/i.test(after);
    if (/^(https?:|www\.)/i.test(v) || /^[\w.+-]+@[\w.-]+$/.test(v)) return false;
    /* Letters mixed with digits or signs. */
    if (v.length >= 4 && /[A-Za-z]/.test(v) && (/\d/.test(v) || /[!@#$%^&*=+~]/.test(v))) return true;
    /* One plain word and then nothing: "password: sunshine". */
    var alone = /^["'”’).,;!?]*\s*(\([^)]*\)\s*\.?)?$/.test(after) || /^["'”’)]*[.;,!?]\s/.test(after);
    if (/^\s+and\s+(?:the\s+)?user/i.test(after)) alone = true;
    return direct && alone && v.length >= 4;
  }

  function assigned(line) {
    var re = new RegExp('\\b(?:' + KEY + ')\\b([^:=.!?|]{0,30}?)(\\s*[:=](?!\\/\\/)\\s*|\\s+[-\\u2013\\u2014]\\s+|\\s+is\\s+|\\s+are\\s+)(\\S+)', 'ig'), m;
    while ((m = re.exec(line))) {
      /* "The password for the till is kept..." is about a place, so look at what follows "is". */
      if (/\b(where|who|whether|if)\b/i.test(m[1])) continue;
      /* A phone number after "the shared passwords:" is who to call. */
      var rest = line.slice(m.index + m[0].length - m[3].length);
      if (/^\+?(?:1[ .-])?\(?\d{3}\)?[ .-]\d{3}[ .-]?\d{4}/.test(rest)) continue;
      if (looksLikeValue(m[3], line.slice(m.index + m[0].length), true)) return true;
      re.lastIndex = m.index + 1;
    }
    return false;
  }

  function cardNumber(line) {
    var re = /(^|[^\w+.-])(\d(?:[ -]?\d){12,18})(?![\w-])/g, m;
    while ((m = re.exec(line))) {
      var d = m[2].replace(/\D/g, '');
      if (d.length < 13 || d.length > 19 || !/^[2-6]/.test(d) || /^(\d)\1+$/.test(d)) continue;
      var sum = 0;
      for (var i = 0; i < d.length; i++) {
        var n = Number(d[d.length - 1 - i]);
        if (i % 2) { n *= 2; if (n > 9) n -= 9; }
        sum += n;
      }
      if (sum % 10 === 0 && !/\b(tracking|invoice|order|reference|confirmation)\b[^\d]{0,20}$/i.test(line.slice(0, m.index + m[1].length))) return true;
    }
    return false;
  }

  var SHAPES = [
    ['an access key', /\bA3-[A-Z0-9]{5,6}(?:-[A-Z0-9]{4,6}){3,}\b/],
    ['an access key', /\b(?:authenticator|two-factor|2FA) (?:secret|key)\W+(?=[A-Z]*[2-7])[A-Z2-7]{16,}\b/i],
    ['a private key', /-----BEGIN [A-Z ]*PRIVATE KEY( BLOCK)?-----/],
    ['an access key', /\b(sk-[A-Za-z0-9_-]{20,}|(?:sk|rk)_live_[A-Za-z0-9]{16,}|AKIA[0-9A-Z]{16}|gh[pousr]_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{30,}|AIza[0-9A-Za-z_-]{35}|xox[abprs]-[A-Za-z0-9-]{10,}|SG\.[A-Za-z0-9_-]{20,}\.[A-Za-z0-9_-]{20,}|glpat-[A-Za-z0-9_-]{20,}|npm_[A-Za-z0-9]{36}|eyJ[A-Za-z0-9_-]{10,}\.eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,})/],
    ['a Social Security number', /(^|[^\w-])(?!000|666|9\d\d)\d{3}-(?!00)\d{2}-(?!0000)\d{4}(?![\w-])/],
    ['a Social Security number', /\b(SSN|social security( number)?)\b\D{0,12}\b\d{9}\b/i]
  ];

  /* Shapes the sentence reading above does not see. */
  var NUMBER = '#?(?!(?:19|20)\\d\\d\\b)\\d{3,8}(?![\\w-])(?!\\s*(?:digits?|minutes?|days?|seconds?|characters?)\\b)';
  /* Letters, a number and a sign together, such as Ledger!9. */
  var MIXED = '(?=[^\\s,;]*[A-Za-z])(?=[^\\s,;]*\\d)(?=[^\\s,;]*[!$#%^&*])[^\\s,;]{5,}';
  var WRITTEN = [
    '\\b(?:PIN|CVV|CVC|passcode|safe combo|security code|(?:alarm|door|gate|entry|garage|keypad|lock ?box|ATM|backup|elevator|building|locker|storage(?: unit)?|shed|suitcase|wi-?fi|door opener) (?:lock )?code|keypad|lock ?box|storage unit lock)\\s+' + NUMBER,
    '\\bPIN (?:for|to) (?:the |my |our )?[\\w-]+\\s+' + NUMBER,
    '\\bcombination (?:for|to) [^.\\d]{0,30}\\bis\\s+' + NUMBER,
    /* What opens it. */
    '\\b(?:opens? with|unlocks? with|disarms? with|punch in|key in|keypad\\b[^.]{0,30}\\btakes)\\s+' + NUMBER,
    '\\benter\\s+' + NUMBER + '[^.]{0,30}\\b(?:alarm|keypad|panel)\\b',
    '\\b' + NUMBER + ' is (?:the|my|our) (?:PIN|passcode|alarm code|door code|gate code)\\b',
    '\\b(?:password|passcode|PIN|alarm code|door code|gate code)\\b[^.]{0,30}\\bchanged to\\s+(?=\\S*\\d)(?!\\d+\\s*(?:digits?|characters?))[^\\s.,]{3,}',
    '\\b(?:safe|combo|combination)\\b[^.\\d]{0,30}\\b\\d{1,2}([- ])\\d{1,2}\\1\\d{1,2}(?![\\d/-])',
    '^\\W*(?:(?:alarm|safe|gate|garage|lock ?box|elevator|(?:front |back |side )?door)(?: code)?)\\s*(?:[:|]|\\s[-\\u2013\\u2014])\\s*#?(?!(?:19|20)\\d\\d\\b)\\d{4,8}#?\\s*\\|?\\s*$',
    '\\b(?:alarm|door|gate)\\s*:\\s*code\\s+' + NUMBER,
    '\\b(?:password|passcode|pw|pass),?\\s+(?!1Password\\b)(?=[^\\s.,;]*[A-Za-z])(?=[^\\s.,;]*[\\d!$#@%*])[\\w!@#$%^&*-]{6,}',
    '^\\W*(?:passwords?|logins?)\\s*:.*(?:^|\\s)' + MIXED,
    '(?:\\b(?:password|passphrase|passcode)\\s*(?::|=|\\bis\\b)\\s*)["“][^"”]{4,}["”]',
    /* A sign-in written as name and password together. */
    '(?:@[\\w-]+(?:\\.[\\w-]+)+|\\b(?:log[ -]?in|sign[ -]?in)\\b[^\\/|]{0,30}?)\\s+\\/\\s+(?=\\S*[A-Za-z])(?=\\S*[\\d!$#*])\\S{6,}',
    '@[\\w-]+(?:\\.[\\w-]+)+\\s*(?::|,|\\band\\b)\\s*' + MIXED,
    '\\bu(?:ser)?:\\s*\\S+.*\\bp(?:ass|w)?:\\s*(?=\\S*[\\d!$#])\\S{4,}',
    '\\blog[ -]?in\\s*(?::|\\bis\\b)\\s*(?=[^\\s@\\/.]*[A-Za-z])(?=[^\\s@\\/.]*\\d)(?=[^\\s@\\/.]*[!$#*_-])[^\\s@\\/.]{6,}(?![@\\/\\w])',
    '\\|\\s*[\\w.-]{2,20} \\/ (?=[^\\s|]*[A-Za-z])(?=[^\\s|]*\\d)(?=[^\\s|]*[!$#*])[^\\s|]{6,}\\s*\\|',
    '\\b(?:network|wi-?fi)\\b.{0,40}\\bkey\\s*:\\s*(?=\\S*[A-Za-z])(?=\\S*\\d)\\S{6,}'
  ].map(function (p) { return new RegExp(p, 'i'); });

  function written(line, head) {
    if (WRITTEN.some(function (re) { return re.test(line); })) return true;
    /* Four or more everyday words in a row after "recovery phrase". */
    var phrase = /\b(?:recovery|seed|backup) phrase\b[^:]{0,20}?(?::|\bis\b)\s*((?:[a-z]+[ ,]+){3,}[a-z]+)/i.exec(line);
    if (phrase && !phrase[1].split(/[ ,]+/).slice(0, 4).some(function (w) { return /^(a|an|the|is|are|in|on|at|of|to|by|with|and|see|ask|not|written|kept|stored|printed)$/i.test(w); })) return true;
    /* A list under a heading such as Passwords or Door codes. */
    if (/\b(?:door|alarm|gate|entry) codes?\b|\bPINs\b/i.test(head) && /^\s*[-+]\s+[^:]{1,30}:\s*#?(?!(?:19|20)\d\d\b)\d{3,8}#?\s*$/.test(line)) return true;
    return /\b(passwords?|passcodes?|pins|sign[ -]?ins|log[ -]?ins)\b/i.test(head) &&
      /^\s*[-+]\s+[^:]{1,30}:\s+(?!1Password\b)(?!(?:envelope|drawer|page|router|sheet|binder|folder|box)-)(?=\S*[A-Za-z])(?=\S*[\d!$#@*])\S{6,}\s*$/i.test(line) &&
      !/@[\w-]+\.|https?:/.test(line);
  }

  /* A table row or header: a cell that names a password beside a cell that holds one. */
  function tableSecrets(lines, add) {
    var names = new RegExp('\\b(?:' + KEY + ')\\b', 'i'), about = /\b(where|who|which|how|kept|keeps|has|holds)\b/i;
    var columns = null, codes = [], heads = '', rule = /^\s*\|?\s*:?-+:?\s*(\|\s*:?-+:?\s*)*\|?\s*$/;
    lines.forEach(function (line, n) {
      if (line.trim()[0] !== '|') { columns = null; codes = []; heads = ''; return; }
      var row = J.cells(line).map(function (c) { return c.replace(/[*`]/g, ''); });
      if (rule.test(line)) return;
      if (!columns && rule.test(lines[n + 1] || '')) {
        columns = row.map(function (c) { return names.test(c) && !about.test(c); });
        heads = row.join(' ');
        codes = row.map(function (c) { return /^codes?$/i.test(c); });
        return;
      }
      columns = columns || [];
      var labelled = names.test(row[0]) && !about.test(row[0]);
      row.forEach(function (cell, c) {
        var door = codes[c] && /door|alarm|gate|safe|garage|lock/i.test(row[0] + ' ' + heads) && /^#?\d{3,8}#?$/.test(cell);
        if (door || ((columns[c] || (labelled && c)) && /^\S+$/.test(cell) && looksLikeValue(cell, '', columns[c] ? /\d/.test(cell) : true))) {
          add(n + 1, 'a password or code');
        }
      });
    });
  }

  /* asIs: the text of an added file, where nothing is a hidden note. */
  J.findSecrets = function (text, asIs) {
    var lines = (asIs ? String(text).split(/\r\n?|\n/) : J.stripComments(text).split('\n')), found = [], seen = {};
    function add(line, kind) {
      if (seen[line + kind]) return;
      seen[line + kind] = true;
      found.push({ line: line, kind: kind });
    }
    var head = '';
    lines.forEach(function (raw, n) {
      var line = raw.replace(/\*\*|`|\*/g, '');
      if (/^#/.test(raw)) head = raw;
      if (assigned(line) || written(line, head)) add(n + 1, 'a password or code');
      SHAPES.forEach(function (s) { if (s[1].test(raw)) add(n + 1, s[0]); });
      if (cardNumber(raw)) add(n + 1, 'a card number');
    });
    tableSecrets(lines, add);
    return found.sort(function (a, b) { return a.line - b.line; });
  };

  /* What is typed into one box of the form, read with the words beside the box. Returns a kind, or ''. */
  J.boxSecret = function (label, value) {
    var v = String(value).trim();
    if (!v) return '';
    var own = J.findSecrets(v, true)[0];
    if (own) return own.kind;
    var keys = /\b(pass ?words?|passcodes?|pins?|codes?|combination|wi-?fi key)\b/i;
    if (!keys.test(label) || /\b(zip|area|postal|error)\b/i.test(label)) return '';
    var found = 'a password or code';
    /* Letters, a number and a sign in one word is a password wherever it is typed. */
    if (/^(?=\S*[A-Za-z])(?=\S*\d)(?=\S*[!$#%^&*@])\S{6,}$/.test(v) && !/@[\w-]+\./.test(v)) return found;
    /* A password manager is something a bill is paid for, not a password. */
    var named = String(label).replace(/\bpassword (manager|notebook)\b/ig, ' ');
    if (!keys.test(named)) return '';
    if (/^#?\d{3,8}#?$/.test(v) && !/^(19|20)\d\d$/.test(v)) return found;
    if (/(\bis|:|=)\s*#?(?!(19|20)\d\d\b)\d{3,8}#?(?![\w-])/i.test(v)) return found;
    /* "Where its passcode is written" asks for a place, so a single word there is a place or a person. */
    if (/\b(where|who|which|how|kept|written|has|holds)\b/i.test(label)) return '';
    var said = J.findSecrets(named.replace(/[:=.!?|]/g, ' ') + ': ' + v, true)[0];
    return said ? said.kind : '';
  };

  /* One line of a CSV file, cut at its commas. */
  function cut(line, at) {
    var out = [], cell = '', quoted = false;
    for (var i = 0; i < line.length; i++) {
      var c = line[i];
      if (c === '"') { if (quoted && line[i + 1] === '"') { cell += c; i++; } else quoted = !quoted; }
      else if (c === at && !quoted) { out.push(cell.trim()); cell = ''; }
      else cell += c;
    }
    out.push(cell.trim());
    return out;
  }

  /* A .txt, .md or .csv file from files/. A CSV is also read by its columns, as a password export is. */
  J.findFileSecrets = function (name, text) {
    var found = J.findSecrets(text, true);
    if (!/\.csv$/i.test(name)) return found;
    var lines = String(text).replace(/^\uFEFF/, '').split(/\r\n?|\n/);
    var at = [',', ';', '\t'].sort(function (a, b) { return lines[0].split(b).length - lines[0].split(a).length; })[0];
    var names = new RegExp('\\b(?:' + KEY + ')\\b', 'i');
    var columns = cut(lines[0], at).map(function (c) {
      c = c.replace(/_/g, ' ');
      return names.test(c) && !/\b(where|who|which|how|kept|keeps|has|holds)\b/i.test(c);
    });
    lines.slice(1).forEach(function (line, n) {
      var secret = cut(line, at).some(function (cell, c) { return columns[c] && looksLikeValue(cell, '', true); });
      if (secret && !found.some(function (f) { return f.line === n + 2; })) found.push({ line: n + 2, kind: 'a password or code' });
    });
    return found.sort(function (a, b) { return a.line - b.line; });
  };

  /* What the Check step shows for one binder. texts: { 'file.md': text }. */
  J.checkBinder = function (texts) {
    var binder = J.readBinder(texts), secrets = [], blanks = 0;
    var pages = [];
    binder.groups.forEach(function (g) {
      g.pages.forEach(function (slug) {
        var made = J.renderPage(binder.pages[slug]);
        blanks += made.blanks;
        pages.push({ slug: slug, title: made.title || slug, blanks: made.blanks });
      });
    });
    var open = [];
    Object.keys(texts).sort().forEach(function (name) {
      var broken = [];
      J.stripComments(texts[name], broken);
      broken.forEach(function (line) { open.push({ title: (J.parsePage(texts[name]).title || name).replace(/[*`]/g, ''), line: line }); });
      J.findSecrets(texts[name]).forEach(function (s) {
        var title = J.parsePage(texts[name]).title || name;
        secrets.push({ file: name, title: title.replace(/[*`]/g, ''), line: s.line, kind: s.kind });
      });
    });
    return { binder: binder, pages: pages, blanks: blanks, missing: binder.missing, extra: binder.extra, secrets: secrets, open: open };
  };
})(globalThis.JIC = globalThis.JIC || {});
