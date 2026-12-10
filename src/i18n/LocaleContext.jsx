import {createContext,useContext,useMemo,useEffect,useState} from 'react';
import {DEFAULT_LOCALE,normalizeLocale,translate,loadLocale,catalogs} from './index.js';
const defaultValue={locale:DEFAULT_LOCALE,t:(key,params)=>translate(DEFAULT_LOCALE,key,params)};
export const LocaleContext=createContext(defaultValue);
// No public switch until all modules are migrated. Commit only a validated dictionary.
export function LocaleProvider({locale=DEFAULT_LOCALE,children}){
 const requested=normalizeLocale(locale),[active,setActive]=useState(()=>catalogs[requested]?requested:DEFAULT_LOCALE),[error,setError]=useState(false);
 useEffect(()=>{let alive=true;setError(false);loadLocale(requested).then(()=>{if(alive)setActive(requested)}).catch(()=>{if(alive)setError(true)});return()=>{alive=false}},[requested]);
 useEffect(()=>{if(typeof document!=='undefined')document.documentElement.lang=active},[active]);
 const value=useMemo(()=>({locale:active,t:(key,params)=>translate(active,key,params),pending:active!==requested&&!error,error}),[active,requested,error]);
 return <LocaleContext.Provider value={value}>{children}</LocaleContext.Provider>;
}
export const useLocale=()=>useContext(LocaleContext);
