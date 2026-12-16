import {installTestCatalogs} from '../scripts/load-localization-catalogs.mjs';
import test from 'node:test';import assert from 'node:assert/strict';
import {catalogs,LOCALES,translate,validateCatalogs,normalizeLocale} from '../src/i18n/index.js';
installTestCatalogs();
test('three catalogs use identical complete keys and parameter contracts',()=>{
 assert.ok(validateCatalogs()>=50);
 for(const locale of LOCALES)assert.ok(translate(locale,'common.page',{total:3501,page:2,pages:71}).includes('3501'));
 assert.equal(translate('uz-Cyrl','nav.inventory'),'Омбор');assert.equal(translate('ru','finance.grossProfit'),'Валовая прибыль');
 assert.equal(normalizeLocale('unknown'),'uz-Latn');
 assert.throws(()=>translate('ru','nonexistent'));assert.throws(()=>translate('ru','common.page',{total:1}));
 for(const bad of ['', 'common.save', '{unexpected}']){
 const ru={...catalogs.ru,'common.save':bad};assert.throws(()=>validateCatalogs({...catalogs,ru}));
 }
 const ru={...catalogs.ru};delete ru['nav.inventory'];assert.throws(()=>validateCatalogs({...catalogs,ru}));
});
