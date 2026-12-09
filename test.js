'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const read = f => fs.readFileSync(path.join(__dirname,f),'utf8');
const sandbox = {window:{}};
vm.runInNewContext(read('data/questions.js'),sandbox);
const {questions,groups} = sandbox.window.FORGE_STUDY_DATA;
assert.equal(questions.length,96);
assert.equal(groups.length,9);
assert.equal(new Set(questions.map(q=>q.id)).size,96);
for(const [prefix,count] of [['Д',24],['Э',72]]) {
  for(let i=1;i<=count;i++) assert.ok(questions.some(q=>q.id===prefix+'-'+String(i).padStart(2,'0')));
}
for(const g of groups) {
  assert.equal(questions.filter(q=>q.group===g.id).length,g.count);
}
for(const q of questions) {
  assert.ok(q.title.trim()&&q.answer.trim()&&q.summary.trim(),q.id);
  assert.ok(groups.some(g=>g.id===q.group),q.id);
}
new vm.Script(read('assets/app.js'));
for(const f of ['assets/style.css','assets/app.js','data/questions.js']) assert.ok(read('index.html').includes(f),f);
console.log('PASS: 96 unique questions, 9 sections, assets and JavaScript syntax.');
