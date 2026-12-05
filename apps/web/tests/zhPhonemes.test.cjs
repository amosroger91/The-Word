const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const ts=require('typescript');
const mod={exports:{}};
new Function('module','exports','require',ts.transpileModule(fs.readFileSync(path.join(__dirname,'../src/zhPhonemes.ts'),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020}}).outputText)(mod,mod.exports,require);
const {chinesePhonemes,syllableToIpa,numberToChinese}=mod.exports;
test('pinyin syllables map to the IPA Kokoro was trained on',()=>{
  const cases={zhong1:'ꭧʊ→ŋ',shi4:'ʂɨ↘',zi3:'ʦɨ↓',nü3:'ny↓',jun1:'ʨy→n',xue2:'ɕɥe↗',yue4:'ɥe↘',yuan2:'ɥɛ↗n',you3:'jou↓',wei4:'wei↘',gui4:'kwei↘',liu2:'ljou↗',dun4:'twə↘n',er2:'ɚ↗',ma0:'ma',yi1:'i→',wu3:'u↓',bo1:'pwo→'};
  for(const [py,ipa] of Object.entries(cases)) assert.equal(syllableToIpa(py),ipa,py);
});
test('numbers are read as Chinese numerals',()=>{
  assert.deepEqual(['3','16','20','105','110'].map(numberToChinese),['三','十六','二十','一百零五','一百一十']);
});
test('a verse becomes word groups with punctuation kept for pauses',()=>{
  const out=chinesePhonemes('起初，神创造天地。');
  assert.match(out,/^ʨʰi↓ꭧʰu→, ʂə↗n/);
  assert.match(out,/\.$/);
  assert.doesNotMatch(out,/[一-鿿]/);
});
