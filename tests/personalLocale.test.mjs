import test from 'node:test';
import assert from 'node:assert/strict';
import {personalLocaleEnabled,resolvePersonalLocale} from '../src/i18n/personalLocale.js';
test('production defaults to Latin and preview is opt-in',()=>{assert.equal(personalLocaleEnabled(),false);assert.equal(personalLocaleEnabled({preview:true}),true);assert.equal(personalLocaleEnabled({development:true}),true);assert.equal(resolvePersonalLocale({ready:true,userId:'a',locale:'ru'}),'uz-Latn')});
test('locale is accepted only for a ready authenticated account',()=>{const base={enabled:true,ready:true,userId:'a'};for(const locale of ['uz-Latn','uz-Cyrl','ru'])assert.equal(resolvePersonalLocale({...base,locale}),locale);assert.equal(resolvePersonalLocale({...base,locale:'invalid'}),'uz-Latn');assert.equal(resolvePersonalLocale({...base,ready:false,locale:'ru'}),'uz-Latn');assert.equal(resolvePersonalLocale({...base,userId:null,locale:'ru'}),'uz-Latn')});
