import {readFileSync} from 'node:fs';
import {installLocale} from '../src/i18n/index.js';
export function installTestCatalogs(){for(const locale of ['uz-Latn','uz-Cyrl','ru'])installLocale(locale,JSON.parse(readFileSync(new URL('../src/i18n/catalogs/'+locale+'.json',import.meta.url),'utf8')))}
