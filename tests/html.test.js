import { test } from 'node:test';
import assert from 'node:assert/strict';
import { html, raw, esc } from '../js/lib/html.js';

test('esc escapes html special chars', () => {
  assert.equal(esc(`<img src=x onerror="a">&'`), '&lt;img src=x onerror=&quot;a&quot;&gt;&amp;&#39;');
  assert.equal(esc(null), '');
  assert.equal(esc(0), '0');
});

test('html escapes interpolations but not raw or nested html', () => {
  const name = '<b>x</b>';
  const inner = html`<i>${name}</i>`;
  assert.equal(String(html`<p>${name}</p>${raw('<br>')}${inner}`), '<p>&lt;b&gt;x&lt;/b&gt;</p><br><i>&lt;b&gt;x&lt;/b&gt;</i>');
});

test('html joins arrays and skips null/false', () => {
  const items = ['a', '<b>'].map((x) => html`<li>${x}</li>`);
  assert.equal(String(html`<ul>${items}${false}${null}${undefined}</ul>`), '<ul><li>a</li><li>&lt;b&gt;</li></ul>');
});
