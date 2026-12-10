import {installTestCatalogs} from '../scripts/load-localization-catalogs.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {translate,LOCALES} from '../src/i18n/index.js';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
installTestCatalogs();
test('profile distinguishes server session fetch errors and confirmed revocation',()=>{
 const auth=read('src/context/AuthContext.jsx'),profile=read('src/pages/profile/Profile.jsx');
 assert.match(auth,/sessionIdentityRef\.current!==identity\|\|sessionReadRevision\.current!==revision/);
 assert.match(auth,/state:"error",error:apiMessage/);
 assert.match(profile,/if\(!result\.success\)\{notify\(\{tone:"danger",title:t\("profile\.sessionFailed"\)/);
 for(const locale of LOCALES)assert.ok(translate(locale,"profile.sessionFailed"));
 assert.match(profile,/sessionListStatus\?\.state==="error"/);
 assert.match(profile,/void refreshSessions\(\)/);
});
