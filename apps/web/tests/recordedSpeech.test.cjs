const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const ts=require('typescript');

function load(){
  const source=fs.readFileSync(path.join(__dirname,'../src/recordedSpeech.ts'),'utf8').replace(/import\.meta\.env/g,'__env');
  const exports={};
  vm.runInNewContext(ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020}}).outputText,
    {exports,require,Blob,URL,DataView,Uint8Array,Float32Array,Promise,Math,Object,Number,String,Boolean,Map,Error,__env:{}});
  return exports;
}
const R=load();
const plain=v=>JSON.parse(JSON.stringify(v)); // values from the vm realm have their own Array prototype
const index={version:1,duration:10,intro:[0,1.5],verses:{'1':[1.85,4],'2':[4.35,7],'16':[7.35,10]},missing:[]};
const manifest={version:1,chapters:{'kjv/male':{'43':[3]}}};

function harness({bases=['https://hf.example/','https://app.example/audio/'],manifests={},files={}}={}){
  const fetched=[];
  const json=(v)=>({ok:true,json:async()=>v,clone(){return this;},arrayBuffer:async()=>new ArrayBuffer(8)});
  const deps={bases,
    fetch:async(url)=>{fetched.push(url);
      if(url.endsWith('manifest.json')){const m=manifests[url];return m?json(m):{ok:false};}
      if(files[url])return files[url]();
      return {ok:false};},
    decode:async()=>({sampleRate:100,samples:Float32Array.from({length:1000},(_,i)=>i/1000)}),
  };
  return {synth:R.createRecordedSynthesizer(deps),fetched};
}

test('chapter keys and manifest lookup follow the published layout',()=>{
  assert.equal(R.chapterKey('kjv','male',43,3),'kjv/male/43/003');
  assert.equal(R.hasChapter(manifest,'kjv','male',43,3),true);
  assert.equal(R.hasChapter(manifest,'kjv','female',43,3),false);
  assert.equal(R.hasChapter(manifest,'kjv','male',43,4),false);
  assert.equal(R.hasChapter(null,'kjv','male',43,3),false);
});
test('a verse window is the verse alone unless the chapter is being announced',()=>{
  assert.deepEqual(plain(R.verseWindow(index,16)),[7.35,10]);
  assert.deepEqual(plain(R.verseWindow(index,1,'verse')),[1.85,4]);
  assert.deepEqual(plain(R.verseWindow(index,1,'chapter')),[0,4]);
  assert.deepEqual(plain(R.verseWindow({...index,intro:null},1,'chapter')),[1.85,4]);
  assert.equal(R.verseWindow(index,5),null);
});
test('a slice is cut by sample and encoded as a 16-bit mono WAV',()=>{
  const audio={sampleRate:100,samples:new Float32Array(1000).fill(0.5)};
  const slice=R.sliceWindow(audio,[1.85,4]);assert.equal(slice.length,400-185);
  const wav=R.encodeWav(Float32Array.from([0,1,-1,2]),24000);const view=new DataView(wav.buffer);
  assert.equal(String.fromCharCode(...wav.subarray(0,4)),'RIFF');assert.equal(String.fromCharCode(...wav.subarray(8,12)),'WAVE');
  assert.equal(view.getUint32(24,true),24000);assert.equal(view.getUint16(34,true),16);assert.equal(view.getUint32(40,true),8);
  assert.equal(view.getInt16(46,true),0x7fff);assert.equal(view.getInt16(48,true),-0x8000);assert.equal(view.getInt16(50,true),0x7fff);
});
test('the configured host is tried before the bundled audio folder',()=>{
  assert.deepEqual(plain(R.recordedBases({VITE_RECORDED_AUDIO_BASE:'https://huggingface.co/datasets/amosroger91/the-word-audio/resolve/main',BASE_URL:'/the-word/'},'https://x.example/app')),['https://huggingface.co/datasets/amosroger91/the-word-audio/resolve/main/','https://x.example/the-word/audio/']);
  assert.deepEqual(plain(R.recordedBases({BASE_URL:'/'},'https://x.example/')),['https://x.example/audio/']);
  assert.deepEqual(plain(R.recordedBases({VITE_RECORDED_AUDIO_BASE:'none',BASE_URL:'/'},'https://x.example/')),['https://x.example/audio/']);
});
test('a recorded verse is served from whichever host lists the chapter, and the chapter is fetched once',async()=>{
  const base='https://app.example/audio/';
  const files={[`${base}kjv/male/43/003.json`]:()=>({ok:true,json:async()=>index,clone(){return this;}}),
    [`${base}kjv/male/43/003.opus`]:()=>({ok:true,arrayBuffer:async()=>new ArrayBuffer(8),clone(){return this;}})};
  const {synth,fetched}=harness({manifests:{[`${base}manifest.json`]:manifest},files});
  const blob=await synth.synthesize({translationId:'kjv',bookId:43,chapter:3,verse:16},'male');
  assert.ok(blob);assert.equal(blob.type,'audio/wav');assert.equal(blob.size,44+(1000-735)*2);
  const intro=await synth.synthesize({translationId:'kjv',bookId:43,chapter:3,verse:1,announce:'chapter'},'male');
  assert.equal(intro.size,44+400*2);
  assert.equal(fetched.filter(u=>u.endsWith('.opus')).length,1);
  assert.equal(fetched.filter(u=>u.startsWith('https://hf.example/')&&!u.endsWith('manifest.json')).length,0);
});
test('no recording, a missing verse, or a failed download resolves to null so the caller can fall back',async()=>{
  const base='https://app.example/audio/';
  const {synth}=harness({manifests:{[`${base}manifest.json`]:manifest}});
  assert.equal(await synth.synthesize({translationId:'kjv',bookId:43,chapter:4,verse:1},'male'),null);
  assert.equal(await synth.synthesize({translationId:'kjv',bookId:43,chapter:3,verse:1},'female'),null);
  assert.equal(await synth.synthesize({translationId:'kjv',bookId:43,chapter:3,verse:1},'male'),null); // files 404
  const offline=R.createRecordedSynthesizer({bases:[base],fetch:async()=>{throw new Error('offline');},decode:async()=>{throw new Error('no');}});
  assert.equal(await offline.synthesize({translationId:'kjv',bookId:43,chapter:3,verse:1},'male'),null);
  assert.equal(await offline.prewarm(),false);
});
test('the next chapter is prefetched near the end of a chapter',async()=>{
  const base='https://app.example/audio/';const m={version:1,chapters:{'kjv/male':{'43':[3,4]}}};
  const file=(v)=>()=>({ok:true,json:async()=>v,arrayBuffer:async()=>new ArrayBuffer(8),clone(){return this;}});
  const files={};for(const c of ['003','004'])for(const ext of ['json','opus'])files[`${base}kjv/male/43/${c}.${ext}`]=file(index);
  const {synth,fetched}=harness({bases:[base],manifests:{[`${base}manifest.json`]:m},files});
  await synth.synthesize({translationId:'kjv',bookId:43,chapter:3,verse:1},'male');
  await new Promise(r=>setImmediate(r));await new Promise(r=>setImmediate(r));
  assert.ok(fetched.includes(`${base}kjv/male/43/004.opus`));
});
