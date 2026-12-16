import {readFileSync} from 'node:fs';
import {installLocale,DEFAULT_LOCALE} from '../src/i18n/index.js';
installLocale(DEFAULT_LOCALE,JSON.parse(readFileSync(new URL('../src/i18n/catalogs/uz-Latn.json',import.meta.url),'utf8')));
