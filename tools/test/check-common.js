/* Shared by the two check pages. */
'use strict';
var lines = [];
var back = new URLSearchParams(location.search).get('back') || '';
function result(name, ok, note) { lines.push((ok ? 'PASS  ' : 'FAIL  ') + name + (ok || !note ? '' : ': ' + note)); }
function wait(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }
async function until(test, name) {
  for (var i = 0; i < 400; i++) { if (test()) return; await wait(25); }
  throw new Error('waited too long for ' + name);
}
function report(text) {
  document.getElementById('out').textContent = text;
  fetch(back + '/done', { method: 'POST', body: text });
}
onerror = function (message) { report('CHECK CRASHED ' + message); };
async function open(src, width, height) {
  var frame = document.createElement('iframe');
  frame.width = width; frame.height = height;
  document.body.appendChild(frame);
  await new Promise(function (done) { frame.onload = done; frame.src = src; });
  await wait(200);
  var win = frame.contentWindow;
  win.errors = [];
  win.addEventListener('error', function (e) { win.errors.push(e.message); });
  win.addEventListener('unhandledrejection', function (e) { win.errors.push(String(e.reason)); });
  win.addEventListener('securitypolicyviolation', function (e) { win.errors.push('blocked ' + e.violatedDirective + ' ' + e.blockedURI); });
  return win;
}
/* Sideways scroll, small text and small buttons on what is showing. */
function looks(win, name) {
  var doc = win.document, small = [], tiny = [];
  result(name + ': no sideways scroll', doc.documentElement.scrollWidth <= win.innerWidth, doc.documentElement.scrollWidth + 'px');
  doc.querySelectorAll('button, a.btn, a.item, summary, .tabs a, input[type=text], input[type=search], textarea').forEach(function (e) {
    var box = e.getBoundingClientRect();
    if (box.height && box.height < 42) small.push(e.className + ' ' + Math.round(box.height));
  });
  result(name + ': buttons at least 42px tall', !small.length, small.slice(0, 4).join(', '));
  doc.querySelectorAll('body *:not(small):not(script):not(style)').forEach(function (e) {
    if (!e.offsetParent || e.closest('.blank') || e.closest('.sheet')) return;
    var own = Array.prototype.some.call(e.childNodes, function (n) { return n.nodeType === 3 && n.textContent.trim(); });
    if (own && parseFloat(win.getComputedStyle(e).fontSize) < 15.5) tiny.push(e.tagName + '.' + e.className);
  });
  result(name + ': text at least 16px', !tiny.length, tiny.slice(0, 4).join(', '));
}
