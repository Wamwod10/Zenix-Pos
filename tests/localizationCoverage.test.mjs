import {installTestCatalogs} from '../scripts/load-localization-catalogs.mjs';
import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';
import {auditLocalization,candidates,migratedFiles} from '../scripts/audit-localization.mjs';
import {translate,LOCALES} from '../src/i18n/index.js';
import {localizedAuthError} from '../src/i18n/authErrors.js';
import {newPasswordError} from '../src/utils/passwordPolicy.js';
import {formatPrice} from '../src/utils/formatPrice.js';
installTestCatalogs();
test('literal semantic keys used by UI exist in all three catalogs',()=>{
 const report=auditLocalization();assert.deepEqual(report.unknownKeys,[]);assert.ok(report.keys>=279);
 assert.ok(report.files>0);assert.ok(report.untranslated.length>0,'Legacy candidate inventory must remain visible until migration is finished');
});
test('migrated UI files contain no obvious remaining literal labels (heuristic)',()=>{
 for(const file of migratedFiles){
  const source=fs.readFileSync(new URL('../'+file,import.meta.url),'utf8');
  // The scanner deliberately recognizes only direct text/attribute literals; it
  // is a regression check, not proof of full language or runtime coverage.
  const findings=candidates(source).filter(x=>!/^[-+!()[\].\w\s]+$/.test(x.text)||/\s/.test(x.text));
  assert.deepEqual(findings,[],file);
 }
});
test('auth messages are localized without exposing raw foreign server details',()=>{
 for(const locale of LOCALES){assert.equal(newPasswordError('short',12,locale),translate(locale,'auth.passwordMin',{min:12}));assert.equal(newPasswordError('ў'.repeat(37),8,locale),translate(locale,'auth.passwordBytes'));}
 assert.equal(localizedAuthError('ru',{code:'INVALID_CREDENTIALS',message:'private server text'},'auth.failed'),translate('ru','auth.invalidCredentials'));
 assert.equal(localizedAuthError('uz-Cyrl',{code:'OTP_REQUIRED'},'register.failed'),translate('uz-Cyrl','register.otpRequired'));
 assert.equal(localizedAuthError('ru',{message:'private server text'},'auth.failed'),translate('ru','auth.failed'));
 assert.match(formatPrice(12000,'UZS','ru'),/сум$/);assert.match(formatPrice(12000,'UZS','uz-Cyrl'),/сўм$/);
});
