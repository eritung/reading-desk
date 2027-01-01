import test from 'node:test';
import assert from 'node:assert/strict';
import { cleanIsbn, parseNcl } from '../src/books.js';
import { cleanBook, cleanNote } from '../src/worker.js';

test('isbn: hyphens, ISBN-10, wrong check digit, other barcodes', () => {
  assert.equal(cleanIsbn('978-626-93373-1-6'), '9786269337316');
  assert.equal(cleanIsbn('9573317249'), '9789573317241');
  assert.equal(cleanIsbn('9786269337317'), '');
  assert.equal(cleanIsbn('4710088412345'), '');
});
test('NCL record: takes the edition whose ISBN was asked for', () => {
  const html = `<table><tr><td aria-label="書名">書名</td><td>少女神隱記</td></tr><tr><td aria-label="作者">作者</td><td>希文著</td></tr><tr><td aria-label="出版機構">出版機構</td><td>飛地&amp;出版</td></tr></table>
  <table><tr><td aria-label="ISBN(裝訂方式)">978-986-00-0000-0 (精裝)</td><td aria-label="出版年月">114/01</td></tr>
  <tr><td aria-label="ISBN(裝訂方式)">978-626-93373-1-6 (平裝)</td><td aria-label="出版年月">115/10</td><td aria-label="封面"><img src="images/no_cover.jpg"></td></tr></table>`;
  const b = parseNcl(html, '9786269337316');
  assert.deepEqual([b.title, b.author, b.publisher, b.pub_year, b.cover], ['少女神隱記', '希文', '飛地&出版', '2026', '']);
  assert.equal(parseNcl(html, '9789573317241'), null);
});
test('input is cleaned', () => {
  const b = cleanBook({ id: 'abcd', title: ' x ', status: 'zzz', rating: 99, months: '2024-11, 2025-13,2024-未知', cover: 'javascript:alert(1)', isbn: '1' });
  assert.deepEqual([b.title, b.status, b.rating, b.months, b.cover, b.isbn], ['x', 'want', 5, '2024-11,2024-未知', '', '']);
  assert.throws(() => cleanBook({ id: 'abcd', title: '' }));
  assert.throws(() => cleanNote({ id: 'abcd', book_id: '../x', text: 'a' }));
});
