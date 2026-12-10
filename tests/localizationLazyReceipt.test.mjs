import test from 'node:test';import assert from 'node:assert/strict';import {readFileSync} from 'node:fs';
import {loadLocale,catalogs,translate,validateCatalogs,LOCALES} from '../src/i18n/index.js';
import {receiptHtml} from '../src/pages/posPro/receiptFormat.js';
import {customerDisplaySnapshot,openCustomerDisplay} from '../src/pages/posPro/customerDisplay.js';
import {paymentPlan} from '../src/pages/posPro/model.js';
import {JSDOM} from 'jsdom';
test('optional catalogs load only on demand, reject incomplete data, deduplicate and retry',async()=>{
 assert.deepEqual(Object.keys(catalogs),['uz-Latn']);
 let calls=0;const read=url=>{calls++;return JSON.parse(readFileSync(url,'utf8'))};
 await assert.rejects(loadLocale('ru',async()=>({'nav.dashboard':'broken'})),/keys differ/);
 assert.equal(catalogs.ru,undefined);assert.throws(()=>translate('ru','nav.dashboard'),/not loaded/);
 const first=loadLocale('ru',read),second=loadLocale('ru',read);assert.equal(first,second);await first;assert.equal(calls,1);
 await loadLocale('ru',()=>{throw Error('must use cached catalog')});
 await loadLocale('uz-Cyrl',read);assert.equal(calls,2);assert.equal(validateCatalogs(),396);
 await assert.rejects(loadLocale('unknown'),/Unknown locale/);
});
test('payment errors and receipt/display outputs use semantic localized text without mutating amounts or identity',async()=>{
 for(const locale of LOCALES)await loadLocale(locale,url=>JSON.parse(readFileSync(url,'utf8')));
 const sale={id:'RECEIPT-1',items:[{name:'Olma <b>SAFE</b>',quantity:2,finalPrice:6000,unit:'kg'}],total:12000,paymentMethod:'cash',paymentBreakdown:{cash:12000},customer:{name:'Ali'},returnedTotal:2000};
 const original=JSON.stringify(sale);
 for(const locale of LOCALES){
  const markup=receiptHtml(sale,{locale,footer:'CUSTOM FOOTER',business:'Market'}),doc=new JSDOM(markup).window.document;
  assert.equal(doc.documentElement.lang,locale);
  assert.equal(doc.querySelector('.grand span').textContent,translate(locale,'receipt.total'));
  assert.ok(doc.body.textContent.includes(translate(locale,'receipt.nonFiscal')));
  assert.ok(doc.body.textContent.includes('Olma <b>SAFE</b>'));
  assert.equal(doc.querySelector('.item-name b'),null);
  assert.ok(doc.body.textContent.includes('CUSTOM FOOTER'));assert.ok(doc.body.textContent.includes('Ali'));
  assert.match(doc.querySelector('.grand b').textContent,/12[ ,\u00a0\u202f]000/);
  assert.equal(JSON.stringify(sale),original);
  const snapshot=customerDisplaySnapshot({locale,cart:[{name:'Olma',cartQty:2,sellPrice:6000}],confirmedSale:null});
  const dom=new JSDOM('<html><head></head><body></body></html>');const handle=openCustomerDisplay({open:()=>({document:dom.window.document,close(){},focus(){},closed:false})},locale);
  assert.ok(handle.update(snapshot));assert.equal(dom.window.document.documentElement.lang,locale);assert.ok(dom.window.document.body.textContent.includes(translate(locale,'display.purchases')));
  assert.ok(dom.window.document.body.textContent.includes('Olma'));dom.window.close();doc.defaultView.close();
 }
 assert.throws(()=>paymentPlan({method:'cash',total:100,tendered:50}),{code:'payment.insufficientCash'});
 assert.equal(paymentPlan({method:'cash',total:100,tendered:150}).change,50);
});
