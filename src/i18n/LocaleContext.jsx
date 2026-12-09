import {createContext,useContext,useMemo,useEffect} from 'react';
import {DEFAULT_LOCALE,normalizeLocale,translate} from './index.js';
const defaultValue={locale:DEFAULT_LOCALE,t:(key,params)=>translate(DEFAULT_LOCALE,key,params)};
export const LocaleContext=createContext(defaultValue);
// Intentionally no public language switch until every surface is migrated.
// Explicit locale prop enables isolated component/browser acceptance tests.
export function LocaleProvider({locale=DEFAULT_LOCALE,children}){
 const selected=normalizeLocale(locale);
 useEffect(()=>{if(typeof document!=="undefined")document.documentElement.lang=selected},[selected]);
 const value=useMemo(()=>({locale:selected,t:(key,params)=>translate(selected,key,params)}),[selected]);
 return <LocaleContext.Provider value={value}>{children}</LocaleContext.Provider>;
}
export const useLocale=()=>useContext(LocaleContext);
