/* Finds life/, work/ and files/ inside whatever folder was picked or dropped. */
(function (J) {
  'use strict';
  J.BINDERS = ['life', 'work'];
  J.NAMES = { life: 'Life', work: 'Work' };
  J.MAX_FILES = 100 * 1024 * 1024;

  var WORD = /\.(docx?|pages|odt|rtf)$/i;
  J.WORD_FILE = 'This is a Word file. Save it as text.';

  function hidden(path) {
    return path.split('/').some(function (part) { return part[0] === '.' || /^(thumbs\.db|desktop\.ini)$/i.test(part); });
  }

  /* list: [{ path, file }]. Returns { binders, files, error }. */
  J.organize = function (list) {
    var items = list.map(function (x) {
      return { path: String(x.path).replace(/\\/g, '/').replace(/^\/+/, ''), file: x.file };
    });
    var roots = [];
    items.forEach(function (x) {
      var m = /^((?:.*\/)?)(life|work)\/contents\.md$/i.exec(x.path);
      if (m && !hidden(x.path) && roots.indexOf(m[1]) < 0) roots.push(m[1]);
    });
    if (!roots.length) {
      return { error: items.some(function (x) { return !hidden(x.path) && WORD.test(x.path); }) ? J.WORD_FILE : 'No life or work folder with a contents.md file is in there.' };
    }
    var mine = roots.filter(function (r) { return /(^|\/)my-kit\/$/.test(r); });
    if (mine.length) roots = mine;
    var depth = function (r) { return r.split('/').length; };
    var least = Math.min.apply(null, roots.map(depth));
    roots = roots.filter(function (r) { return depth(r) === least; });
    if (roots.length > 1) return { error: 'There is more than one kit in there. Choose my-kit, templates or example.' };

    var root = roots[0], out = { binders: {}, files: [], left: [] }, others = {};
    function leave(path, why) { out.left.push({ path: path, why: why }); }
    items.forEach(function (x) {
      if (x.path.slice(0, root.length) !== root) return;
      var rest = x.path.slice(root.length);
      if (hidden(rest)) return;
      var f = /^(?:(?:life|work)\/)?files\/(.+)$/i.exec(rest);
      if (f) { out.files.push({ name: f[1], file: x.file }); return; }
      if (/^progress\.md$/i.test(rest)) { out.progress = x.file; return; }
      var m = /^(life|work)\/([^/]+)$/i.exec(rest);
      if (!m) {
        var inside = /^(life|work)\//i.exec(rest), slash = rest.indexOf('/');
        if (inside) leave(rest, 'In a folder inside ' + J.NAMES[inside[1].toLowerCase()]);
        else if (slash < 0) leave(rest, WORD.test(rest) ? J.WORD_FILE : 'Not in Life, Work or files');
        else others[rest.slice(0, slash)] = (others[rest.slice(0, slash)] || 0) + 1;
        return;
      }
      var key = m[1].toLowerCase();
      var binder = out.binders[key] = out.binders[key] || { texts: {}, odd: [] };
      if (/\.(md|markdown)$/i.test(m[2])) binder.texts[m[2]] = x.file;
      else binder.odd.push(m[2]);
    });
    Object.keys(others).sort().forEach(function (name) {
      leave(name, 'This folder was not read, ' + others[name] + (others[name] === 1 ? ' file' : ' files'));
    });
    Object.keys(out.binders).forEach(function (key) {
      var b = out.binders[key], has = !!b.texts['contents.md'];
      if (!has) leave(J.NAMES[key], 'No contents.md, so it was not read');
      b.odd.sort().forEach(function (name) { leave(key + '/' + name, WORD.test(name) ? J.WORD_FILE : 'Not a .md file'); });
      if (!has) delete out.binders[key];
    });
    out.files.sort(function (a, b) { return a.name.localeCompare(b.name); });
    return out;
  };

  /* A binder whose texts are strings: its pages in reading order. */
  J.readBinder = function (texts) {
    var contents = J.parseContents(texts['contents.md']);
    var listed = {}, pages = {}, missing = [];
    var own = function (name) { return Object.prototype.hasOwnProperty.call(texts, name); };
    var groups = contents.groups.map(function (g) {
      return {
        name: g.name,
        pages: g.items.map(function (item) {
          var file = item.file;
          if (listed[file] || /^(checklist|progress)\.md$/i.test(file)) return null;
          listed[file] = true;
          if (!own(file)) { missing.push(item); return null; }
          if (!J.stripComments(texts[file]).trim()) { item.empty = true; missing.push(item); return null; }
          pages[J.slug(file)] = J.stripComments(texts[file]);
          return J.slug(file);
        }).filter(Boolean)
      };
    }).filter(function (g) { return g.pages.length; });
    var extra = Object.keys(texts).filter(function (name) {
      return !listed[name] && !/^(contents|checklist|progress)\.md$/i.test(name) && name[0] !== '.';
    }).sort();
    return { title: contents.title, groups: groups, pages: pages, missing: missing, extra: extra };
  };

  J.order = function (binder) {
    return binder.groups.reduce(function (all, g) { return all.concat(g.pages); }, []);
  };

  J.size = function (bytes) {
    if (bytes < 1024 * 1024) return Math.max(1, Math.round(bytes / 1024)) + ' KB';
    return (bytes / 1048576).toFixed(1) + ' MB';
  };
})(globalThis.JIC = globalThis.JIC || {});
