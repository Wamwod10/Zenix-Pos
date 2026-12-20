import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import {settingsChanges,canApplySettingsRead} from "../utils/settingsPersistence";
import { useAuth } from "./AuthContext";
import { DEFAULT_BUSINESS_FEATURES, DEFAULT_UI_PREFERENCES, DEFAULT_WORKSPACE_SETTINGS, DEFAULT_ROLE_PERMISSIONS } from "../config/uiDefaults";
import { ROLES, runForOrganizationUser } from "../config/roles";
import { BILLING_PLANS, addBillingMonths, billingDateISO } from "../config/billing";
import { formatWorkspaceDate, workspaceDateISO, workspaceTime } from "../utils/workspaceDate";
import { invoiceBalance } from "../utils/supplierLedger";
import { isCurrentWorkspaceHydration, isWorkspaceReadyFor, shouldHydrateWorkspace, workspaceIdentity } from "../utils/workspaceReadiness";
import { createWorkspaceRefreshScheduler, normalizeOpenedShift, withOpenedShift } from "../utils/workspaceRefresh";
import { createWorkspaceSyncController } from "../utils/workspaceSync";
import { api, ApiError } from "../services/apiClient";
import {mapBootstrapInventory} from '../utils/bootstrapInventory';
import {productMetadata} from '../utils/productOptions';
import {workspaceAccessState} from '../utils/license';
import {attemptKey,readAttempt,beginAttempt,prepareFinancialAttempt,settleFinancialAttempt,settleAttempt,withAttemptLock,isConfirmedSale,isConfirmedReceipt,isConfirmedTransfer,isDefiniteWriteRejection,isConfirmedFinancialRecord} from '../utils/checkoutAttempt';
import {refundAttemptKey,prepareRefundPayload,isConfirmedRefund} from '../utils/refundAttempt';

export const StoreContext = createContext(null);
const DEFAULT_STORE_ID = "dokon-1";

const number = (value, fallback = 0) => Number.isFinite(Number(value)) ? Number(value) : fallback;
const settlementFor = (total, meta = {}) => {
  const amount=Math.max(0,number(total,0));
  if(meta.payment==="paid")return {paidAmount:amount,balance:0,paymentStatus:"paid"};
  if(meta.payment==="partial"){
    const paidAmount=Math.min(amount,Math.max(0,number(meta.paidAmount,0)));
    const balance=Math.max(0,amount-paidAmount);
    return {paidAmount,balance,paymentStatus:balance<=0?"paid":paidAmount>0?"partial":"credit"};
  }
  return {paidAmount:0,balance:amount,paymentStatus:"credit"};
};

const billingExpiryISO = (value) => {
  const raw=String(value||"").slice(0,10);
  const match=raw.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if(!match)return null;
  const [,year,month,day]=match;
  return new Date(Number(year),Number(month)-1,Number(day),23,59,59,999).toISOString();
};
const nextBillingExpiry = (baseValue,plan) => {
  const now=new Date();
  const current=baseValue?new Date(baseValue):now;
  const base=current.getTime()>now.getTime()?current:now;
  return billingExpiryISO(addBillingMonths(billingDateISO(base),plan==="MONTHLY"?1:12));
};
const normalizeProduct = (item, storeIds = [DEFAULT_STORE_ID]) => {
  const legacyQty = number(item.quantity ?? item.stock, 0);
  const stockByStore = item.stockByStore && typeof item.stockByStore === "object"
    ? { ...item.stockByStore }
    : { [storeIds[0] || DEFAULT_STORE_ID]: legacyQty };
  storeIds.forEach((id) => { if (stockByStore[id] == null) stockByStore[id] = 0; });
  return {
    ...item,
    quantity: legacyQty,
    stock: legacyQty,
    stockByStore,
    sellPrice:number(item.sellPrice ?? item.price,0),
    price:number(item.price ?? item.sellPrice,0),
    costPrice:number(item.costPrice,0),
    minStock:number(item.minStock,5),
    unit:item.unit || "dona",
    archived:Boolean(item.archived),
  };
};
const normalizeInventoryState = (items = [], storeIds = [DEFAULT_STORE_ID]) => items.map((item)=>normalizeProduct(item,storeIds));
const projectInventory = (items = [], storeId = DEFAULT_STORE_ID) => items.map((item)=>{
  const qty = number(item.stockByStore?.[storeId], 0);
  return { ...item, quantity:qty, stock:qty, referenceCostPrice:item.referenceCostPrice??item.costPrice, costPrice:number(item.costByStore?.[storeId]??item.referenceCostPrice??item.costPrice,0) };
});
export const productFromApi=(row,storeIds=[])=>normalizeProduct({
  ...(row.metadata||{}),metadata:row.metadata||{},
  id:row.id,name:row.name,sku:row.sku||"",barcode:row.barcode||"",category:row.category||"",brand:row.brand||"",unit:row.unit||"dona",
  costPrice:number(row.cost_price??row.costPrice,0),sellPrice:number(row.sell_price??row.sellPrice,0),wholesalePrice:number(row.wholesale_price??row.wholesalePrice,0),
  minStock:number(row.min_stock??row.minStock,0),archived:Boolean(row.archived),stockByStore:row.stock_by_store||row.stockByStore||{},costByStore:row.cost_by_store||row.costByStore||{},
  // Bootstrap tracking is database state; metadata may contain old snapshots.
  serializedUnits:Array.isArray(row.serializedUnits)?row.serializedUnits:[],
  stockBatches:Array.isArray(row.stockBatches)?row.stockBatches:[],
},storeIds);
const apiFailure=(error,fallback)=>({success:false,status:error?.status||0,message:error instanceof ApiError?error.message:(error?.message||fallback),code:error instanceof ApiError?error.code:undefined,details:error instanceof ApiError?error.details:undefined});



export const StoreProvider = ({ children }) => {
  const { currentUser } = useAuth();
  const [stores, setStores] = useState([]);
  const [selectedStoreId, setSelectedStoreIdState] = useState("");
  const selectedStoreRef=useRef({identity:null,id:""});
  const selectionIdentity=workspaceIdentity(currentUser);
  const selectionKey=`zenix:branch:v1:${selectionIdentity}`;
  const setSelectedStoreId=useCallback((id)=>{
    const next=String(id||"");
    selectedStoreRef.current={identity:selectionIdentity,id:next};
    setSelectedStoreIdState(next);
    try{window.localStorage.setItem(selectionKey,next)}catch{}
  },[selectionIdentity,selectionKey]);
  const [inventoryState, setInventoryState] = useState([]);
  const [catalogComplete,setCatalogComplete]=useState(false);
  const [catalogError,setCatalogError]=useState('');
  const [catalogEpoch,setCatalogEpoch]=useState(0);
  const catalogRequestRef=useRef(null);
  const fullCatalogIdentityRef=useRef(null);
  const [dailySales, setDailySales] = useState([]);
  const [salesHistory, setSalesHistory] = useState([]);
  const [suppliers, setSuppliers] = useState([]);
  const [expenses, setExpenses] = useState([]);
  const [returns, setReturns] = useState([]);
  const [activeShifts, setActiveShifts] = useState({});
  const [shiftHistory, setShiftHistory] = useState([]);
  const [activityLogs, setActivityLogs] = useState([]);
  const [inventoryTransfers, setInventoryTransfers] = useState([]);
  const [stockMovements, setStockMovements] = useState([]);
  const [inventoryCounts, setInventoryCounts] = useState([]);
  const [telegramSettings, setTelegramSettings] = useState({connected:false,connections:{}});
  const [organizations, setOrganizationsState] = useState([]);
  const [platformOverview, setPlatformOverview] = useState(null);
  const [payments, setPaymentsState] = useState([]);
  const [billingDraft, setBillingDraft] = useState(null);
  const [uiPreferences, setUiPreferencesState] = useState(DEFAULT_UI_PREFERENCES);
  const [businessFeatures, setBusinessFeatures] = useState(DEFAULT_BUSINESS_FEATURES);
  const [workspaceSettings, setWorkspaceSettings] = useState(DEFAULT_WORKSPACE_SETTINGS);
  const [employees, setEmployees] = useState([]);
  const [rolePermissions, setRolePermissions] = useState(DEFAULT_ROLE_PERMISSIONS);
  const currentWorkspaceIdentity=workspaceIdentity(currentUser);
  const [loadedWorkspaceIdentity,setLoadedWorkspaceIdentity]=useState(null);
  const [workspaceLoading,setWorkspaceLoading]=useState(false);
  const [workspaceLoadError,setWorkspaceLoadError]=useState("");
  const workspaceReady=!workspaceLoading&&isWorkspaceReadyFor(currentWorkspaceIdentity,loadedWorkspaceIdentity);
  const [persistenceError, setPersistenceError] = useState("");
  const lastWorkspaceIdentity = useRef(undefined);
  const currentWorkspaceIdentityRef=useRef(currentWorkspaceIdentity);
  const hydrationRequestRef=useRef(0);
  currentWorkspaceIdentityRef.current=currentWorkspaceIdentity;
  const settingsBaselineRef = useRef({workspaceSettings:"",businessFeatures:"",rolePermissions:""});
  const settingsSaveQueueRef=useRef(Promise.resolve());
  const settingsRevisionRef=useRef(0);
  const settingsConflictRef=useRef(null);
  const [workspaceSaveState,setWorkspaceSaveState]=useState("idle");
  const [settingsRetry,setSettingsRetry]=useState(0);
  const retryWorkspaceSettings=useCallback(()=>setSettingsRetry(n=>n+1),[]);
  const settingsLatestRef=useRef(null);
  settingsLatestRef.current={identity:currentWorkspaceIdentity,owner:currentUser?.appRole===ROLES.OWNER,workspaceSettings:JSON.stringify(workspaceSettings),businessFeatures:JSON.stringify(businessFeatures),rolePermissions:JSON.stringify(rolePermissions)};
  const uiPreferencesLatestRef=useRef(uiPreferences);
  uiPreferencesLatestRef.current=uiPreferences;
  const uiPreferenceQueueRef=useRef(Promise.resolve());
  const uiPreferenceSequenceRef=useRef(0);
  const uiPreferencePendingRef=useRef(null);
  const [uiPreferenceSave,setUiPreferenceSave]=useState({identity:null,state:"idle",error:""});
  const uiPreferenceStatus=useMemo(()=>uiPreferenceSave.identity===currentWorkspaceIdentity?uiPreferenceSave:{state:"idle",error:""},[uiPreferenceSave,currentWorkspaceIdentity]);
  const userThemeKey=currentUser?.id?`zenix:theme:v1:${currentUser.id}`:null;
  const getUserTheme=()=>{try{const value=userThemeKey?window.localStorage.getItem(userThemeKey):null;return ['light','dark','system'].includes(value)?value:null}catch{return null}};
  useEffect(()=>{
    const saved=getUserTheme();
    setUiPreferencesState(previous=>({...previous,theme:saved||DEFAULT_UI_PREFERENCES.theme}));
    const sync=event=>{
      if(event.key!==userThemeKey&&event.key!==null)return;
      setUiPreferencesState(previous=>({...previous,theme:getUserTheme()||DEFAULT_UI_PREFERENCES.theme}));
    };
    window.addEventListener('storage',sync);
    return()=>window.removeEventListener('storage',sync);
  },[userThemeKey]);
  useEffect(()=>{
    const media=window.matchMedia?.('(prefers-color-scheme: dark)');
    const apply=()=>{
      const dark=uiPreferences.theme==='dark'||(uiPreferences.theme==='system'&&Boolean(media?.matches));
      document.body.classList.toggle('dark-mode',dark);
      document.querySelector('meta[name="theme-color"]')?.setAttribute('content',dark?'#111315':'#f3f4f4');
    };
    apply();media?.addEventListener('change',apply);
    return()=>media?.removeEventListener('change',apply);
  },[uiPreferences.theme]);

  const activeStores = stores.filter((store) => store.active !== false);
  const branchLockedRole=[ROLES.CASHIER,ROLES.SALES,ROLES.WAREHOUSE].includes(currentUser?.appRole);
  const assignedStore=branchLockedRole?activeStores.find((store)=>store.id===currentUser?.storeId):null;
  const branchAssignmentValid=!branchLockedRole||Boolean(assignedStore);
  const currentStoreId = branchLockedRole
    ? (currentUser?.storeId || DEFAULT_STORE_ID)
    : (activeStores.some((store)=>store.id===selectedStoreId) ? selectedStoreId : activeStores[0]?.id || DEFAULT_STORE_ID);
  const currentStore = activeStores.find((store) => store.id === currentStoreId)
    || (branchLockedRole ? stores.find((store)=>store.id===currentStoreId) : activeStores[0])
    || { id:DEFAULT_STORE_ID, name:"Asosiy filial" };
  const inventory = useMemo(()=>projectInventory(inventoryState,currentStoreId),[inventoryState,currentStoreId]);
  const inventoryById = useMemo(()=>new Map(inventoryState.map((item)=>[String(item.id),item])),[inventoryState]);
  const activeShift = activeShifts[currentStoreId] || null;
  const readOnly=workspaceAccessState({organization:organizations.find(item=>item.id===currentUser?.organizationId)}).readOnly;
  const hasPermission = useCallback((permission, role=currentUser?.appRole)=>{
    // Mirror the backend: only the platform role can receive platformAdmin,
    // and malformed persisted values (including "false") never grant access.
    if(permission==='platformAdmin'||permission==='*')return role===ROLES.PLATFORM_ADMIN;
    if(role===ROLES.PLATFORM_ADMIN)return false;
    if(readOnly&&['productWrite','inventoryAdjust','transferCreate','transferApprove','transferReceive','transferCancel','supplierWrite','returns','expensesWrite','shiftRecon','inventoryCountApprove','closeBusinessDay','settingsWrite','customerFinancialWrite'].includes(permission))return false;
    if(role===ROLES.OWNER)return true;
    const overrides=currentUser?.permissionOverrides;
    if(role===currentUser?.appRole&&overrides&&Object.prototype.hasOwnProperty.call(overrides,permission)) return overrides[permission]===true;
    return rolePermissions?.[role]?.[permission]===true;
  },[rolePermissions,currentUser?.appRole,currentUser?.permissionOverrides,readOnly]);
  const effectiveWorkspaceSettings = useMemo(()=>{
    const override=workspaceSettings.storeOverrides?.[currentStoreId]||{};
    return {
      ...workspaceSettings,
      pos:{...workspaceSettings.pos,...(override.pos||{})},
      inventory:{...workspaceSettings.inventory,...(override.inventory||{})},
      businessDay:{...workspaceSettings.businessDay,...(override.businessDay||{})},
      receipt:{...workspaceSettings.receipt,...(override.receipt||{})},
      notifications:{...workspaceSettings.notifications,...(override.notifications||{})},
    };
  },[workspaceSettings,currentStoreId]);

  const hydrateWorkspace = useCallback(async({ silent = false } = {})=>{
    const org=currentUser?.organizationId||null;
    const hydrationIdentity=workspaceIdentity(currentUser);
    const requestId=++hydrationRequestRef.current;
    const isCurrent=()=>isCurrentWorkspaceHydration({currentIdentity:currentWorkspaceIdentityRef.current,hydrationIdentity,currentRequestId:hydrationRequestRef.current,requestId});
    if(!silent){
      setWorkspaceLoading(true);
      setLoadedWorkspaceIdentity(null);
      setWorkspaceLoadError("");
      setPersistenceError("");
    }
    if(!currentUser){
      setStores([]);setInventoryState([]);setDailySales([]);setSalesHistory([]);setSuppliers([]);setExpenses([]);setReturns([]);
      setActiveShifts({});setShiftHistory([]);setActivityLogs([]);setInventoryTransfers([]);setStockMovements([]);setInventoryCounts([]);
      setOrganizationsState([]);setPaymentsState([]);setPlatformOverview(null);setBillingDraft(null);setEmployees([]);setTelegramSettings({connected:false,connections:{}});
      setWorkspaceSettings(DEFAULT_WORKSPACE_SETTINGS);setBusinessFeatures(DEFAULT_BUSINESS_FEATURES);setRolePermissions(DEFAULT_ROLE_PERMISSIONS);setUiPreferencesState(DEFAULT_UI_PREFERENCES);
      setLoadedWorkspaceIdentity(hydrationIdentity);if(!silent)setWorkspaceLoading(false);return;
    }
    if(currentUser.appRole===ROLES.PLATFORM_ADMIN){
      try{
        const data=await api.get("/api/platform/overview");
        if(!isCurrent())return;
        setOrganizationsState([]);setPaymentsState([]);setPlatformOverview(data.overview||null);setBillingDraft(null);
        setLoadedWorkspaceIdentity(hydrationIdentity);if(!silent)setWorkspaceLoading(false);
      }catch(error){
        if(!isCurrent())return;
        const message=error instanceof ApiError?error.message:"Platforma ma’lumotlarini yuklab bo‘lmadi";
        setPersistenceError(message);if(!silent){setWorkspaceLoadError(message);setWorkspaceLoading(false);}
      }
      return;
    }
    if(!org){setLoadedWorkspaceIdentity(hydrationIdentity);if(!silent)setWorkspaceLoading(false);return;}
    try{
      const readRevision=settingsRevisionRef.current;
      const readPreferenceRevision=uiPreferenceSequenceRef.current;
      const [baseResult,settingsResult]=await Promise.allSettled([api.get("/api/bootstrap",{headers:{'x-zenix-bootstrap':'core'}}),api.get("/api/settings")]);
      if(!isCurrent())return;
      if(baseResult.status!=="fulfilled")throw baseResult.reason;
      let base=baseResult.value;
      // Once a legacy aggregate/editor has requested full inventory, refresh it
      // completely. A later core response must not erase an active legacy cart.
      if(base.catalog?.complete===false&&fullCatalogIdentityRef.current===hydrationIdentity)base=await api.get('/api/bootstrap');
      if(!isCurrent())return;
      const settingsData=settingsResult.status==="fulfilled"?(settingsResult.value||{}):{};
      const settingsLoaded=settingsResult.status==="fulfilled";
      const nextStores=(base.stores||[]).map((store)=>({...store,active:store.active!==false}));
      const storeIds=nextStores.map((store)=>store.id);
      const nextInventory=await mapBootstrapInventory(base.inventory,item=>productFromApi(item,storeIds),{isCurrent});
      if(!nextInventory||!isCurrent())return;
      setStores(nextStores);
      setSelectedStoreIdState(()=>{
        let saved="";
        try{saved=window.localStorage.getItem(`zenix:branch:v1:${hydrationIdentity}`)||""}catch{}
        const preferred=(selectedStoreRef.current.identity===hydrationIdentity?selectedStoreRef.current.id:"")||saved||settingsData?.selectedStoreId;
        return nextStores.some((store)=>store.id===preferred&&store.active!==false)?preferred:(nextStores[0]?.id||"");
      });
      setInventoryState(nextInventory);
      setCatalogComplete(base.catalog?.complete!==false);setCatalogError('');setCatalogEpoch(requestId);
      if(base.catalog?.complete!==false)fullCatalogIdentityRef.current=hydrationIdentity;
      setDailySales(base.dailySales||[]);setSalesHistory(base.salesHistory||[]);setSuppliers(base.suppliers||[]);setExpenses(base.expenses||[]);setReturns(base.returns||[]);
      setActiveShifts(base.activeShifts||{});setShiftHistory(base.shiftHistory||[]);setActivityLogs(base.activityLogs||[]);setInventoryTransfers(base.inventoryTransfers||[]);
      setStockMovements(base.stockMovements||[]);setInventoryCounts(base.inventoryCounts||[]);setPaymentsState(base.payments||[]);
      const orgRow=base.organization||{};
      const included=orgRow.planCode&&!orgRow.legacy?Math.max(1,number(orgRow.limits?.stores,1)):Math.max(1,number(BILLING_PLANS[orgRow.plan]?.includedStores,2));
      // Do not charge again for an independently-paid branch pass when the
      // base license is renewed. Entitlements and base allowances are separate.
      setOrganizationsState(orgRow.id?[{...orgRow,serverClockOffset:orgRow.serverNow?Date.parse(orgRow.serverNow)-Date.now():0,owner:currentUser.name,stores:nextStores.filter((item)=>item.active!==false).length,includedStores:included,purchasedExtraStores:Math.max(0,number(orgRow.baseStoreLimit??orgRow.storeLimit,included)-included)}]:[]);
      const tgConnections={};
      (base.telegramConnections||[]).forEach((row)=>{const storeId=row.store_id||row.storeId||"all";tgConnections[storeId]={connected:true,connectionId:row.id,groupName:row.chat_title||row.chatTitle||"Telegram guruhi",chatId:String(row.chat_id||row.chatId||""),botUsername:"@zenixposbot",settings:row.settings||{}}});
      setTelegramSettings({connected:Object.keys(tgConnections).length>0,connections:tgConnections});
      if(!settingsLoaded){
        if(settingsBaselineRef.current.identity!==hydrationIdentity){
          setWorkspaceSettings(DEFAULT_WORKSPACE_SETTINGS);setBusinessFeatures(DEFAULT_BUSINESS_FEATURES);setRolePermissions(DEFAULT_ROLE_PERMISSIONS);setUiPreferencesState({...DEFAULT_UI_PREFERENCES,...(getUserTheme()?{theme:getUserTheme()}: {})});
        }
      }
      if(settingsLoaded&&canApplySettingsRead({identity:hydrationIdentity,baseline:settingsBaselineRef.current,current:settingsLatestRef.current,readRevision,revision:settingsRevisionRef.current,owner:currentUser?.appRole===ROLES.OWNER})){
        const rawWorkspace=settingsData.workspaceSettings||{};
        const nextWorkspaceSettings={
          ...DEFAULT_WORKSPACE_SETTINGS,...rawWorkspace,
          organization:{...DEFAULT_WORKSPACE_SETTINGS.organization,...(settingsData.organization||{}),...(rawWorkspace.organization||{}),businessName:settingsData.organization?.businessName||currentUser.organizationName||""},
          pos:{...DEFAULT_WORKSPACE_SETTINGS.pos,...(rawWorkspace.pos||{})},inventory:{...DEFAULT_WORKSPACE_SETTINGS.inventory,...(rawWorkspace.inventory||{})},
          businessDay:{...DEFAULT_WORKSPACE_SETTINGS.businessDay,...(rawWorkspace.businessDay||{})},receipt:{...DEFAULT_WORKSPACE_SETTINGS.receipt,...(rawWorkspace.receipt||{})},
          loyalty:{...DEFAULT_WORKSPACE_SETTINGS.loyalty,...(rawWorkspace.loyalty||{})},
          notifications:{...DEFAULT_WORKSPACE_SETTINGS.notifications,...(rawWorkspace.notifications||{})},storeOverrides:{...(rawWorkspace.storeOverrides||{})},
        };
        const nextBusinessFeatures={...DEFAULT_BUSINESS_FEATURES,...(settingsData.businessFeatures||{})};
        const nextRolePermissions=Object.fromEntries(Object.entries(DEFAULT_ROLE_PERMISSIONS).map(([role,defaults])=>[role,{...defaults,...(settingsData.rolePermissions?.[role]||{})}]));
        settingsBaselineRef.current={
          identity:hydrationIdentity,
          serverRevision:settingsData.revision||null,
          workspaceSettings:JSON.stringify(nextWorkspaceSettings),
          businessFeatures:JSON.stringify(nextBusinessFeatures),
          rolePermissions:JSON.stringify(nextRolePermissions),
        };
        setWorkspaceSettings(nextWorkspaceSettings);
        setBusinessFeatures(nextBusinessFeatures);
        setRolePermissions(nextRolePermissions);
        settingsConflictRef.current=null;
        setWorkspaceSaveState("saved");
        if(uiPreferencePendingRef.current?.identity!==hydrationIdentity&&readPreferenceRevision===uiPreferenceSequenceRef.current){
          setUiPreferencesState({...DEFAULT_UI_PREFERENCES,...(settingsData.uiPreferences||{}),...(getUserTheme()?{theme:getUserTheme()}: {})});
          setUiPreferenceSave({identity:hydrationIdentity,state:"saved",error:""});
        }
      }
      setEmployees((base.employees||[]).map((row)=>({id:row.id,accountId:row.id,name:row.name,phone:row.phone||"",login:row.username,role:row.app_role||row.appRole,storeId:row.store_id||row.storeId||null,active:row.active!==false,permissionOverrides:row.permission_overrides||row.permissionOverrides||{}})));
      setLoadedWorkspaceIdentity(hydrationIdentity);setWorkspaceLoading(false);
    }catch(error){
      if(!isCurrent())return;
      const message=error instanceof ApiError?error.message:"Serverdan ish maydonini yuklab bo‘lmadi";
      setPersistenceError(message);if(!silent){setWorkspaceLoadError(message);setWorkspaceLoading(false);}
    }
  },[currentUser]);

  const ensureCatalog=useCallback(()=>{
    if(catalogComplete)return Promise.resolve();
    const identity=currentWorkspaceIdentityRef.current,generation=hydrationRequestRef.current;
    fullCatalogIdentityRef.current=identity;
    const key=`${identity}:${generation}`;
    if(catalogRequestRef.current?.key===key)return catalogRequestRef.current.promise;
    setCatalogError('');
    const promise=(async()=>{
      try{
        const base=await api.get('/api/bootstrap');
        if(base.catalog?.complete===false||!Array.isArray(base.inventory))throw Error('Complete catalog unavailable');
        const isCurrent=()=>identity===currentWorkspaceIdentityRef.current&&generation===hydrationRequestRef.current;
        const rows=await mapBootstrapInventory(base.inventory,item=>productFromApi(item,(base.stores||[]).map(s=>s.id)),{isCurrent});
        if(!rows||!isCurrent())return;
        setInventoryState(rows);setCatalogComplete(true);
      }catch(error){
        if(identity===currentWorkspaceIdentityRef.current&&generation===hydrationRequestRef.current)setCatalogError(error?.message||'Katalogni yuklab bo‘lmadi');
        throw error;
      }finally{if(catalogRequestRef.current?.key===key)catalogRequestRef.current=null;}
    })();catalogRequestRef.current={key,promise};return promise;
  },[catalogComplete]);

  const workspaceRefreshScheduler=useMemo(()=>createWorkspaceRefreshScheduler({
    currentIdentity:()=>currentWorkspaceIdentityRef.current,
    refresh:()=>hydrateWorkspace({silent:true}),
  }),[hydrateWorkspace]);
  const scheduleWorkspaceRefresh=useCallback(()=>{
    workspaceRefreshScheduler.schedule(currentWorkspaceIdentityRef.current);
  },[workspaceRefreshScheduler]);

  useEffect(()=>()=>workspaceRefreshScheduler.cancel(),[workspaceRefreshScheduler]);

  useEffect(()=>{
    if(!shouldHydrateWorkspace(currentWorkspaceIdentity,lastWorkspaceIdentity.current))return;
    lastWorkspaceIdentity.current=currentWorkspaceIdentity;
    void hydrateWorkspace();
  },[currentWorkspaceIdentity,hydrateWorkspace]);

  useEffect(()=>{
    if(!workspaceReady||!currentUser?.organizationId||currentUser?.appRole===ROLES.PLATFORM_ADMIN)return undefined;
    const addVisibilityListener=(handler)=>{document.addEventListener("visibilitychange",handler);return()=>document.removeEventListener("visibilitychange",handler)};
    const addOnlineListener=(handler)=>{window.addEventListener("online",handler);return()=>window.removeEventListener("online",handler)};
    const controller=createWorkspaceSyncController({
      getVersion:()=>api.get("/api/sync/version"),
      refresh:()=>hydrateWorkspace({silent:true}),
      getIdentity:()=>currentWorkspaceIdentityRef.current,
      isVisible:()=>document.visibilityState!=="hidden",
      addVisibilityListener,addOnlineListener,
    });
    controller.start();
    return()=>controller.stop();
  },[workspaceReady,currentWorkspaceIdentity,currentUser?.organizationId,currentUser?.appRole,hydrateWorkspace]);

  useEffect(()=>{
    if(!workspaceReady||!selectedStoreId||branchLockedRole)return;
    runForOrganizationUser(currentUser,()=>{api.patch("/api/settings/preferences",{selectedStoreId}).catch(()=>{})});
  },[workspaceReady,currentUser?.organizationId,currentUser?.appRole,selectedStoreId,branchLockedRole]);

  useEffect(()=>{
    if(!workspaceReady||!currentUser?.organizationId||!hasPermission("settingsWrite",currentUser?.appRole))return undefined;
    // Defaults after a failed read are not an authorized configuration change.
    if(settingsBaselineRef.current.identity!==currentWorkspaceIdentity)return undefined;
    const identity=currentWorkspaceIdentity;
    if(settingsConflictRef.current===identity)return undefined;
    const latest=settingsLatestRef.current;
    if(!settingsChanges(latest,settingsBaselineRef.current,latest.owner).length)return undefined;
    setWorkspaceSaveState("saving");
    const timer=setTimeout(()=>{
      settingsSaveQueueRef.current=settingsSaveQueueRef.current.catch(()=>undefined).then(async()=>{
        // Never send a queued organization A update after switching to B or logging out.
        const snapshots=settingsLatestRef.current;
        if(currentWorkspaceIdentityRef.current!==identity||snapshots.identity!==identity||settingsBaselineRef.current.identity!==identity||settingsConflictRef.current===identity)return;
        const changed=settingsChanges(snapshots,settingsBaselineRef.current,snapshots.owner);
        if(!changed.length){setWorkspaceSaveState("saved");return}
        const payload=Object.fromEntries(changed.map(key=>[key,JSON.parse(snapshots[key])]));
        if(payload.rolePermissions)payload.rolePermissions=Object.fromEntries(Object.entries(payload.rolePermissions).filter(([role])=>role!==ROLES.OWNER&&role!==ROLES.PLATFORM_ADMIN));
        try{
          const expectedRevision=settingsBaselineRef.current.serverRevision;
          if(expectedRevision)payload.expectedRevision=expectedRevision;
          const response=await api.patch("/api/settings/workspace",payload);
          if(currentWorkspaceIdentityRef.current!==identity||settingsBaselineRef.current.identity!==identity)return;
          settingsRevisionRef.current+=1;
          settingsBaselineRef.current={...settingsBaselineRef.current,serverRevision:response?.revision||null,...Object.fromEntries(changed.map(key=>[key,snapshots[key]]))};
          setPersistenceError("");
          const current=settingsLatestRef.current;
          const hasPendingEdits=settingsChanges(current,settingsBaselineRef.current,current.owner).length>0;
          setWorkspaceSaveState(hasPendingEdits?"saving":"saved");
          // A user may revert to the old baseline while an earlier write is
          // in flight. Re-evaluate against the newly acknowledged baseline.
          if(hasPendingEdits)setSettingsRetry(n=>n+1);
        }catch(error){
          if(currentWorkspaceIdentityRef.current!==identity)return;
          if(error?.code==="SETTINGS_CONFLICT"){settingsConflictRef.current=identity;setWorkspaceSaveState("conflict")}
          else setWorkspaceSaveState("failed");
          setPersistenceError(error?.message||"Sozlamalarni serverga saqlab bo‘lmadi");
        }
      });
    },350);
    return()=>clearTimeout(timer);
  },[workspaceSettings,businessFeatures,rolePermissions,workspaceReady,currentWorkspaceIdentity,currentUser?.organizationId,currentUser?.appRole,hasPermission,settingsRetry]);

  const persistUiPreferences=useCallback(next=>{
    const identity=currentWorkspaceIdentity;
    runForOrganizationUser(currentUser,()=>{
      if(currentWorkspaceIdentityRef.current!==identity)return;
      const sequence=++uiPreferenceSequenceRef.current;
      const pending={identity,sequence,next};
      uiPreferencePendingRef.current=pending;
      setUiPreferenceSave({identity,state:"saving",error:""});
      uiPreferenceQueueRef.current=uiPreferenceQueueRef.current.catch(()=>undefined).then(async()=>{
        if(currentWorkspaceIdentityRef.current!==identity||uiPreferencePendingRef.current!==pending)return;
        try{
          await api.patch("/api/settings/preferences",{uiPreferences:next});
          if(currentWorkspaceIdentityRef.current!==identity||uiPreferencePendingRef.current!==pending)return;
          uiPreferencePendingRef.current=null;
          setUiPreferenceSave({identity,state:"saved",error:""});
        }catch(error){
          if(currentWorkspaceIdentityRef.current!==identity||uiPreferencePendingRef.current!==pending)return;
          setUiPreferenceSave({identity,state:"failed",error:error?.message||"Interfeys sozlamalarini saqlab bo‘lmadi"});
        }
      });
    });
  },[currentWorkspaceIdentity,currentUser]);
  const applyUiPreferences=useCallback(next=>{
    uiPreferencesLatestRef.current=next;
    setUiPreferencesState(next);
    try{if(userThemeKey&&next.theme)window.localStorage.setItem(userThemeKey,next.theme)}catch{}
    persistUiPreferences(next);
  },[userThemeKey,persistUiPreferences]);
  const setUiPreferences=useCallback(updater=>{
    const previous=uiPreferencesLatestRef.current;
    const patch=typeof updater==="function"?updater(previous):updater;
    applyUiPreferences({...previous,...(patch||{})});
  },[applyUiPreferences]);
  const resetUiPreferences=useCallback(()=>{
    applyUiPreferences({...DEFAULT_UI_PREFERENCES,locale:uiPreferencesLatestRef.current?.locale||DEFAULT_UI_PREFERENCES.locale});
    try{if(userThemeKey)window.localStorage.removeItem(userThemeKey)}catch{}
  },[applyUiPreferences,userThemeKey]);
  const retryUiPreferences=useCallback(()=>persistUiPreferences(uiPreferencesLatestRef.current),[persistUiPreferences]);

  const generateBarcode = useCallback(async ({ reserved = [] } = {}) => {
    const blocked=new Set((reserved||[]).map((value)=>String(value||"").trim()).filter(Boolean));
    try{
      for(let attempt=0;attempt<8;attempt+=1){
        const data=await api.get("/api/products/barcode/generate");
        const barcode=String(data.barcode||"").trim();
        if(barcode&&!blocked.has(barcode))return {success:true,barcode};
      }
      return {success:false,message:"Unikal shtrix-kod yaratib bo‘lmadi. Qayta urinib ko‘ring."};
    }catch(error){return apiFailure(error,"Shtrix-kod yaratib bo‘lmadi")}
  },[]);

  const saveProduct=useCallback(async({id=null,payload})=>{
    const metadata=productMetadata(payload,inventoryState.find(item=>item.id===id)?.metadata||{});
    const body={name:payload.name,sku:payload.sku||"",barcode:payload.barcode||"",category:payload.category||"",brand:payload.brand||"",unit:payload.unit||"dona",costPrice:number(payload.costPrice,0),sellPrice:number(payload.sellPrice??payload.price,0),wholesalePrice:number(payload.wholesalePrice,0),minStock:number(payload.minStock,0),metadata};
    try{const data=id?await api.patch(`/api/products/${encodeURIComponent(id)}`,body):await api.post("/api/products",body);const product=productFromApi(data.product,stores.map((item)=>item.id));setInventoryState((items)=>id?items.map((item)=>item.id===id?{...item,...product,stockByStore:item.stockByStore,costByStore:item.costByStore,serializedUnits:Array.isArray(data.product.serializedUnits)?product.serializedUnits:item.serializedUnits,stockBatches:Array.isArray(data.product.stockBatches)?product.stockBatches:item.stockBatches}:item):[product,...items]);return {success:true,product}}
    catch(error){return {success:false,message:error?.message||"Mahsulotni saqlab bo‘lmadi",code:error?.code,details:error?.details}}
  },[stores,inventoryState]);

  const setProductArchived=useCallback(async(productId,archived)=>{
    try{const data=await api.post(`/api/products/${encodeURIComponent(productId)}/${archived?"archive":"restore"}`,{});setInventoryState((items)=>items.map((item)=>item.id===productId?{...item,archived:Boolean(data.product.archived)}:item));return {success:true,product:data.product}}
    catch(error){return apiFailure(error,"Mahsulot holatini yangilab bo‘lmadi")}
  },[]);

  const deleteProduct=useCallback(async(productId)=>{
    try{const data=await api.delete(`/api/products/${encodeURIComponent(productId)}`);setInventoryState((items)=>items.filter((item)=>item.id!==productId));return {success:true,...data}}
    catch(error){return {success:false,message:error?.message||"Mahsulotni butunlay o‘chirib bo‘lmadi",code:error?.code,details:error?.details}}
  },[]);

  const patchProducts=useCallback(async(productIds,patch)=>{
    const ids=[...new Set(productIds||[])];
    if(!ids.length)return {success:true,products:[]};
    try{
      const data=await api.post('/api/products/bulk',Array.isArray(patch)?{updates:patch}:{productIds:ids,patch});
      const updates=new Map(data.products.map((row)=>[row.id,productFromApi(row,stores.map((store)=>store.id))]));
      setInventoryState((items)=>items.map((item)=>{const next=updates.get(item.id);return next?{...item,...next,stockByStore:item.stockByStore,costByStore:item.costByStore,serializedUnits:item.serializedUnits,stockBatches:item.stockBatches}:item}));
      return {success:true,products:data.products};
    }catch(error){return apiFailure(error,"Mahsulotlarni yangilab bo'lmadi")}
  },[stores]);

  const addStore = useCallback(async({name})=>{
    if(!hasPermission("settingsWrite",currentUser?.appRole))return {success:false,message:"Filial yaratish uchun Sozlamalarni boshqarish ruxsati kerak"};
    const cleanName=String(name||"").trim();if(cleanName.length<2)return {success:false,message:"Filial nomini kiriting"};
    try{const data=await api.post("/api/stores",{name:cleanName});const store=data.store;setStores((items)=>[...items,store]);setInventoryState((items)=>items.map((item)=>({...item,stockByStore:{...(item.stockByStore||{}),[store.id]:0}})));setSelectedStoreId(store.id);return {success:true,store}}
    catch(error){return apiFailure(error,"Filialni yaratib bo‘lmadi")}
  },[hasPermission,currentUser?.appRole,setSelectedStoreId]);

  const updateStore=useCallback(async(id,patch)=>{
    try{const data=await api.patch(`/api/stores/${encodeURIComponent(id)}`,patch);setStores((items)=>items.map((item)=>item.id===id?{...item,...data.store}:item));return {success:true,store:data.store}}
    catch(error){return {success:false,message:error?.message||"Filialni yangilab bo‘lmadi"}}
  },[]);

  const getStoreStock = useCallback((productId,storeId=currentStoreId)=>{
    const item=inventoryById.get(String(productId));
    return Math.max(0,number(item?.stockByStore?.[storeId],0));
  },[inventoryById,currentStoreId]);
  const getStoreProduct = useCallback((productId,storeId=currentStoreId)=>{
    const item=inventoryById.get(String(productId));
    if(!item)return null;
    const quantity=Math.max(0,number(item?.stockByStore?.[storeId],0));
    return {...item,quantity,stock:quantity};
  },[inventoryById,currentStoreId]);
  const addActivityLog = useCallback(async (log) => {
    const now=new Date();
    const item = {
      id:crypto.randomUUID(), type:log.type || "general", title:log.title || "Amal bajarildi", description:log.description || "",
      userName:log.userName || currentUser?.name || "Foydalanuvchi", userRole:log.userRole || currentUser?.appRole || "USER",
      storeId:log.storeId || currentStoreId || null, storeName:log.storeName || currentStore?.name,
      before:log.before, after:log.after, changes:log.changes || null, metadata:log.metadata || null,
      date:formatWorkspaceDate(now,workspaceSettings.organization||{}), dateISO:workspaceDateISO(now,workspaceSettings.organization?.timezone), time:workspaceTime(now,workspaceSettings.organization||{}), createdAt:now.toISOString(),
    };
    // Activity shown immediately in the UI is optimistic only. The authoritative
    // audit trail is written by the backend endpoint that performed the action;
    // accepting arbitrary client-supplied audit rows would make the audit log forgeable.
    setActivityLogs((items) => [item, ...items].slice(0,500));
    return item;
  }, [currentUser,currentStoreId,currentStore?.name,workspaceSettings.organization]);

  const commitInventoryAdjustment = useCallback(async ({ productId, storeId = currentStoreId, warehouseId=null, delta = 0, reason = "", allowNegative = false } = {}) => {
    if(!productId||!storeId)return {success:false,message:"Mahsulot yoki filial topilmadi"};
    if(!String(reason||"").trim())return {success:false,message:"Tuzatish sababini kiriting"};
    try{
      const data=await api.post("/api/inventory/adjust",{productId,storeId,warehouseId,delta:number(delta,0),reason:String(reason).trim(),allowNegative:Boolean(allowNegative)});
      scheduleWorkspaceRefresh();
      return {success:true,movement:data};
    }catch(error){return apiFailure(error,"Qoldiqni yangilab bo‘lmadi")}
  },[currentStoreId,hydrateWorkspace,scheduleWorkspaceRefresh]);

  const commitInventoryReceipt = useCallback(async ({ lines = [], meta = {}, activity = null, storeId = currentStoreId } = {}) => {
    if(!storeId)return {success:false,message:"Filial topilmadi"};
    const sourceLines=(lines||[]).filter((line)=>Math.max(0,number(line?.qty??line?.quantity,0))>0&&(line?.productId||String(line?.name||"").trim()));
    if(!sourceLines.length)return {success:false,message:"Kirim uchun mahsulot topilmadi"};
    const journalKey=attemptKey(currentUser?.organizationId,storeId,currentUser?.id,'receipt');
    return withAttemptLock(journalKey,async()=>{
    try{
      const body={
        storeId,warehouseId:meta.warehouseId||null,
        lines:sourceLines.map((line)=>({
          productId:line.productId||null,...(line.createNew===true?{createNew:true}:{}),name:String(line.name||"").trim(),sku:String(line.sku||"").trim(),barcode:String(line.barcode||"").trim(),category:String(line.category||"").trim(),brand:String(line.brand||"").trim(),unit:line.unit||"dona",
          quantity:Math.max(0,number(line.qty??line.quantity,0)),costPrice:Math.max(0,number(line.costPrice,0)),sellPrice:Math.max(0,number(line.sellPrice,0)),wholesalePrice:Math.max(0,number(line.wholesalePrice,0)),minStock:Math.max(0,number(line.minStock,workspaceSettings.inventory?.defaultLowStock||0)),
          batchNo:String(line.batchNo||"").trim(),expiryDate:String(line.expiryDate||line.expiry||"").trim()||null,manufacturedDate:String(line.manufacturedDate||'').trim()||null,
          serials:String(line.serial||"").split(/[\n,;]+/).map((value)=>value.trim()).filter(Boolean),
          metadata:productMetadata(line),note:String(line.note||"").trim(),
        })),
        supplierId:meta.supplierId&&meta.supplierId!=="__new__"?meta.supplierId:null,
        newSupplier:meta.supplierId==="__new__"?{name:String(meta.newSupplierName||"").trim(),phone:String(meta.newSupplierPhone||"").trim()}:null,
        settlement:{status:meta.payment||"paid",paidAmount:Math.max(0,number(meta.paidAmount,0)),invoiceNo:String(meta.invoiceNo||"").trim(),dueDate:String(meta.dueDate||"").trim()||null,note:String(meta.note||"").trim()},
        reference:String(meta.invoiceNo||"").trim(),note:String(meta.note||"").trim(),
      };
      body.clientReference=meta.clientReference||`RECEIVE-${crypto.randomUUID()}`;
      const pending=readAttempt(window.localStorage,journalKey);
      if(pending&&pending.clientReference!==body.clientReference)return {success:false,state:'unknown',message:'Avval oldingi kirim natijasini tekshiring.'};
      const packet=beginAttempt(window.localStorage,journalKey,{clientReference:body.clientReference,payload:body});
      let data;
      try{data=await api.post("/api/inventory/receive",packet.payload)}
      catch(error){if(!pending&&isDefiniteWriteRejection(error))settleAttempt(window.localStorage,journalKey,'rejected');else settleAttempt(window.localStorage,journalKey,'unknown');throw error}
      if(!isConfirmedReceipt(data))throw new Error('Kirim javobi toliq emas. Natijani tekshiring.');
      settleAttempt(window.localStorage,journalKey,'confirmed');
      scheduleWorkspaceRefresh();
      const products=(data.updated||[]).map((row)=>({id:row.productId||row.id,name:row.name,quantity:number(row.quantity,0),stock:number(row.quantity,0),costPrice:number(row.avgCost??row.costPrice,0),unit:row.unit||sourceLines.find((line)=>String(line.productId||"")===String(row.productId||row.id))?.unit||"dona"}));
      return {success:true,accepted:products.length,products,purchaseItems:data.purchaseLines||[],supplier:data.supplier||null,invoice:data.invoice||null,total:number(data.total,0),settlement:data.settlement||{},movements:data.updated||[]};
    }catch(error){return apiFailure(error,"Kirimni saqlab bo‘lmadi")}
    });
  },[currentStoreId,currentUser?.id,currentUser?.organizationId,hydrateWorkspace,scheduleWorkspaceRefresh,workspaceSettings.inventory?.defaultLowStock]);
  const recoverInventoryReceipt=useCallback(async()=>{
    const key=attemptKey(currentUser?.organizationId,currentStoreId,currentUser?.id,'receipt');
    return withAttemptLock(key,async()=>{
      const packet=readAttempt(window.localStorage,key);if(!packet)return {success:true};
      try{
        const found=await api.get(`/api/inventory/receipt-reconciliation?storeId=${encodeURIComponent(currentStoreId)}&clientReference=${encodeURIComponent(packet.clientReference)}`);
        const data=found.state==='confirmed'?found.receipt:await api.post('/api/inventory/receive',packet.payload);
        if(!isConfirmedReceipt(data))throw new Error('Kirim javobi toliq emas');settleAttempt(window.localStorage,key,'confirmed');await hydrateWorkspace({silent:true});return {success:true,receipt:data};
      }catch(error){return {...apiFailure(error,'Kirim natijasi nomalum. Aloqa tiklangach qayta tekshiring.'),state:'unknown'}}
    });
  },[currentUser?.id,currentUser?.organizationId,currentStoreId,hydrateWorkspace]);

  const commitInventoryTransferCreate = useCallback(async ({ toStoreId, items = [], needsApproval = false } = {}) => {
    if(!toStoreId||toStoreId===currentStoreId)return {success:false,message:"Qabul qiluvchi filialni tanlang"};
    const clean=(items||[]).map((item)=>({productId:item.productId,quantity:Math.max(0,number(item.qty??item.quantity,0))})).filter((item)=>item.productId&&item.quantity>0);
    if(!clean.length)return {success:false,message:"Transferga mahsulot qo‘shing"};
    const key=attemptKey(currentUser?.organizationId,currentStoreId,currentUser?.id,'transfer');
    return withAttemptLock(key,async()=>{
      let packet;
      try{
        if(readAttempt(window.localStorage,key))return {success:false,state:'unknown',message:'Avval oldingi transfer natijasini tekshiring.'};
        const clientReference=`TRANSFER-${crypto.randomUUID()}`;
        packet=beginAttempt(window.localStorage,key,{clientReference,payload:{fromStoreId:currentStoreId,toStoreId,needsApproval:Boolean(needsApproval),items:clean,clientReference}});
        // An old server silently ignores the new reference. Verify support before writing.
        const lookup=await api.get(`/api/inventory/transfer-reconciliation?storeId=${encodeURIComponent(currentStoreId)}&clientReference=${encodeURIComponent(clientReference)}`);
        if(lookup?.state!=='unknown')throw new Error('Transfer tekshirish xizmati mavjud emas.');
        let data;
        try{data=await api.post('/api/inventory/transfers',packet.payload)}catch(error){settleAttempt(window.localStorage,key,isDefiniteWriteRejection(error)?'rejected':'unknown');throw error}
        if(!isConfirmedTransfer(data?.transfer,packet.payload))throw new Error('Transfer javobi to‘liq emas. Natijani tekshiring.');
        settleAttempt(window.localStorage,key,'confirmed');scheduleWorkspaceRefresh();return {success:true,transfer:data.transfer};
      }catch(error){if(packet&&readAttempt(window.localStorage,key))settleAttempt(window.localStorage,key,'unknown');return {...apiFailure(error,'Transfer natijasini tekshiring.'),state:readAttempt(window.localStorage,key)?'unknown':'rejected'}}
    });
  },[currentStoreId,currentUser?.organizationId,currentUser?.id,scheduleWorkspaceRefresh]);

  const recoverInventoryTransfer=useCallback(async()=>{
    const key=attemptKey(currentUser?.organizationId,currentStoreId,currentUser?.id,'transfer');
    return withAttemptLock(key,async()=>{
      const packet=readAttempt(window.localStorage,key);if(!packet)return {success:true};
      try{
        const found=await api.get(`/api/inventory/transfer-reconciliation?storeId=${encodeURIComponent(currentStoreId)}&clientReference=${encodeURIComponent(packet.clientReference)}`);
        if(!['confirmed','unknown'].includes(found?.state))throw new Error('Transfer tekshirish xizmati mavjud emas.');
        const data=found.state==='confirmed'?{transfer:found.transfer}:await api.post('/api/inventory/transfers',packet.payload);
        if(!isConfirmedTransfer(data?.transfer,packet.payload))throw new Error('Transfer javobi to‘liq emas.');
        settleAttempt(window.localStorage,key,'confirmed');scheduleWorkspaceRefresh();return {success:true,transfer:data.transfer};
      }catch(error){settleAttempt(window.localStorage,key,'unknown');return {...apiFailure(error,'Transfer natijasi noma’lum. Qayta tekshiring.'),state:'unknown'}}
    });
  },[currentStoreId,currentUser?.organizationId,currentUser?.id,scheduleWorkspaceRefresh]);

  const commitInventoryTransferTransition = useCallback(async ({ transferId, nextStatus, receivedQuantities = null, differenceReason = "" } = {}) => {
    if(!transferId)return {success:false,message:"Transfer topilmadi"};
    try{
      let data;
      if(nextStatus==="IN_TRANSIT")data=await api.post(`/api/inventory/transfers/${encodeURIComponent(transferId)}/dispatch`,{});
      else if(nextStatus==="RECEIVED"){
        const transfer=inventoryTransfers.find((item)=>String(item.id)===String(transferId));
        const items=(transfer?.items||[]).map((item)=>({productId:item.productId,receivedQuantity:Math.max(0,number(receivedQuantities?.[item.productId],item.qty??item.sentQty??0))}));
        data=await api.post(`/api/inventory/transfers/${encodeURIComponent(transferId)}/receive`,{items,differenceReason:String(differenceReason||"").trim()});
      }else if(nextStatus==="REJECTED")data=await api.post(`/api/inventory/transfers/${encodeURIComponent(transferId)}/cancel`,{});
      else return {success:false,message:"Transfer holati noto‘g‘ri"};
      scheduleWorkspaceRefresh();
      return {success:true,transfer:data.transfer||data};
    }catch(error){return apiFailure(error,"Transfer holatini yangilab bo‘lmadi")}
  },[inventoryTransfers,hydrateWorkspace,scheduleWorkspaceRefresh]);

  const commitInventoryCountSubmit = useCallback(async ({ changes = [], requireApproval = false, storeId = currentStoreId, storeName = currentStore?.name } = {}) => {
    const clean=(changes||[]).filter((change)=>change?.productId&&Number.isFinite(Number(change.after))).map((change)=>({productId:change.productId,before:Math.max(0,number(change.before,0)),after:Math.max(0,number(change.after,0))}));
    if(!clean.length)return {success:false,message:"Inventarizatsiya farqi topilmadi"};
    try{
      const data=await api.post("/api/inventory/counts",{storeId,requireApproval:Boolean(requireApproval),changes:clean});
      scheduleWorkspaceRefresh();
      return {success:true,pending:Boolean(requireApproval),count:data.count||data,storeName};
    }catch(error){return apiFailure(error,"Inventarizatsiyani saqlab bo‘lmadi")}
  },[currentStoreId,currentStore?.name,hydrateWorkspace,scheduleWorkspaceRefresh]);

  const commitInventoryCountReview = useCallback(async ({ countId, decision } = {}) => {
    if(!countId||!["approve","reject"].includes(decision))return {success:false,message:"Inventarizatsiya amali noto‘g‘ri"};
    try{
      const data=await api.post(`/api/inventory/counts/${encodeURIComponent(countId)}/review`,{decision});
      scheduleWorkspaceRefresh();
      return {success:true,status:String(data.count?.status||decision).toUpperCase(),count:data.count||data};
    }catch(error){const result=apiFailure(error,"Inventarizatsiyani ko‘rib chiqib bo‘lmadi");if(error?.code==="INVENTORY_COUNT_CONFLICT")return {...result,conflict:true,conflicts:error?.details||[]};return result}
  },[hydrateWorkspace,scheduleWorkspaceRefresh]);

  const loadSaleHolds = useCallback(async (storeId = currentStoreId) => {
    if(!storeId)return {success:true,holds:[]};
    try{const data=await api.get(`/api/sales/holds?storeId=${encodeURIComponent(storeId)}`);return {success:true,holds:data.holds||[]}}
    catch(error){return apiFailure(error,"Ushlab turilgan savatlarni yuklab bo‘lmadi")}
  },[currentStoreId]);

  const createSaleHold = useCallback(async ({ name, cart, customer = "", customerId = "", clientReference = "", note = "", cartDiscountPct = 0, total = 0, storeId = currentStoreId, shiftId = activeShift?.id || null } = {}) => {
    if(!storeId||!(cart||[]).length)return {success:false,message:"Savat bo‘sh"};
    try{
      const data=await api.post("/api/sales/holds",{storeId,shiftId,name:String(name||"Savat").trim()||"Savat",cart,customerId:customerId||null,clientReference,customer:String(customer||""),note:String(note||""),cartDiscountPct:number(cartDiscountPct,0),total:number(total,0)});
      return {success:true,hold:data.hold||data};
    }catch(error){const failure=apiFailure(error,"Savat saqlanmadi");if(error?.code==="VALIDATION_ERROR"&&Array.isArray(error.details))failure.message=error.details.map(issue=>`${issue.path}: ${issue.message}`).join("; ");return failure;}
  },[currentStoreId,activeShift?.id]);

  const deleteSaleHold = useCallback(async (holdId) => {
    if(!holdId)return {success:false,message:"Savat topilmadi"};
    try{const data=await api.delete(`/api/sales/holds/${encodeURIComponent(holdId)}`);return {success:true,hold:data.hold||null}}
    catch(error){return apiFailure(error,"Ushlab turilgan savatni o‘chirib bo‘lmadi")}
  },[]);

  const commitSaleTransaction = useCallback(async ({ sale, productUpdates = [], activity = null, storeId = currentStoreId, lockHeld = false } = {}) => {
    if(!sale||!storeId||!(sale.items||[]).length)return {success:false,message:"Savdo ma’lumotlari to‘liq emas"};
    const journalKey=attemptKey(currentUser?.organizationId,storeId,currentUser?.id,'sale');
    const execute=async()=>{
    const pending=readAttempt(window.localStorage,journalKey);
    if(pending&&pending.clientReference!==String(sale.id))return {success:false,state:'unknown',message:'Avval oldingi savdo natijasini tekshiring.'};
    try{sale=beginAttempt(window.localStorage,journalKey,{clientReference:String(sale.id),payload:sale}).payload}
    catch{return {success:false,status:400,message:'Savdo qurilmaga saqlanmadi. Saqlash joyini tekshiring.'}}
    const paymentMix=sale.loyaltyRedemption?(sale.paymentBreakdown||{}):sale.paymentMethod==="split"?(sale.paymentBreakdown||{}):sale.paymentMethod==="credit"?(sale.paymentBreakdown||{cash:0,card:0,transfer:0}):{[sale.paymentMethod||"cash"]:number(sale.total,0)};
    const payments=["cash","card","transfer"].map((method)=>({method,amount:Math.max(0,number(paymentMix?.[method],0))})).filter((row)=>row.amount>0);
    try{
      const data=await api.post("/api/sales",{
        storeId,shiftId:sale.shiftId||null,clientReference:String(sale.id||""),businessDate:sale.businessDateISO||sale.dateISO,
        items:(sale.items||[]).map((item)=>({productId:item.productId||item.id,quantity:Math.max(0,number(item.quantity??item.qty,0)),unitPrice:Math.max(0,number(item.promotionQuote?item.sellPrice:item.finalPrice??item.price??item.sellPrice,0)),discountPercent:0,...(item.promotionQuote?{promotionQuote:item.promotionQuote}:{}),metadata:{packUnit:item.packUnit||null,tracking:item.tracking||null,originalUnitPrice:number(item.sellPrice??item.price,0),itemDiscountPercent:number(item.discountPercent,0),cartDiscountPercent:number(item.cartDiscountPercent??sale.cartDiscountPercent,0)}})),
        payments,...(sale.loyaltyRedemption?{loyaltyRedemption:sale.loyaltyRedemption}:{}),customer:typeof sale.customer==="object"&&sale.customer!==null?sale.customer:{name:String(sale.customer||"")},customerId:sale.customerId||null,creditAmount:number(sale.creditAmount,0),creditDueDate:sale.creditDueDate||null,metadata:{note:sale.note||"",frontendSubtotal:number(sale.subtotal,0),frontendDiscountTotal:number(sale.discountTotal,0),paymentMethod:sale.paymentMethod||"cash",cashTendered:sale.cashTendered,change:sale.change,...(sale.source==='pos-pro'?{source:'pos-pro',externalPaymentConfirmation:sale.externalPaymentConfirmation||null}:{})},
      });
      const server=data?.sale||data;
      if(!isConfirmedSale(server))throw new Error("Savdo javobi toliq emas; natijani tekshiring.");
      scheduleWorkspaceRefresh();
      const committed={...sale,clientReference:sale.id,id:server.id||sale.id,saleNumber:server.sale_number||server.saleNumber||sale.saleNumber,createdAt:server.created_at||server.createdAt||sale.createdAt};
      return {success:true,sale:committed};
    }catch(error){
      if(pending||!isDefiniteWriteRejection(error)){
        try{const found=await api.get(`/api/sales/reconciliation?storeId=${encodeURIComponent(storeId)}&clientReference=${encodeURIComponent(sale.id)}`);
          if(found.state==='confirmed'&&isConfirmedSale(found.sale)){scheduleWorkspaceRefresh();return {success:true,sale:{...sale,id:found.sale.id,saleNumber:found.sale.sale_number,createdAt:found.sale.created_at},reconciled:true}}
        }catch{/* Unknown retains the exact intent for a safe retry. */}
        settleAttempt(window.localStorage,journalKey,'unknown');
        return {success:false,state:'unknown',message:'Tolov natijasi tekshirilmoqda. Shu savdoni tekshiring yoki xavfsiz qayta urining.'};
      }
      settleAttempt(window.localStorage,journalKey,'rejected');
      return {...apiFailure(error,"Savdoni saqlab bo‘lmadi"),state:'rejected'};
    }
    };
    return lockHeld?execute():withAttemptLock(journalKey,execute);
  },[currentStoreId,currentUser?.id,currentUser?.organizationId,hydrateWorkspace,scheduleWorkspaceRefresh]);

  const commitReturnTransaction = useCallback(async ({ saleId, updatedSale, productUpdates = [], stockStoreId = currentStoreId, returnRecord, cashMovement = null, activity = null } = {}) => {
    if(!saleId||!returnRecord?.productId||number(returnRecord.quantity,0)<=0)return {success:false,message:"Qaytarish ma’lumotlari to‘liq emas"};
    try{
      const key=refundAttemptKey(currentUser?.organizationId,currentUser?.id,stockStoreId,saleId,returnRecord.productId);
      const payload=await prepareRefundPayload(window.localStorage,key,{
        productId:returnRecord.productId,quantity:number(returnRecord.quantity,0),reason:String(returnRecord.reason||"Qaytarish").trim(),refundMethod:returnRecord.refundMethod||"original",
        refundShiftId:returnRecord.refundShiftId||activeShift?.id||null,refundBreakdown:undefined,
        clientReference:String(returnRecord.clientReference||returnRecord.id||""),
        metadata:{businessDateISO:returnRecord.businessDateISO||"",dateISO:returnRecord.dateISO||"",tracking:returnRecord.tracking||null},
      });
      const data=await api.post(`/api/sales/${encodeURIComponent(saleId)}/returns`,payload);
      if(!isConfirmedRefund(data?.return))throw new Error('Qaytarish javobi to‘liq emas. Aynan shu qaytarishni qayta tekshiring.');
      scheduleWorkspaceRefresh();
      return {success:true,sale:updatedSale,returnRecord:{...returnRecord,id:data.return?.id||returnRecord.id,amount:number(data.return?.amount,returnRecord.amount),refundBreakdown:data.return?.refundBreakdown||data.return?.metadata?.refundBreakdown||returnRecord.refundBreakdown,loyaltyRefund:data.return?.loyaltyRefund||data.return?.metadata?.loyaltyRefund||null}};
    }catch(error){return apiFailure(error,"Qaytarishni saqlab bo‘lmadi")}
  },[currentStoreId,currentUser?.organizationId,currentUser?.id,activeShift?.id,hydrateWorkspace,scheduleWorkspaceRefresh]);

  const commitBusinessDay = useCallback(async ({ day, storeId = currentStoreId, storeName = currentStore?.name, activity = null } = {}) => {
    if(!day?.businessDateISO&&!day?.dateISO)return {success:false,message:"Kunlik savdo sanasi topilmadi"};
    try{
      const data=await api.post("/api/sales/business-days/close",{storeId,businessDate:day.businessDateISO||day.dateISO,metadata:{clientReference:day.id||"",storeName:storeName||""}});
      scheduleWorkspaceRefresh();return {success:true,day:data.day||data};
    }catch(error){return apiFailure(error,"Biznes kunini yakunlab bo‘lmadi")}
  },[currentStoreId,currentStore?.name,hydrateWorkspace,scheduleWorkspaceRefresh]);

  const saveSupplier = useCallback(async ({ id = null, payload } = {}) => {
    if(!payload?.name)return {success:false,message:"Ta’minotchi nomini kiriting"};
    const body={name:String(payload.name||"").trim(),phone:String(payload.phone||"").trim(),contactName:String(payload.contact||payload.contactName||"").trim(),telegram:String(payload.telegram||"").trim(),metadata:{deadline:payload.deadline||"",notes:payload.notes||""}};
    try{
      const data=id?await api.patch(`/api/suppliers/${encodeURIComponent(id)}`,body):await api.post("/api/suppliers",body);
      scheduleWorkspaceRefresh();
      return {success:true,supplier:data.supplier||data};
    }catch(error){return apiFailure(error,"Ta’minotchini saqlab bo‘lmadi")}
  },[hydrateWorkspace,scheduleWorkspaceRefresh]);

  const setSupplierArchived = useCallback(async (supplierId, archived) => {
    if(!supplierId)return {success:false,message:"Ta’minotchi topilmadi"};
    try{
      const data=await api.post(`/api/suppliers/${encodeURIComponent(supplierId)}/${archived?"archive":"restore"}`,{});
      scheduleWorkspaceRefresh();
      return {success:true,supplier:data.supplier||data};
    }catch(error){return apiFailure(error,"Ta’minotchi holatini yangilab bo‘lmadi")}
  },[hydrateWorkspace,scheduleWorkspaceRefresh]);

  const commitSupplierPayment = useCallback(async ({ supplierId, invoiceId = "", amount = 0, method = "cash", note = "", payFromRegister = false } = {}) => {
    if(!supplierId||number(amount,0)<=0)return {success:false,message:"To‘lov ma’lumotlari to‘liq emas"};
    const journalKey=attemptKey(currentUser?.organizationId,currentStoreId,currentUser?.id,`supplier-payment:${supplierId}`);
    let packet;
    try{
      packet=await prepareFinancialAttempt(window.localStorage,journalKey,{invoiceId:invoiceId||null,storeId:currentStoreId||null,shiftId:method==="cash"&&payFromRegister?(activeShift?.id||null):null,fromRegister:method==="cash"&&payFromRegister,amount:number(amount,0),method,note:String(note||"")});
      const data=await api.post(`/api/suppliers/${encodeURIComponent(supplierId)}/payments`,packet.payload);
      if(!isConfirmedFinancialRecord(data?.payment))throw new Error('To‘lov javobi to‘liq emas. Aynan shu to‘lovni qayta tekshiring.');
      await settleFinancialAttempt(window.localStorage,journalKey,packet.clientReference,'confirmed');
      scheduleWorkspaceRefresh();return {success:true,payment:data.payment||data,amount:number(amount,0)};
    }catch(error){if(packet)await settleFinancialAttempt(window.localStorage,journalKey,packet.clientReference,isDefiniteWriteRejection(error)?'rejected':'unknown');return apiFailure(error,"Ta’minotchi to‘lovini saqlab bo‘lmadi")}
  },[currentStoreId,currentUser?.organizationId,currentUser?.id,activeShift?.id,hydrateWorkspace,scheduleWorkspaceRefresh]);

  const commitExpenseTransaction = useCallback(async ({ expense, remove = false, activity = null } = {}) => {
    if(!expense)return {success:false,message:"Xarajat ma’lumotlari to‘liq emas"};
    const creating=!remove&&!(expense.id&&expenses.some((item)=>String(item.id)===String(expense.id)));
    const journalKey=attemptKey(currentUser?.organizationId,expense.storeId||currentStoreId,currentUser?.id,'expense-create');
    let packet;
    try{
      if(remove){if(!expense.id)return {success:false,message:"Xarajat topilmadi"};await api.delete(`/api/expenses/${encodeURIComponent(expense.id)}`);}
      else{
        const body={storeId:expense.storeId||currentStoreId,shiftId:expense.shiftId||null,title:expense.title||expense.name,category:expense.category||"",amount:number(expense.amount,0),paymentMethod:expense.paymentMethod||"cash",note:expense.note||"",metadata:{receiptKey:expense.receiptKey||"",receiptName:expense.receiptName||"",receiptType:expense.receiptType||"",dateISO:expense.dateISO||""}};
        if(!creating)await api.patch(`/api/expenses/${encodeURIComponent(expense.id)}`,body);
        else{
          packet=await prepareFinancialAttempt(window.localStorage,journalKey,body);
          const data=await api.post('/api/expenses',packet.payload);
          if(!isConfirmedFinancialRecord(data?.expense))throw new Error('Xarajat javobi to‘liq emas. Aynan shu xarajatni qayta tekshiring.');
          await settleFinancialAttempt(window.localStorage,journalKey,packet.clientReference,'confirmed');
        }
      }
      scheduleWorkspaceRefresh();return {success:true,expense};
    }catch(error){let state=isDefiniteWriteRejection(error)?'rejected':'unknown';if(packet)state=await settleFinancialAttempt(window.localStorage,journalKey,packet.clientReference,state);return {...apiFailure(error,remove?"Xarajatni o‘chirib bo‘lmadi":"Xarajatni saqlab bo‘lmadi"),state}}
  },[currentStoreId,currentUser?.organizationId,currentUser?.id,expenses,hydrateWorkspace,scheduleWorkspaceRefresh]);

  const commitShiftOpen = useCallback(async ({ shift, activity = null } = {}) => {
    if(!shift?.storeId)return {success:false,message:"Smena ma’lumotlari to‘liq emas"};
    const mutationIdentity=currentWorkspaceIdentityRef.current;
    try{
      const data=await api.post("/api/shifts/open",{storeId:shift.storeId,openingCash:number(shift.openingCash,0),registerKey:`store:${shift.storeId}`,metadata:{businessDateISO:shift.businessDateISO||"",clientReference:shift.id||""}});
      const openedShift=normalizeOpenedShift(data.shift||data,shift);
      if(mutationIdentity===currentWorkspaceIdentityRef.current){
        setActiveShifts((current)=>withOpenedShift(current,openedShift,shift.storeId));
        scheduleWorkspaceRefresh();
      }
      return {success:true,shift:openedShift};
    }catch(error){return apiFailure(error,"Smenani ochib bo‘lmadi")}
  },[scheduleWorkspaceRefresh]);

  const commitShiftMovement = useCallback(async ({ movement, storeId = currentStoreId, activity = null } = {}) => {
    const journalKey=attemptKey(currentUser?.organizationId,storeId,currentUser?.id,'shift-movement');
    const unresolved=readAttempt(window.localStorage,journalKey);
    const shiftId=unresolved?.payload?.shiftId||activeShifts?.[storeId]?.id;
    if(!shiftId)return {success:false,message:"Avval smenani oching"};
    if(!movement||number(movement.amount,0)<=0)return {success:false,message:"Kassa harakati ma’lumotlari to‘liq emas"};
    let packet;
    try {
      // The same attempt survives a lost response, reload and even shift close.
      // Never issue a new reference while an older cash write is unresolved.
      packet=await prepareFinancialAttempt(window.localStorage,journalKey,{
        shiftId,type:movement.type,amount:number(movement.amount,0),
        reason:String(movement.reason||"").trim(),source:'manual',
      });
      const data=await api.post(`/api/shifts/${encodeURIComponent(packet.payload.shiftId)}/movements`,{
        type:packet.payload.type,amount:packet.payload.amount,reason:packet.payload.reason,
        referenceId:packet.clientReference,
      });
      if(!isConfirmedFinancialRecord(data?.movement))throw new Error("Kassa harakati javobi to‘liq emas. Avvalgi urinishni qayta tekshiring.");
      await settleFinancialAttempt(window.localStorage,journalKey,packet.clientReference,'confirmed');
      scheduleWorkspaceRefresh();return {success:true,movement:data.movement,replayed:data?.replayed||false};
    }catch(error) {
      const state=packet?await settleFinancialAttempt(window.localStorage,journalKey,packet.clientReference,isDefiniteWriteRejection(error)?'rejected':'unknown'):'unknown';
      return {...apiFailure(error,"Kassa harakatini saqlab bo‘lmadi"),state};
    }
  },[activeShifts,currentStoreId,currentUser?.organizationId,currentUser?.id,scheduleWorkspaceRefresh]);

  const commitShiftClose = useCallback(async ({ closedShift, storeId = currentStoreId, activity = null } = {}) => {
    const current=activeShifts?.[storeId];if(!current||!closedShift)return {success:false,message:"Joriy smena topilmadi"};
    try{
      const data=await api.post(`/api/shifts/${encodeURIComponent(current.id)}/close`,{actualCash:number(closedShift.closingCash??closedShift.actualCash,0),...(Number.isFinite(closedShift.expectedCash)?{expectedCash:closedShift.expectedCash}:{}),metadata:{differenceReason:closedShift.differenceReason||"",denominationCounts:closedShift.denominationCounts||null,duration:closedShift.duration||""}});
      scheduleWorkspaceRefresh();return {success:true,shift:data.shift||data};
    }catch(error){return apiFailure(error,"Smenani yopib bo‘lmadi")}
  },[activeShifts,currentStoreId,hydrateWorkspace,scheduleWorkspaceRefresh]);

  const loadBillingDraft = useCallback(async () => {
    try{const data=await api.get("/api/billing/draft");const draft=data.draft||null;setBillingDraft(draft);return {success:true,draft,stale:Boolean(data.stale)}}
    catch(error){return apiFailure(error,"To‘lov draftini yuklab bo‘lmadi")}
  },[]);

  const createBillingDraft = useCallback(async (payload = {}) => {
    try{
      const data=await api.post("/api/billing/draft",payload);
      const draft=data.draft||null;setBillingDraft(draft);
      return {success:true,draft};
    }catch(error){return apiFailure(error,"To‘lov draftini yaratib bo‘lmadi")}
  },[]);

  const cancelBillingDraft = useCallback(async (draftId = billingDraft?.id) => {
    if(!draftId){setBillingDraft(null);return {success:true}}
    try{await api.post(`/api/billing/draft/${encodeURIComponent(draftId)}/cancel`,{});setBillingDraft((current)=>current?.id===draftId?null:current);return {success:true}}
    catch(error){return apiFailure(error,"To‘lov draftini bekor qilib bo‘lmadi")}
  },[billingDraft?.id]);

  const getBillingReceipt = useCallback(async (receiptId) => {
    if(!receiptId)return {success:false,message:"Chek topilmadi"};
    const path=currentUser?.appRole===ROLES.PLATFORM_ADMIN?`/api/platform/receipts/${encodeURIComponent(receiptId)}`:`/api/billing/receipts/${encodeURIComponent(receiptId)}`;
    try{const blob=await api.blob(path);return {success:true,blob}}
    catch(error){return apiFailure(error,"Chekni ochib bo‘lmadi")}
  },[currentUser?.appRole]);

  const commitBillingSubmission = useCallback(async ({ draftId = billingDraft?.id, file } = {}) => {
    if(!draftId)return {success:false,message:"To‘lov drafti topilmadi"};
      if(!file&&Number(billingDraft?.totalAmount)!==0)return {success:false,message:"To‘lov chekini yuklang"};
    let receiptId="";
    try{
        if(file){
          const upload=await api.upload("/api/billing/receipts",file);
          receiptId=upload.receipt?.id||"";
          if(!receiptId)return {success:false,message:"Chek serverga yuklanmadi"};
        }
        const data=await api.post("/api/billing/payments",{draftId,...(receiptId?{receiptId}:{})});
      setBillingDraft(null);
      scheduleWorkspaceRefresh();
      return {success:true,payment:data.payment||data};
    }catch(error){
      if(receiptId)await api.delete(`/api/billing/receipts/${encodeURIComponent(receiptId)}`).catch(()=>undefined);
      return apiFailure(error,"To‘lovni yuborib bo‘lmadi");
    }
  },[billingDraft?.id,billingDraft?.totalAmount,hydrateWorkspace,scheduleWorkspaceRefresh]);

  const commitBillingReview = useCallback(async ({ paymentId, status, reason = "" } = {}) => {
    if(!paymentId)return {success:false,message:"To‘lov topilmadi"};
    try{
      const data=await api.post(`/api/platform/payments/${encodeURIComponent(paymentId)}/review`,{status,reason});
      scheduleWorkspaceRefresh();
      return {success:true,payment:data.payment||data};
    }catch(error){return apiFailure(error,"To‘lov holatini yangilab bo‘lmadi")}
  },[hydrateWorkspace,scheduleWorkspaceRefresh]);

  useEffect(() => {
    const organizationId = currentUser?.organizationId;
    if (!organizationId || organizationId === "org-1" || currentUser?.appRole === ROLES.PLATFORM_ADMIN) return;
    const storeCount = stores.filter((store) => store.active !== false).length;
    setOrganizationsState((previous) => {
      let changed = false;
      const next = previous.map((organization) => {
        if (organization.id !== organizationId || Number(organization.stores || 0) === storeCount) return organization;
        changed = true;
        return { ...organization, stores: storeCount };
      });
      return changed ? next : previous;
    });
  }, [stores, currentUser?.organizationId, currentUser?.appRole]);

  const reloadStore = useCallback((options)=>hydrateWorkspace(options),[hydrateWorkspace]);
  const value = useMemo(() => ({
    inventory,generateBarcode,saveProduct,setProductArchived,deleteProduct,patchProducts,inventoryState,getStoreStock,getStoreProduct,commitInventoryAdjustment,commitInventoryReceipt,recoverInventoryReceipt,commitInventoryTransferCreate,recoverInventoryTransfer,commitInventoryTransferTransition,commitInventoryCountSubmit,commitInventoryCountReview,loadSaleHolds,createSaleHold,deleteSaleHold,commitSaleTransaction,commitReturnTransaction,commitBusinessDay,saveSupplier,setSupplierArchived,commitSupplierPayment,commitExpenseTransaction,commitShiftOpen,commitShiftMovement,commitShiftClose,
    dailySales,setDailySales,salesHistory,setSalesHistory,suppliers,setSuppliers,
    expenses,setExpenses,returns,setReturns,activeShift,activeShifts,shiftHistory,setShiftHistory,
    telegramSettings,setTelegramSettings,activityLogs,setActivityLogs,addActivityLog,inventoryTransfers,setInventoryTransfers,stockMovements,setStockMovements,inventoryCounts,setInventoryCounts,stores,setStores,
    currentStore,currentStoreId,selectedStoreId,setSelectedStoreId,addStore,updateStore,branchAssignmentValid,organizations,payments,platformOverview,billingDraft,loadBillingDraft,createBillingDraft,cancelBillingDraft,getBillingReceipt,commitBillingSubmission,commitBillingReview,
    uiPreferences,setUiPreferences,resetUiPreferences,uiPreferenceStatus,retryUiPreferences,businessFeatures,setBusinessFeatures,workspaceSettings,setWorkspaceSettings,effectiveWorkspaceSettings,
    employees,setEmployees,rolePermissions,setRolePermissions,hasPermission,workspaceReady,workspaceLoadError,persistenceError,workspaceSaveState,retryWorkspaceSettings,catalogComplete,catalogError,catalogEpoch,ensureCatalog,loading:!workspaceReady,loadingMessage:workspaceReady?"":"Ish maydoni yuklanmoqda...",error:"",reloadStore,
  }), [catalogComplete,catalogError,catalogEpoch,ensureCatalog,inventory,generateBarcode,saveProduct,setProductArchived,deleteProduct,patchProducts,inventoryState,getStoreStock,getStoreProduct,commitInventoryAdjustment,commitInventoryReceipt,recoverInventoryReceipt,commitInventoryTransferCreate,recoverInventoryTransfer,commitInventoryTransferTransition,commitInventoryCountSubmit,commitInventoryCountReview,loadSaleHolds,createSaleHold,deleteSaleHold,commitSaleTransaction,commitReturnTransaction,commitBusinessDay,saveSupplier,setSupplierArchived,commitSupplierPayment,commitExpenseTransaction,commitShiftOpen,commitShiftMovement,commitShiftClose,dailySales,salesHistory,suppliers,expenses,returns,activeShift,activeShifts,shiftHistory,telegramSettings,activityLogs,addActivityLog,inventoryTransfers,stockMovements,inventoryCounts,stores,currentStore,currentStoreId,selectedStoreId,setSelectedStoreId,addStore,updateStore,branchAssignmentValid,organizations,payments,platformOverview,billingDraft,loadBillingDraft,createBillingDraft,cancelBillingDraft,getBillingReceipt,commitBillingSubmission,commitBillingReview,uiPreferences,setUiPreferences,resetUiPreferences,uiPreferenceStatus,retryUiPreferences,businessFeatures,workspaceSettings,effectiveWorkspaceSettings,employees,rolePermissions,hasPermission,workspaceReady,workspaceLoadError,persistenceError,workspaceSaveState,retryWorkspaceSettings,reloadStore]);

  return <StoreContext.Provider value={value}>{children}</StoreContext.Provider>;
};

export const useStore = () => {
  const value = useContext(StoreContext);
  if (!value) throw new Error("useStore must be used inside StoreProvider");
  return value;
};
