// SPDX-License-Identifier: Apache-2.0
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { createDeck, addSlide, addText, validateDocument, createDemo, packSLD, renderHTML, color } from '../src/index.mjs';
const fresh = () => { const doc=createDeck('Test');addText(doc,doc.slides[0].id,'hello');return doc; };
const mutate = (fn) => {const d=fresh();fn(d);assert.throws(()=>validateDocument(d),TypeError);};
test('create editable slides with unique IDs, notes, and color',()=>{
 const d=createDeck('Hello');const s=addSlide(d,'Second',{notes:'speaker notes',background:'#FFFFFF'});const t=addText(d,s.id,'Test',{color:'#112233',bold:true});assert.equal(d.slides.length,2);assert.deepEqual(t.textRuns[0].style.foreground,color('#112233'));assert.equal(validateDocument(d),d);
});
test('bad UUID, duplicate IDs, and out-of-canvas text fail',()=>{
 mutate(d=>d.slides[0].id='bad');mutate(d=>d.slides.push(structuredClone(d.slides[0])));mutate(d=>d.slides[0].items[0].x=1900);
});
test('bad text run, non-finite geometry and unknown content fail',()=>{
 mutate(d=>d.slides[0].items[0].width=NaN);mutate(d=>d.slides[0].items[0].textRuns=[{text:'different',style:{typeface:'system',bold:false,italic:false,underline:false}}]);mutate(d=>d.slides[0].items[0].script='alert(1)');
});
test('invalid edits do not mutate the document',()=>{
 const d=fresh(),a=JSON.stringify(d);assert.throws(()=>addText(d,d.slides[0].id,'x',{x:2000}));assert.equal(JSON.stringify(d),a);assert.throws(()=>addSlide(d,'\nBad'));assert.equal(JSON.stringify(d),a);
});
test('UUID morph pairing must be distinct within a slide',()=>{
 const d=createDemo();const item=d.slides[0].items[1];d.slides[0].items[0].morphID=item.morphID;assert.throws(()=>validateDocument(d),/duplicate morph/);
});
test('transition validation and first slide guard',()=>{
 mutate(d=>d.slides[0].incomingTransition={preset:'fade',direction:'left',durationMS:450});
 const d=createDeck('Test');assert.throws(()=>addSlide(d,'Invalid',{transition:{preset:'fade',direction:'left',durationMS:1}}));assert.equal(d.slides.length,1);
});
test('ZIP contains only fixed entries, matching manifest hash and correct version',()=>{
 const d=createDemo(),b=packSLD(d);const entries=new Map();let p=0;
 while(b.readUInt32LE(p)===0x04034b50){
  assert.equal(b.readUInt16LE(p+8),0);
  const size=b.readUInt32LE(p+18),n=b.readUInt16LE(p+26),ex=b.readUInt16LE(p+28),start=p+30+n+ex;
  entries.set(b.subarray(p+30,p+30+n).toString(),b.subarray(start,start+size));p=start+size;
 }
 assert.deepEqual([...entries.keys()],['manifest.json','document.json']);const m=JSON.parse(entries.get('manifest.json'));assert.equal(m.formatVersion,28);assert.equal(m.documentSHA256,createHash('sha256').update(entries.get('document.json')).digest('hex'));assert.deepEqual(JSON.parse(entries.get('document.json')),d);
 assert.deepEqual(packSLD(d),b);assert.equal(b.readUInt32LE(p),0x02014b50);
});
test('HTML treats user text and title as inert content',()=>{
 const d=createDeck('"><script>BAD</script>');addText(d,d.slides[0].id,'<img src=x onerror=alert(1)>');const h=renderHTML(d);assert(!h.includes('<img src=x'));assert(!h.includes('<script>BAD</script>'));assert(h.includes('&lt;img'));assert(h.includes('aria-label="&quot;&gt;&lt;script&gt;'));
});
test('UTF-8 byte limit enforced',()=>{mutate(d=>d.slides[0].title='汉'.repeat(200));});
test('one slide blank archive can be generated',()=>assert(packSLD(createDeck()).length>100));
