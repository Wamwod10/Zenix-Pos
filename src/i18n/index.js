import uzLatn from './catalogs/uz-Latn.js';
export const DEFAULT_LOCALE='uz-Latn';
export const LOCALES=Object.freeze(['uz-Latn','uz-Cyrl','ru']);
const loaded={'uz-Latn':uzLatn};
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
 const keys=Object.keys(uzLatn).sort();
 if(!catalog||JSON.stringify(Object.keys(catalog).sort())!==JSON.stringify(keys))throw Error('Translation keys differ: '+locale);
 for(const key of keys){const value=catalog[key];if(typeof value!=='string'||!value.trim()||value===key||JSON.stringify(parameters(value))!==JSON.stringify(parameters(uzLatn[key])))throw Error('Invalid translation: '+locale+':'+key)}
 loaded[locale]=Object.freeze({...catalog});return loaded[locale];
}
const assetUrl=locale=>locale==='uz-Cyrl'?new URL('./catalogs/uz-Cyrl.json',import.meta.url):new URL('./catalogs/ru.json',import.meta.url);
export function loadLocale(locale,read=async url=>{const response=await fetch(url);if(!response.ok)throw Error('Locale request failed');return response.json()}){
 if(!LOCALES.includes(locale))return Promise.reject(Error('Unknown locale'));
 if(loaded[locale])return Promise.resolve(loaded[locale]);
 if(!pending.has(locale))pending.set(locale,Promise.resolve().then(()=>read(assetUrl(locale))).then(data=>installLocale(locale,data)).finally(()=>pending.delete(locale)));
 return pending.get(locale);
}
