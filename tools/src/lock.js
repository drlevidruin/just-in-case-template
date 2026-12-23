/* The six words and the lock. Nothing here stores, sends or logs a word. */
(function (J) {
  'use strict';
  var AAD = 'just-in-case|1';
  J.ITERATIONS = 600000;

  J.canLock = function () { return !!(globalThis.crypto && globalThis.crypto.subtle); };

  J.normalize = function (text) {
    return String(text).toLowerCase().replace(/[^a-z]+/g, ' ').trim();
  };

  /* Six words, every word equally likely: numbers past the last whole run of the list are thrown away. */
  J.pickWords = function (list, fill) {
    fill = fill || function (a) { return globalThis.crypto.getRandomValues(a); };
    var limit = Math.floor(4294967296 / list.length) * list.length;
    var one = new Uint32Array(1), out = [];
    while (out.length < 6) {
      fill(one);
      if (one[0] < limit) out.push(list[one[0] % list.length]);
    }
    return out;
  };

  /* Base64 in pieces, so a large kit is never one enormous string while it is written. */
  J.b64Parts = function (bytes) {
    var parts = [], step = 24576;
    for (var i = 0; i < bytes.length; i += step) {
      parts.push(btoa(String.fromCharCode.apply(null, bytes.subarray(i, i + step))));
    }
    return parts;
  };
  J.b64 = function (bytes) { return J.b64Parts(bytes).join(''); };
  J.unb64 = function (s) {
    var bin = atob(s), out = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  };

  async function key(words, salt, iterations, use) {
    var subtle = globalThis.crypto.subtle;
    var base = await subtle.importKey('raw', new TextEncoder().encode(J.normalize(words)), 'PBKDF2', false, ['deriveKey']);
    return subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt: salt, iterations: iterations },
      base, { name: 'AES-GCM', length: 256 }, false, [use]);
  }

  /* The inside: four bytes saying how long the list is, the list as JSON, then the files end to end. */
  J.pack = function (kit, files) {
    var head = new TextEncoder().encode(JSON.stringify({
      binders: kit,
      files: files.map(function (f) { return { name: f.name, size: f.bytes.length }; })
    }));
    var total = files.reduce(function (sum, f) { return sum + f.bytes.length; }, 4 + head.length);
    var out = new Uint8Array(total), at = 4 + head.length;
    new DataView(out.buffer).setUint32(0, head.length);
    out.set(head, 4);
    files.forEach(function (f) { out.set(f.bytes, at); at += f.bytes.length; });
    return out;
  };

  J.unpack = function (bytes) {
    var length = new DataView(bytes.buffer, bytes.byteOffset).getUint32(0);
    var head = JSON.parse(new TextDecoder().decode(bytes.subarray(4, 4 + length)));
    var at = 4 + length;
    head.files.forEach(function (f) { f.bytes = bytes.subarray(at, at + f.size); at += f.size; });
    return head;
  };

  /* Returns the pieces of the JSON block that goes into the locked file. */
  J.seal = async function (plain, words, who, made) {
    var salt = globalThis.crypto.getRandomValues(new Uint8Array(16));
    var iv = globalThis.crypto.getRandomValues(new Uint8Array(12));
    var k = await key(words, salt, J.ITERATIONS, 'encrypt');
    var ct = new Uint8Array(await globalThis.crypto.subtle.encrypt(
      { name: 'AES-GCM', iv: iv, additionalData: new TextEncoder().encode(AAD) }, k, plain));
    var head = JSON.stringify({ v: 1, for: who, made: made, salt: J.b64(salt), iterations: J.ITERATIONS, iv: J.b64(iv) })
      .replace(/</g, '\\u003c');
    return [head.slice(0, -1) + ',"ct":"'].concat(J.b64Parts(ct), ['"}']);
  };

  J.open = async function (box, words) {
    if (box.v !== 1) throw new Error('version');
    var k = await key(words, J.unb64(box.salt), box.iterations, 'decrypt');
    return new Uint8Array(await globalThis.crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: J.unb64(box.iv), additionalData: new TextEncoder().encode(AAD) }, k, J.unb64(box.ct)));
  };

  J.fileName = function (who) {
    var clean = String(who).replace(/[\u0000-\u001f\u007f\\/:*?"<>|]+/g, ' ').replace(/\s+/g, ' ').replace(/^[ .]+|[ .]+$/g, '').slice(0, 60);
    return 'For ' + (clean || 'you') + '.html';
  };

  /* The locked file, as pieces for a Blob. Each gap in the template is filled once, so a name is only ever a name. */
  J.lockedFile = function (template, fonts, who, block) {
    var halves = template.split(/\{\{DATA\}\}/).map(function (half) {
      return half.replace(/\{\{(TITLE|FONTS)\}\}/g, function (all, gap) { return gap === 'TITLE' ? 'For ' + J.esc(who) : fonts; });
    });
    return [halves[0]].concat(block, [halves[1]]);
  };
})(globalThis.JIC = globalThis.JIC || {});
