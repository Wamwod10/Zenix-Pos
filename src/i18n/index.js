import uzLatn from './catalogs/uz-Latn.js';
import uzCyrl from './catalogs/uz-Cyrl.js';
import ru from './catalogs/ru.js';
export const DEFAULT_LOCALE='uz-Latn';
export const LOCALES=Object.freeze(['uz-Latn','uz-Cyrl','ru']);
export const catalogs=Object.freeze({'uz-Latn':uzLatn,'uz-Cyrl':uzCyrl,ru});
export const normalizeLocale=value=>LOCALES.includes(value)?value:DEFAULT_LOCALE;
const tokenPattern=/\{([A-Za-z][A-Za-z0-9_]*)\}/g;
export const parameters=message=>[...message.matchAll(tokenPattern)].map(m=>m[1]).sort();
export function translate(locale,key,values={}){
 const catalog=catalogs[normalizeLocale(locale)];
 if(!Object.hasOwn(catalog,key))throw new Error('Missing translation: '+key);
 const message=catalog[key];
 for(const name of parameters(message))if(!Object.hasOwn(values,name)||values[name]==null)throw Error('Missing translation parameter: '+key+'.'+name);
 return message.replace(tokenPattern,(_,name)=>String(values[name]));
}
export function validateCatalogs(input=catalogs){
 const keys=Object.keys(input[DEFAULT_LOCALE]).sort();
 for(const locale of LOCALES){
  const catalog=input[locale];
  if(!catalog||JSON.stringify(Object.keys(catalog).sort())!==JSON.stringify(keys))throw Error('Translation keys differ: '+locale);
  for(const key of keys){
   const value=catalog[key];
   if(typeof value!=='string'||!value.trim()||value===key)throw Error('Empty or untranslated key: '+locale+':'+key);
   if(JSON.stringify(parameters(value))!==JSON.stringify(parameters(input[DEFAULT_LOCALE][key])))throw Error('Translation parameters differ: '+locale+':'+key);
  }
 }
 return keys.length;
}
