import {CATALOG_KEY_COUNT} from './catalogManifest.js';
export const DEFAULT_LOCALE='uz-Latn';
export const LOCALES=Object.freeze(['uz-Latn','uz-Cyrl','ru']);
const loaded=Object.create(null);
const pending=new Map();
export const catalogs=loaded;
export const normalizeLocale=value=>LOCALES.includes(value)?value:DEFAULT_LOCALE;
const tokenPattern=/\{([A-Za-z][A-Za-z0-9_]*)\}/g;
export const parameters=message=>[...message.matchAll(tokenPattern)].map(m=>m[1]).sort();
export function translate(locale,key,values={}){
 const selected=normalizeLocale(locale),catalog=loaded[selected];
 if(!catalog)throw Error('Locale not loaded: '+selected);
 if(!Object.hasOwn(catalog,key))throw new Error('Missing translation: '+key);
 const message=catalog[key];
 for(const name of parameters(message))if(!Object.hasOwn(values,name)||values[name]==null)throw Error('Missing translation parameter: '+key+'.'+name);
 return message.replace(tokenPattern,(_,name)=>String(values[name]));
}
export function validateCatalogs(input=loaded){
 const keys=Object.keys(input[DEFAULT_LOCALE]).sort();
 if(keys.length!==CATALOG_KEY_COUNT)throw Error('Default catalog key count differs from manifest');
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

export function installLocale(locale,catalog){
 if(!LOCALES.includes(locale))throw Error('Unknown locale');
 const baseline=loaded[DEFAULT_LOCALE],keys=Object.keys(catalog||{}).sort();
 if(keys.length!==CATALOG_KEY_COUNT)throw Error('Translation keys differ: '+locale);
 if(locale!==DEFAULT_LOCALE&&!baseline)throw Error('Default locale must load first');
 if(!catalog||(baseline&&JSON.stringify(Object.keys(baseline).sort())!==JSON.stringify(keys)))throw Error('Translation keys differ: '+locale);
 for(const key of keys){const value=catalog[key];if(!/^[A-Za-z][\w-]*\.[\w.-]+$/.test(key)||typeof value!=='string'||!value.trim()||value===key||(baseline&&JSON.stringify(parameters(value))!==JSON.stringify(parameters(baseline[key]))))throw Error('Invalid translation: '+locale+':'+key)}
 loaded[locale]=Object.freeze({...catalog});return loaded[locale];
}
const assetUrl=locale=>locale===DEFAULT_LOCALE?new URL('./catalogs/uz-Latn.json',import.meta.url):locale==='uz-Cyrl'?new URL('./catalogs/uz-Cyrl.json',import.meta.url):new URL('./catalogs/ru.json',import.meta.url);
export function loadLocale(locale,read=async url=>{const response=await fetch(url);if(!response.ok)throw Error('Locale request failed');return response.json()}){
 if(!LOCALES.includes(locale))return Promise.reject(Error('Unknown locale'));
 if(loaded[locale])return Promise.resolve(loaded[locale]);
 if(locale!==DEFAULT_LOCALE&&!loaded[DEFAULT_LOCALE])return loadLocale(DEFAULT_LOCALE,read).then(()=>loadLocale(locale,read));
 if(!pending.has(locale))pending.set(locale,Promise.resolve().then(()=>read(assetUrl(locale))).then(data=>installLocale(locale,data)).finally(()=>pending.delete(locale)));
 return pending.get(locale);
}
