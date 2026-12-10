import fs from 'node:fs';
import path from 'node:path';
import {installTestCatalogs} from './load-localization-catalogs.mjs';
import {catalogs,validateCatalogs} from '../src/i18n/index.js';
const root=new URL('../',import.meta.url);
const folders=['src/pages','src/components','src/layout','src/context','src/utils','src/config'];
export const migratedFiles=Object.freeze([
 'src/pages/login/Login.jsx','src/pages/login/ChangePassword.jsx','src/pages/login/ResetPassword.jsx',
 'src/pages/register/Register.jsx','src/pages/profile/Profile.jsx','src/components/SubscriptionPlans.jsx',
 'src/components/Forbidden.jsx','src/components/Modal.jsx','src/components/ConfirmDialog.jsx',
 'src/components/AppErrorBoundary.jsx','src/components/ModuleViewSwitcher.jsx',
 'src/context/FeedbackContext.jsx','src/utils/useUnsavedGuard.js','src/pages/posPro/Payment.jsx','src/pages/posPro/Receipt.jsx'
]);
const safeLiteral=/^(?:ZENIX POS|Zenix POS|START|BUSINESS|PREMIUM|POS Pro|U|[\d\s+.,:/—–-]+)$/;
const looksLikeLabel=s=>s.length<=1500&&/[\p{L}]/u.test(s)&&!safeLiteral.test(s)&&!/^[a-zA-Z0-9_-]+\.[a-zA-Z0-9_.-]+$/.test(s)&&!/[{}=;|&<>]/.test(s);
export function candidates(source){
 const out=[];
 for(const [regex,kind] of [[/>([^<>{}\r\n]+)</g,'jsxText'],[/\b(?:aria-label|placeholder|title|subtitle|alt)=(["'])([^"'{\r\n]+)\1/g,'attribute']]){
  for(const m of source.matchAll(regex)){const value=(kind==='attribute'?m[2]:m[1]).trim();
   if(looksLikeLabel(value))out.push({kind,text:value,line:source.slice(0,m.index).split('\n').length});
  }
 }
 return out;
}
function walk(dir){return fs.readdirSync(new URL(dir+'/',root),{withFileTypes:true}).flatMap(e=>e.isDirectory()?walk(dir+'/'+e.name):[dir+'/'+e.name]);}
export function auditLocalization(){
 installTestCatalogs();
 const keys=validateCatalogs(),files=folders.flatMap(walk).filter(f=>/\.(?:jsx?|tsx?)$/.test(f)),unknownKeys=[],untranslated=[];
 for(const file of files){const source=fs.readFileSync(new URL(file,root),'utf8');
  for(const m of source.matchAll(/\bt\(\s*["']([A-Za-z][\w-]*\.[\w.-]+)["']/g))if(!Object.hasOwn(catalogs['uz-Latn'],m[1]))unknownKeys.push({file,key:m[1]});
  if(file.endsWith('.jsx'))for(const candidate of candidates(source))untranslated.push({file,...candidate});
 }
 return {keys,files:files.length,unknownKeys,untranslated};
}
if(process.argv[1]&&path.resolve(process.argv[1])===path.resolve(new URL(import.meta.url).pathname)){
 const result=auditLocalization();
 if(process.argv.includes('--json'))console.log(JSON.stringify(result,null,2));
 else{console.log('Catalog keys per locale:',result.keys,'; source files scanned:',result.files);console.log('Candidate UI literals (review required):',result.untranslated.length);for(const row of result.untranslated)console.log(row.file+':'+row.line+' '+row.kind+' '+row.text);console.log('Unknown static keys:',JSON.stringify(result.unknownKeys));}
 if(result.unknownKeys.length)process.exitCode=1;
}
