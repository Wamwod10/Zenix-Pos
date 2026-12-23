import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import fs from 'node:fs/promises'
import path from 'node:path'

// Precache only the entry point and its static bootstrap dependencies.
// Dynamically imported POS, billing, admin and analytics modules are cached on demand.
// Preloading all compiled chunks makes installing the service worker download the entire app.
export const entryPrecacheAssets=(html)=>[...new Set(
  [...html.matchAll(/\b(?:src|href)="(\/assets\/[^"]+\.(?:js|css))"/g)].map(match=>match[1])
)];

const pwaAssetPrecache=()=>({
  name:'zenix-pwa-asset-precache',
  apply:'build',
  async closeBundle(){
    const dist=path.resolve('dist');
    const html=await fs.readFile(path.join(dist,'index.html'),'utf8');
    const urls=entryPrecacheAssets(html);
    const baseLocale=(await fs.readdir(path.join(dist,'assets'))).filter(name=>/^uz-Latn-.+\.json$/.test(name));
    if(baseLocale.length!==1)throw Error('Default locale asset missing');
    urls.push('/assets/'+baseLocale[0]);
    if(!urls.some(url=>url.endsWith('.js'))||!urls.some(url=>url.endsWith('.css'))||urls.length>12){
      throw new Error('Unexpected PWA entry asset list; refuse to precache the entire application');
    }
    const swPath=path.join(dist,'sw.js');
    const sw=await fs.readFile(swPath,'utf8');
    const anchor='const BUILD_ASSETS = [];';
    if(!sw.includes(anchor))throw new Error('Service worker precache placeholder missing');
    await fs.writeFile(swPath,sw.replace(anchor,`const BUILD_ASSETS = ${JSON.stringify(urls)};`));
  }
})

export const previewBuildDefines=(source=process.env)=>source.VERCEL_ENV==='preview'?{'import.meta.env.VITE_API_URL':'""'}:{}

// Related lazy administration/report pages share compressed code, while their
// dependencies remain in automatic chunks. Never capture startup dependencies.
const lazyPageGroups={includeDependenciesRecursively:false,groups:[
  {name:'catalog-center',test:/[\\/]src[\\/]pages[\\/](products|inventory)[\\/].*\.jsx$/},
  {name:'settings-center',test:/[\\/]src[\\/]pages[\\/](settings|profile|activityLog|help)[\\/]/},
  {name:'report-center',test:/[\\/]src[\\/]pages[\\/](analytics|sellerAnalytics)[\\/].*\.jsx$/},
    {name:'operations-center',test:/[\\/]src[\\/]pages[\\/](history|expenses|shifts|suppliers|customers)[\\/]/},
    {name:'chart-engine',test:/[\\/]node_modules[\\/](recharts|victory-vendor|d3-[^\\/]+)[\\/]/},
]};
// SSR modules use an isolated module cache, so install the default data in that graph too.
const ssrLocaleBootstrap=()=>({name:'zenix-ssr-locale-bootstrap',transform(code,id,options){
 if(!options?.ssr||!id.replaceAll('\\','/').endsWith('/src/i18n/index.js'))return null;
 return {code:"import ssrDefaultCatalog from './catalogs/uz-Latn.json';\n"+code+"\ninstallLocale(DEFAULT_LOCALE,ssrDefaultCatalog);",map:null};
}});
export default defineConfig({plugins:[react(),ssrLocaleBootstrap(),pwaAssetPrecache()],define:previewBuildDefines(),build:{rolldownOptions:{output:{codeSplitting:lazyPageGroups}}}})
