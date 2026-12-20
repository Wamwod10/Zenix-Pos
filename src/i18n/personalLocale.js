import {DEFAULT_LOCALE,normalizeLocale} from './index.js';
// Release gate: do not activate incomplete translations for production users.
export const personalLocaleEnabled=({development=false,preview=false}={})=>development||preview;
export function resolvePersonalLocale({enabled=false,ready=false,userId,locale}={}){
 return enabled&&ready&&userId?normalizeLocale(locale):DEFAULT_LOCALE;
}
