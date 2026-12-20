import {useAuth} from '../context/AuthContext.jsx';
import {useStore} from '../context/StoreContext.jsx';
import {LocaleProvider} from './LocaleContext.jsx';
import {personalLocaleEnabled,resolvePersonalLocale} from './personalLocale.js';
import {ROLES} from '../config/roles.js';
export const PERSONAL_LOCALE_ENABLED=personalLocaleEnabled({development:import.meta.env.DEV,preview:import.meta.env.VITE_LOCALIZATION_PREVIEW==='true'});
export function PersonalLocaleProvider({children}){
 const {currentUser,authLoading}=useAuth();
 const {workspaceReady,uiPreferences}=useStore();
 const userId=!authLoading&&currentUser?.appRole!==ROLES.PLATFORM_ADMIN?currentUser?.id:null;
 const locale=resolvePersonalLocale({enabled:PERSONAL_LOCALE_ENABLED,ready:workspaceReady,userId,locale:uiPreferences?.locale});
 return <LocaleProvider locale={locale}>{children}</LocaleProvider>;
}
