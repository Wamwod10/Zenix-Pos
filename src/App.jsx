import {useLocale} from "./i18n/LocaleContext";
import { lazy, Suspense, useEffect, useState } from "react";
import { BrowserRouter, Navigate, Route, Routes, useLocation } from "react-router-dom";

import { useAuth } from "./context/AuthContext";
import { useStore } from "./context/StoreContext";
import PosWorkspace from './context/PosWorkspace';
import { ROLES } from "./config/roles";
import { workspaceAccessState } from "./utils/license";
import { workspaceRouteDecision } from "./utils/workspaceReadiness";
import Forbidden from "./components/Forbidden";
import { PageSkeleton } from "./components/Ui";
import AppErrorBoundary from "./components/AppErrorBoundary";

// Keep the authenticated dashboard shell (and its AI/navigation imports) out of
// the public login/register and standalone POS Pro initial JS path.
const MainLayout=lazy(()=>import("./layout/MainLayout"));

const Login=lazy(()=>import("./pages/login/Login"));
const Register=lazy(()=>import("./pages/register/Register"));
const ChangePassword=lazy(()=>import("./pages/login/ChangePassword"));
const ResetPassword=lazy(()=>import('./pages/login/ResetPassword'));
const Dashboard=lazy(()=>import("./pages/dashboard/Dashboard"));
const loadSales=()=>import("./pages/sales/Sales");
const Sales=lazy(loadSales);
const PosPro=lazy(()=>import('./pages/posPro/PosPro'));
const Customers=lazy(()=>import("./pages/customers/Customers"));
const Products=lazy(()=>import("./pages/products/Products"));
const Inventory=lazy(()=>import("./pages/inventory/Inventory"));
const Suppliers=lazy(()=>import("./pages/suppliers/Suppliers"));
const History=lazy(()=>import("./pages/history/History"));
const Expenses=lazy(()=>import("./pages/expenses/Expenses"));
const Analytics=lazy(()=>import("./pages/analytics/Analytics"));
const SellerAnalytics=lazy(()=>import("./pages/sellerAnalytics/SellerAnalytics"));
const ActivityLog=lazy(()=>import("./pages/activityLog/ActivityLog"));
const Shifts=lazy(()=>import("./pages/shifts/Shifts"));
const Settings=lazy(()=>import("./pages/settings/Settings"));
const Billing=lazy(()=>import("./pages/billing/Billing"));
const PlatformAdmin=lazy(()=>import("./pages/platformAdmin/PlatformAdmin"));
const HelpCenter=lazy(()=>import("./pages/help/HelpCenter"));
const Profile=lazy(()=>import("./pages/profile/Profile"));

const management=[ROLES.OWNER,ROLES.ADMIN,ROLES.MANAGER];

function Protected({children,allowPasswordChange=false}){
  const{currentUser,authLoading}=useAuth();
  if(authLoading)return <Fallback/>;
  if(!currentUser)return <Navigate to="/login" replace/>;
  if(currentUser.forcePasswordChange&&!allowPasswordChange)return <Navigate to="/change-password" replace/>;
  return children;
}
function Access({children,roles}){
  const{currentUser,authLoading}=useAuth();
  if(authLoading)return <Fallback/>;
  if(!currentUser)return <Navigate to="/login" replace/>;
  if(!roles.includes(currentUser.appRole))return <Navigate to={currentUser.appRole===ROLES.PLATFORM_ADMIN?"/platform":[ROLES.CASHIER,ROLES.SALES].includes(currentUser.appRole)?"/sales":currentUser.appRole===ROLES.WAREHOUSE?"/inventory":"/"} replace/>;
  return children;
}

function PermissionAccess({children,permission}){
  const {currentUser,authLoading}=useAuth();
  const {hasPermission}=useStore();
  if(authLoading)return <Fallback/>;
  if(!currentUser)return <Navigate to="/login" replace/>;
  if(currentUser.appRole===ROLES.PLATFORM_ADMIN)return <Navigate to="/platform" replace/>;
  return hasPermission(permission,currentUser.appRole)?children:<Forbidden/>;
}

function FeatureAccess({children,feature}){
  const {currentUser,authLoading}=useAuth();
  const {businessFeatures}=useStore();
  if(authLoading)return <Fallback/>;
  if(!currentUser)return <Navigate to="/login" replace/>;
  if(businessFeatures?.[feature]===false)return <Forbidden/>;
  return children;
}

export function WorkspaceLoadFailure({message,onRetry}){
  const {t}=useLocale();
  return <div className="pro-empty" role="alert"><strong>{t("workspace.loadFailed")}</strong><span>{message}</span><button type="button" className="pro-btn primary" onClick={onRetry}>{t("common.retry")}</button></div>;
}

function WorkspaceAccess({children}){
  const { currentUser } = useAuth();
  const location=useLocation();
  const { organizations, payments, workspaceReady, workspaceLoadError, branchAssignmentValid, reloadStore } = useStore();
  const [now,setNow]=useState(Date.now());
  useEffect(()=>{const timer=setInterval(()=>setNow(Date.now()),1000);return()=>clearInterval(timer)},[]);
  if (currentUser?.appRole === ROLES.PLATFORM_ADMIN) return children;
  const organization = organizations.find((item)=>item.id===currentUser?.organizationId);
  const orgPayments = payments.filter((item)=>item.organizationId===currentUser?.organizationId);
  const access = organization ? workspaceAccessState({ organization, payments: orgPayments,now:now+(organization.serverClockOffset||0) }) : { allowed:false };
  const decision=workspaceRouteDecision({workspaceReady,workspaceLoadError,organization,licenseAllowed:access.allowed});
  if(decision==="error")return <WorkspaceLoadFailure message={workspaceLoadError||"Tashkilot ma’lumotlari topilmadi."} onRetry={reloadStore}/>;
  if(decision==="loading")return <Fallback/>;
  if (!branchAssignmentValid) return <Forbidden/>;
  if(!access.allowed&&organization?.licenseStatus!=='SUSPENDED'){
    if(location.pathname==="/")return children;
    return <section className="pro-card" role="alert" style={{maxWidth:680,margin:"5vh auto",padding:30,textAlign:"center"}}><h2>Akkaunt vaqtincha to‘lovgacha cheklangan</h2><p style={{margin:"14px 0"}}>Obuna to‘lovini yakunlang. Ma’lumotlaringiz saqlanib qolgan, ushbu bo‘lim to‘lov tasdiqlanguncha yopiq.</p><a className="pro-btn primary" href="/billing">Tarif va to‘lovlar</a></section>;
  }
  return decision==="allowed" ? children : <Navigate to="/billing" replace/>;
}
function CatalogAccess({children}){
 const {catalogComplete,catalogError,catalogEpoch,ensureCatalog,workspaceReady}=useStore();
 const {pathname}=useLocation();
 const required=['/products','/inventory','/suppliers','/analytics','/history','/settings'].includes(pathname);
 useEffect(()=>{if(required&&workspaceReady&&!catalogComplete)void ensureCatalog().catch(()=>{})},[required,workspaceReady,catalogComplete,catalogEpoch,ensureCatalog]);
 if(required&&!catalogComplete)return catalogError?<WorkspaceLoadFailure message={catalogError} onRetry={()=>{void ensureCatalog().catch(()=>{})}}/>:<Fallback/>;
 return children;
}
const W=({children})=><WorkspaceAccess><CatalogAccess>{children}</CatalogAccess></WorkspaceAccess>;
const Fallback=()=> <PageSkeleton/>;

function SalesRoute(){
 const {key}=useLocation();
 const [loader]=useState(()=>key==='default'?undefined:loadSales);
 return <PosWorkspace loadPage={loader}><Sales/></PosWorkspace>;
}
function App(){return <AppErrorBoundary><BrowserRouter><Suspense fallback={<Fallback/>}><Routes>
 <Route path="/reset-password" element={<ResetPassword/>}/><Route path="/login" element={<Login/>}/><Route path="/register" element={<Register/>}/><Route path="/change-password" element={<Protected allowPasswordChange><ChangePassword/></Protected>}/>
 <Route path="/activation" element={<Protected><Access roles={[ROLES.OWNER]}><Billing activation/></Access></Protected>}/>
 <Route path="/pos-pro" element={<Protected><PermissionAccess permission="moduleSales"><W><PosPro/></W></PermissionAccess></Protected>}/>
 <Route path="/" element={<Protected><MainLayout/></Protected>}>
  <Route index element={<PermissionAccess permission="moduleDashboard"><W><Dashboard/></W></PermissionAccess>}/>
  <Route path="shifts" element={<PermissionAccess permission="moduleShifts"><W><Shifts/></W></PermissionAccess>}/>
  <Route path="sales" element={<PermissionAccess permission="moduleSales"><W><SalesRoute/></W></PermissionAccess>}/>

  <Route path="customers" element={<PermissionAccess permission="moduleSales"><W><Customers/></W></PermissionAccess>}/>
  <Route path="products" element={<PermissionAccess permission="moduleProducts"><W><Products/></W></PermissionAccess>}/>
  <Route path="inventory" element={<PermissionAccess permission="moduleInventory"><W><Inventory/></W></PermissionAccess>}/>
  <Route path="suppliers" element={<PermissionAccess permission="moduleSuppliers"><FeatureAccess feature="supplierTracking"><W><Suppliers/></W></FeatureAccess></PermissionAccess>}/>
  <Route path="history" element={<PermissionAccess permission="moduleHistory"><W><History/></W></PermissionAccess>}/>
  <Route path="expenses" element={<PermissionAccess permission="moduleExpenses"><W><Expenses/></W></PermissionAccess>}/>
  <Route path="analytics" element={<PermissionAccess permission="moduleAnalytics"><W><Analytics/></W></PermissionAccess>}/>
  <Route path="activity-log" element={<PermissionAccess permission="moduleActivityLog"><W><ActivityLog/></W></PermissionAccess>}/>
  <Route path="seller-analytics" element={<PermissionAccess permission="moduleSellerAnalytics"><W><SellerAnalytics/></W></PermissionAccess>}/>
  <Route path="settings" element={<PermissionAccess permission="moduleSettings"><W><Settings/></W></PermissionAccess>}/>
  <Route path="billing" element={<PermissionAccess permission="moduleBilling"><Billing/></PermissionAccess>}/>
  <Route path="ai" element={<Navigate to="/?ai=open" replace/>}/>
  <Route path="help" element={<W><HelpCenter/></W>}/>
  <Route path="profile" element={<Profile/>}/>
  <Route path="platform" element={<Access roles={[ROLES.PLATFORM_ADMIN]}><PlatformAdmin/></Access>}/>
 </Route>
 <Route path="*" element={<Navigate to="/" replace/>}/>
</Routes></Suspense></BrowserRouter></AppErrorBoundary>}
export default App;
