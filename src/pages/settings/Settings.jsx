import {useLocale} from "../../i18n/LocaleContext";
import {newPasswordError} from '../../utils/passwordPolicy';
import {receiptHtml,printReceipt,workspaceReceiptOptions} from "../posPro/receiptFormat";
import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { FiAlertTriangle, FiBell, FiCheck, FiChevronLeft, FiClock, FiCopy, FiCreditCard, FiDatabase, FiDownload, FiGrid, FiLayers, FiMapPin, FiMonitor, FiPrinter, FiRotateCcw, FiSearch, FiSettings, FiShield, FiSliders, FiSmartphone, FiUsers } from "react-icons/fi";
import { useAuth } from "../../context/AuthContext";
import { useStore } from "../../context/StoreContext";
import { DEFAULT_BUSINESS_FEATURES } from "../../config/uiDefaults";
import { BILLING_CONFIG } from "../../config/billing";
import { ROLE_LABELS, ROLES, isBranchEmployee, legacyRoleForAppRole, canAdministerStaff, buildStaffRolePatch } from "../../config/roles";
import { createTelegramConnection, waitForTelegramConnection, disconnectTelegramGroup, updateTelegramConnectionSettings, sendTelegramTestMessage } from "../../services/telegramService";
import { PageHeader, StatusBadge, PremiumSelect, PremiumTimeInput, ColumnPicker, PremiumCheckbox } from "../../components/Ui";
import { formatUzPhone, isValidUzPhone, sameUzPhone } from "../../utils/phone";
import Modal from "../../components/Modal";
import { ExportCenter, SystemDiagnostics } from "./SettingsTools";
import { useFeedback } from "../../context/FeedbackContext";
import useUnsavedGuard from "../../utils/useUnsavedGuard";
import usePersistentColumns from "../../utils/usePersistentColumns";
import { isCurrentTelegramConnectAttempt, openTelegramHandoff, sendTelegramHandoff, telegramConnectActionState, telegramFallbackPollWindow, telegramFallbackState } from "./telegramConnectState";
import { settingsSearchForTab, settingsTabFromSearch, SETTINGS_GROUPS, searchSettingsTabs } from "./settingsNavigation";
import SettingsHistory from "./SettingsHistory";
import ReceiptLogo from "./ReceiptLogo";
import PromotionSettings from "./PromotionSettings";
import "./settingsPremium.scss";

const tabs=[
  ["Tashkilot",FiSettings],["Filiallar",FiMapPin],["Xodimlar",FiUsers],["Ruxsatlar",FiShield],["Chek",FiPrinter],["POS",FiCreditCard],["Ombor",FiLayers],["Ish kuni",FiClock],["Bildirishnomalar",FiBell],["Telegram",FiSmartphone],["Interfeys",FiSliders],["Funksiyalar",FiGrid],["Eksport",FiDownload],["Diagnostika",FiDatabase],["Tarix",FiClock],["Xavfsizlik",FiShield],
];
const COMMERCE_RELEASE=import.meta.env.VITE_ZENIX_COMMERCE_OFFERS_ENABLED==="true";
const STORE_SCOPED_TABS=new Set(["Chek","POS","Ombor","Ish kuni","Bildirishnomalar"]);
const settingsSearchIndex=[
  ["Biznes nomi, telefon, manzil, valyuta, vaqt zonasi","Tashkilot"],["Filial nomi, filial limiti","Filiallar"],["Xodim, login, rol, parol","Xodimlar"],["Ruxsat, modul","Ruxsatlar"],["Chek, printer, chop etish, chek osti matni, logo","Chek"],["POS, to‘lov, chegirma, shtrix-kod, savat, naqd, karta, o‘tkazma","POS"],["Ombor, qoldiq, transfer, inventarizatsiya","Ombor"],["Smena, ish kuni, yopilish, vaqt","Ish kuni"],["Bildirishnoma, kam qoldiq, tarif, tasdiqlash","Bildirishnomalar"],["Telegram, bot, guruh","Telegram"],["Mavzu, asosiy rang, matn, interfeys","Interfeys"],["Biznes turi, IMEI, partiya, yaroqlilik, variant, loyalty, bonus, ball, sodiqlik, aksiya, 2+1, 3+1","Funksiyalar"],["Eksport, CSV, JSON, nusxa, yuklab olish","Eksport"],["Diagnostika, internet, printer, xotira, PWA, Telegram","Diagnostika"],["O‘zgarishlar, tarix, kim o‘zgartirdi","Tarix"],["Parol, xavfsizlik, sessiya, faol qurilma, hisobdan chiqish","Xavfsizlik"],
];

const SwitchRow=({title,desc,checked,onChange,disabled=false})=><div className="pro-switch-row"><div><strong>{title}</strong>{desc&&<small>{desc}</small>}</div><label className="pro-switch"><input type="checkbox" aria-label={title} checked={checked} disabled={disabled} onChange={e=>!disabled&&onChange(e.target.checked)}/><span/></label></div>;

function Settings(){
  const {t,locale}=useLocale();
  const tabKeys={"Tashkilot":"settings.organization","Filiallar":"settings.branches","Xodimlar":"settings.staff","Ruxsatlar":"settings.permissions","Chek":"settings.receipt","POS":null,"Ombor":"nav.inventory","Ish kuni":"settings.workday","Bildirishnomalar":"settings.notifications","Telegram":null,"Interfeys":"settings.interface","Funksiyalar":"settings.features","Eksport":"settings.export","Diagnostika":"settings.diagnostics","Tarix":"settings.history","Xavfsizlik":"profile.security"};
  const groupKeys={business:"settings.businessGroup",sales:"settings.salesGroup",automation:"settings.automationGroup",system:"settings.systemGroup"};
  const tabLabel=name=>tabKeys[name]?t(tabKeys[name]):name;
  const groupLabel=group=>group&&groupKeys[group.id]?t(groupKeys[group.id]):group?.label;
  const roleLabel=role=>ROLE_LABELS[role]?t("role."+role):role;

  const {currentUser,createWorkspaceUser,updateWorkspaceUser,resetWorkspaceUserPassword}=useAuth();
  const location=useLocation();
  const navigate=useNavigate();
  const {notify,confirm,undo}=useFeedback();
  const {workspaceSaveState,retryWorkspaceSettings,ensureCatalog,catalogComplete,stores,setStores,addStore:createStore,updateStore,currentStore,currentStoreId,telegramSettings,setTelegramSettings,uiPreferences,setUiPreferences,resetUiPreferences,uiPreferenceStatus,retryUiPreferences,businessFeatures,setBusinessFeatures,workspaceSettings,setWorkspaceSettings,persistenceError,employees,setEmployees,organizations,rolePermissions,setRolePermissions,addActivityLog,hasPermission,inventoryState,activeShifts,inventoryTransfers,inventoryCounts}=useStore();
  const canWrite=hasPermission("settingsWrite",currentUser?.appRole);
  const canManagePermissions=currentUser?.appRole===ROLES.OWNER;
  const tab=settingsTabFromSearch(location.search); const [mobileSectionOpen,setMobileSectionOpen]=useState(false); const [testSent,setTestSent]=useState(false); const [telegramBusy,setTelegramBusy]=useState(false); const [telegramClock,setTelegramClock]=useState(()=>Date.now()); const [advancedUi,setAdvancedUi]=useState(false);
  const [settingsQuery,setSettingsQuery]=useState("");const [scope,setScope]=useState("global");
  const settingsSearchRef=useRef(null);
  const storeNameBaselines=useRef(new Map());const telegramSavePending=useRef(false);const telegramConnectAttempt=useRef(0);const telegramConnectAbort=useRef(null);
  const [employeeModal,setEmployeeModal]=useState(false);const [employeeBusy,setEmployeeBusy]=useState(false);const [employeeError,setEmployeeError]=useState("");
  const [permissionEmployee,setPermissionEmployee]=useState(null);const [permissionSaveBusy,setPermissionSaveBusy]=useState(false);const permissionSaveRef=useRef(false);
  const [mobilePermissionRole,setMobilePermissionRole]=useState(ROLES.MANAGER);
  const [passwordEmployee,setPasswordEmployee]=useState(null);const [passwordValue,setPasswordValue]=useState("");const [passwordError,setPasswordError]=useState("");const [passwordBusy,setPasswordBusy]=useState(false);
  const [employeeForm,setEmployeeForm]=useState({name:"",phone:"+998",login:"",password:"",role:ROLES.CASHIER,storeId:""});
  const [employeeSearch,setEmployeeSearch]=useState("");
  const [employeeStatus,setEmployeeStatus]=useState("all");
  const [selectedEmployeeIds,setSelectedEmployeeIds]=useState([]);
  useEffect(()=>{setSelectedEmployeeIds([])},[currentStoreId]);
  const employeeColumnDefs=[
    {id:"phone",label:"Telefon"},{id:"login",label:"Kirish nomi"},{id:"role",label:"Rol"},{id:"store",label:"Filial"},{id:"status",label:"Holat"},{id:"account",label:"Hisob"},{id:"permissions",label:"Shaxsiy ruxsat"},
  ];
  const {visible:employeeColumns,toggle:toggleEmployeeColumn,show:showEmployeeColumn}=usePersistentColumns("zenix_settings_employee_columns",employeeColumnDefs);
  useEffect(()=>{if(new URLSearchParams(location.search).has("tab"))setMobileSectionOpen(true)},[location.search]);
  const selectTab=(name)=>{setMobileSectionOpen(true);if(!STORE_SCOPED_TABS.has(name))setScope("global");navigate({pathname:location.pathname,search:settingsSearchForTab(location.search,name)},{replace:true})};
  const employeeFormInitial=useRef(null);
  const employeeFormDirty=!!employeeModal&&!!employeeFormInitial.current&&JSON.stringify(employeeForm)!==JSON.stringify(employeeFormInitial.current);
  const guardEmployeeClose=useUnsavedGuard(employeeFormDirty,"Yangi xodim uchun kiritilgan ma’lumotlar hali saqlanmagan. Chiqsangiz, ular yo‘qoladi.");
  const closeEmployeeModal=()=>{if(employeeBusy)return;guardEmployeeClose(()=>{setEmployeeModal(false);setEmployeeError("");employeeFormInitial.current=null})};
  const scopedSection=(section)=>scope==="store"&&STORE_SCOPED_TABS.has(tab)?{...(workspaceSettings[section]||{}),...(workspaceSettings.storeOverrides?.[currentStoreId]?.[section]||{})}:(workspaceSettings[section]||{});
  const org=workspaceSettings.organization; const pos=scopedSection("pos"); const receipt=scopedSection("receipt"); const inv=scopedSection("inventory"); const businessDay=scopedSection("businessDay"); const notificationSettings=scopedSection("notifications");
  const updateSection=(section,key,value)=>{
    if(!canWrite)return;
    setWorkspaceSettings(prev=>{
      if(scope==="store"&&STORE_SCOPED_TABS.has(tab)){const storeOverrides=prev.storeOverrides||{};const currentOverride=storeOverrides[currentStoreId]||{};return{...prev,storeOverrides:{...storeOverrides,[currentStoreId]:{...currentOverride,[section]:{...(currentOverride[section]||{}),[key]:value}}}}}
      return{...prev,[section]:{...(prev[section]||{}),[key]:value}};
    });
  };
  const clearCurrentStoreOverrides=()=>{if(!canWrite||scope!=="store")return;const sectionByTab={Chek:"receipt",POS:"pos",Ombor:"inventory","Ish kuni":"businessDay",Bildirishnomalar:"notifications"};const section=sectionByTab[tab];if(!section)return;setWorkspaceSettings(prev=>{const all={...(prev.storeOverrides||{})};const row={...(all[currentStoreId]||{})};delete row[section];if(Object.keys(row).length)all[currentStoreId]=row;else delete all[currentStoreId];return{...prev,storeOverrides:all}});addActivityLog({type:"settings",title:"Filial sozlamasi tiklandi",description:`${currentStore?.name||"Filial"} · ${tab} umumiy sozlamaga qaytarildi`})};
  const changeUi=patch=>setUiPreferences(patch);
  const changeFeatures=(patch,businessType)=>{if(!canWrite)return;setBusinessFeatures(state=>typeof patch==="function"?patch(state):patch);addActivityLog({type:"settings",title:"Biznes funksiyalari o‘zgartirildi",description:businessType?`Biznes turi: ${businessType}`:"Funksiyalar yangilandi"});if(businessType)updateSection("organization","businessType",businessType)};
  const filteredTabs=useMemo(()=>{const localizedIndex=[...settingsSearchIndex,...tabs.map(([name])=>[tabLabel(name),name]),...SETTINGS_GROUPS.flatMap(group=>group.tabs.map(name=>[groupLabel(group),name]))];const names=new Set(searchSettingsTabs(localizedIndex,settingsQuery));return tabs.filter(([name])=>names.has(name))},[settingsQuery,locale]);
  const activeGroup=SETTINGS_GROUPS.find(group=>group.tabs.includes(tab));
  const chooseSearchResult=name=>{selectTab(name);setSettingsQuery("")};
  const searchKey=event=>{if(event.key==="Escape"){setSettingsQuery("");return}if(event.key==="Enter"&&settingsQuery.trim()&&filteredTabs.length){event.preventDefault();chooseSearchResult(filteredTabs[0][0])}};
  useEffect(()=>{
    const key=event=>{if((event.ctrlKey||event.metaKey)&&event.key.toLowerCase()==="k"&&!document.querySelector('[role="dialog"],[aria-modal="true"]')){event.preventDefault();settingsSearchRef.current?.focus()}};
    window.addEventListener("keydown",key);return()=>window.removeEventListener("keydown",key);
  },[]);
  const activeStores=stores.filter(s=>s.active!==false);
  const filteredEmployees=useMemo(()=>{
    const query=employeeSearch.trim().toLowerCase();
    return employees.filter((emp)=>{
      if(!isBranchEmployee(emp,currentStoreId))return false;
      const matchesStatus=employeeStatus==="all"||(employeeStatus==="active"?emp.active!==false:emp.active===false);
      if(!matchesStatus)return false;
      if(!query)return true;
      const storeName=stores.find((store)=>store.id===emp.storeId)?.name||"";
      return `${emp.name||""} ${emp.phone||""} ${emp.login||""} ${roleLabel(emp.role)||""} ${storeName}`.toLowerCase().includes(query);
    });
  },[employees,employeeSearch,employeeStatus,stores,currentStoreId]);
  const protectedEmployee=(emp)=>!canAdministerStaff(currentUser?.appRole,emp.role)||emp.role===ROLES.OWNER||emp.accountId===currentUser?.id||String(emp.login||"").toLowerCase()===String(currentUser?.username||"").toLowerCase();
  const selectableEmployees=filteredEmployees.filter((emp)=>!protectedEmployee(emp));
  const selectedEmployees=employees.filter((emp)=>isBranchEmployee(emp,currentStoreId)&&selectedEmployeeIds.includes(emp.id)&&!protectedEmployee(emp));
  const allFilteredEmployeesSelected=selectableEmployees.length>0&&selectableEmployees.every((emp)=>selectedEmployeeIds.includes(emp.id));
  const toggleEmployeeSelection=(id,checked)=>setSelectedEmployeeIds((ids)=>checked?[...new Set([...ids,id])]:ids.filter((item)=>item!==id));
  const toggleAllEmployees=()=>setSelectedEmployeeIds((ids)=>allFilteredEmployeesSelected?ids.filter((id)=>!selectableEmployees.some((emp)=>emp.id===id)):[...new Set([...ids,...selectableEmployees.map((emp)=>emp.id)])]);
  const currentOrg=organizations.find(o=>o.id===currentUser?.organizationId);
  const telegramConnections=telegramSettings.connections||{};
  const legacyTelegram=!Object.keys(telegramConnections).length&&(telegramSettings.connected||telegramSettings.connectionCode)?telegramSettings:null;
  const currentTelegram=telegramConnections[currentStoreId]||legacyTelegram||{connected:false,connectionCode:"",groupName:"",chatId:""};
  const telegramConnectAction=telegramConnectActionState({canWrite,busy:telegramBusy,connecting:currentTelegram.connecting});
  const telegramFallback=telegramFallbackState({...currentTelegram,now:telegramClock});
  const updateTelegramConnection=(updater)=>setTelegramSettings(state=>{
    const previous=(state.connections||{})[currentStoreId]||(!Object.keys(state.connections||{}).length&&(state.connected||state.connectionCode)?state:{});
    const next=typeof updater==="function"?updater(previous):{...previous,...updater};
    return{...state,connections:{...(state.connections||{}),[currentStoreId]:next}};
  });
  useEffect(()=>()=>{telegramConnectAttempt.current+=1;telegramConnectAbort.current?.abort()},[]);
  useEffect(()=>{
    const expiresAt=Number(currentTelegram.fallbackExpiresAt||0);
    const now=Date.now();
    setTelegramClock(now);
    if(currentTelegram.connected||!Number.isFinite(expiresAt)||expiresAt<=now)return;
    const timer=setTimeout(()=>setTelegramClock(Date.now()),Math.max(0,expiresAt-now+25));
    return()=>clearTimeout(timer);
  },[currentStoreId,currentTelegram.connected,currentTelegram.fallbackExpiresAt]);
  const includedStoreCount=currentOrg?.includedStores||BILLING_CONFIG.annual.includedStores;
  const storeLimit=Math.max(includedStoreCount,Number(currentOrg?.storeLimit||includedStoreCount));
  const addStore=async()=>{if(!canWrite||activeStores.length>=storeLimit)return;let index=stores.length+1;let name=`Yangi filial ${index}`;while(stores.some(store=>String(store.name||"").trim().toLowerCase()===name.toLowerCase())){index+=1;name=`Yangi filial ${index}`}const result=await createStore({name});if(!result?.success){notify({tone:"danger",title:"Filial qo‘shilmadi",message:result?.message||"Server xatosi"});return}addActivityLog({type:"settings",title:"Filial qo‘shildi",description:result.store.name,storeId:result.store.id,storeName:result.store.name,changes:[{field:"active",label:"Holat",before:"—",after:"Faol"}]})};
  const storeArchiveBlocker=(id)=>{
    if(activeShifts?.[id])return "Bu filialda ochiq smena bor. Avval smenani yoping.";
    const stocked=(inventoryState||[]).find((product)=>Number(product.stockByStore?.[id]||0)>0);
    if(stocked)return `${stocked.name||"Mahsulot"} va boshqa qoldiqlar mavjud. Avval qoldiqni ko‘chiring yoki nolga tushiring.`;
    const branchRoles=new Set([ROLES.CASHIER,ROLES.SALES,ROLES.WAREHOUSE]);
    const assigned=(employees||[]).find((employee)=>employee.active!==false&&employee.storeId===id&&branchRoles.has(employee.role));
    if(assigned)return `${assigned.name||"Xodim"} shu filialga biriktirilgan. Avval boshqa faol filialga o‘tkazing.`;
    const openTransfer=(inventoryTransfers||[]).find((transfer)=>["PENDING","Draft","IN_TRANSIT","In Transit"].includes(transfer.status)&&(transfer.fromStoreId===id||transfer.toStoreId===id));
    if(openTransfer)return `${openTransfer.id||"Transfer"} yakunlanmagan. Avval transferni yakunlang yoki bekor qiling.`;
    const openCount=(inventoryCounts||[]).find((count)=>count.storeId===id&&["PENDING","CONFLICT"].includes(count.status));
    if(openCount)return `${openCount.id||"Inventarizatsiya"} yakunlanmagan. Avval inventarizatsiyani yoping.`;
    return "";
  };
  const toggleStore=async(id)=>{if(!canWrite)return;const target=stores.find(x=>x.id===id);if(!target)return;const activeCount=stores.filter(x=>x.active!==false).length;if(target.active!==false&&activeCount<=1)return;if(target.active===false&&activeCount>=storeLimit)return;const nextActive=target.active===false;if(!nextActive){const blocker=storeArchiveBlocker(id);if(blocker){notify({tone:"warning",title:"Filialni hozir arxivlab bo‘lmaydi",message:blocker});return}}const result=await updateStore(id,{active:nextActive});if(!result.success){notify({tone:"danger",title:"Filial yangilanmadi",message:result.message});return}addActivityLog({type:"settings",title:nextActive?"Filial tiklandi":"Filial arxivlandi",description:target.name,storeId:id,storeName:target.name,before:target.active!==false?"Faol":"Arxivda",after:nextActive?"Faol":"Arxivda",changes:[{field:"active",label:"Holat",before:target.active!==false?"Faol":"Arxivda",after:nextActive?"Faol":"Arxivda"}]})};
  const finishStoreRename=async(store)=>{const before=storeNameBaselines.current.get(store.id);storeNameBaselines.current.delete(store.id);const after=String(store.name||"").trim();if(before===undefined||String(before).trim()===after)return;const result=await updateStore(store.id,{name:after});if(!result.success){setStores(items=>items.map(x=>x.id===store.id?{...x,name:before}:x));notify({tone:"danger",title:"Filial nomi saqlanmadi",message:result.message});return}addActivityLog({type:"settings",title:"Filial nomi o‘zgartirildi",description:after||before,storeId:store.id,storeName:after||before,before:String(before||"—"),after:after||"—",changes:[{field:"name",label:"Filial nomi",before,after}]})};
  const addEmployee=()=>{if(!canWrite)return;const draft={name:"",phone:"+998",login:"",password:"",role:ROLES.CASHIER,storeId:currentStoreId||activeStores[0]?.id||""};employeeFormInitial.current=draft;setEmployeeError("");setEmployeeForm(draft);setEmployeeModal(true)};
  const createEmployee=async()=>{
    if(!canWrite||employeeBusy)return;
    const name=employeeForm.name.trim(),login=employeeForm.login.trim(),phone=formatUzPhone(employeeForm.phone);
    const policyError=newPasswordError(employeeForm.password);if(policyError){setEmployeeError(policyError);return}
    if(name.length<2||login.length<3||employeeForm.password.length<8||!employeeForm.storeId||!isValidUzPhone(phone)){setEmployeeError("Ism, telefon, filial, kamida 3 belgili login va 8 belgili vaqtinchalik parol kiriting.");return}
    if(employees.some((item)=>item.active!==false&&sameUzPhone(item.phone,phone))){setEmployeeError("Bu telefon raqami boshqa faol xodimda ishlatilgan.");return}
    if(employeeForm.role===ROLES.OWNER&&currentUser?.appRole!==ROLES.OWNER){setEmployeeError("Egasi rolini faqat Egasi bera oladi.");return}
    setEmployeeBusy(true);setEmployeeError("");
    const result=await createWorkspaceUser({name,phone,username:login,password:employeeForm.password,appRole:employeeForm.role,storeId:employeeForm.storeId});
    if(!result.success){setEmployeeBusy(false);setEmployeeError(result.message||"Xodimning kirish hisobini yaratib bo‘lmadi");return}
    setEmployees(items=>[...items,{id:result.user?.id,accountId:result.user?.id,name,phone,login:result.user?.username||login,role:employeeForm.role,storeId:employeeForm.storeId,active:true}]);
    employeeFormInitial.current=null;setEmployeeBusy(false);setEmployeeModal(false);
  };
  const updateEmployeeField=async(emp,key,value)=>{
    if(!canWrite||!canAdministerStaff(currentUser?.appRole,emp.role))return;
    const ownerRow=emp.role===ROLES.OWNER;
    if(ownerRow&&(key==="active"||key==="role")){
      notify({tone:"warning",title:"Asosiy egasi himoyalangan",message:"Asosiy egasining roli yoki faol holatini bu yerdan o‘zgartirib bo‘lmaydi."});
      return;
    }
    if(key==="role"&&value===ROLES.OWNER){
      notify({tone:"warning",title:"Egasi roli himoyalangan",message:"Yangi asosiy egani oddiy rol o‘zgarishi orqali tayinlab bo‘lmaydi."});
      return;
    }
    let normalizedValue=value;
    if(key==="phone"){
      normalizedValue=formatUzPhone(value);
      if(!isValidUzPhone(normalizedValue)){
        // Mask bo‘yicha yozish davomida local qiymatni ko‘rsatamiz, accountga faqat to‘liq raqam yoziladi.
        setEmployees(items=>items.map(item=>item.id===emp.id?{...item,phone:normalizedValue}:item));
        return;
      }
      const duplicate=employees.some(item=>item.id!==emp.id&&item.active!==false&&sameUzPhone(item.phone,normalizedValue));
      if(duplicate){notify({tone:"danger",title:"Telefon band",message:"Bu telefon raqami boshqa faol xodimda ishlatilgan."});return}
    }
    const nextOverrides=key==="role"&&canManagePermissions?{}:(emp.permissionOverrides||{});
    if(emp.accountId||emp.login){
      const result=await updateWorkspaceUser(emp.id,{...(key==="name"?{name:normalizedValue}:{}),...(key==="phone"?{phone:normalizedValue}:{}),...(key==="role"?buildStaffRolePatch(currentUser?.appRole,normalizedValue):{}),...(key==="storeId"?{storeId:normalizedValue}:{}),...(key==="active"?{active:normalizedValue}:{})});
      if(!result.success){notify({tone:"danger",title:"Xodim yangilanmadi",message:result.message||"Kirish hisobini yangilab bo‘lmadi."});return}
    }
    setEmployees(items=>items.map(item=>item.id===emp.id?{...item,[key]:normalizedValue,...(key==="role"?{permissionOverrides:nextOverrides}:{})}:item));
  };
  const applyEmployeeActiveBulk=async(targets,nextActive)=>{
    const successful=[];
    for(const emp of targets){
      if(protectedEmployee(emp))continue;
      if(emp.accountId||emp.login){
        const result=await updateWorkspaceUser(emp.id,{active:nextActive});
        if(!result?.success)continue;
      }
      successful.push(emp.id);
    }
    if(successful.length){
      const ids=new Set(successful);
      setEmployees((items)=>items.map((item)=>ids.has(item.id)?{...item,active:nextActive}:item));
    }
    return successful;
  };
  const bulkEmployeeActive=async(nextActive)=>{
    if(!canWrite||!selectedEmployees.length)return;
    const targets=[...selectedEmployees];
    const accepted=await confirm({
      title:nextActive?"Tanlangan xodimlarni faollashtirasizmi?":"Tanlangan xodimlarni o‘chirasizmi?",
      message:`${targets.length} ta xodimning kirish holati ${nextActive?"faollashadi":"o‘chiriladi"}. Asosiy egasi va joriy hisob bu amalga kirmaydi.`,
      confirmLabel:nextActive?"Faollashtirish":"O‘chirish",cancelLabel:"Bekor qilish",tone:nextActive?"primary":"danger",
    });
    if(!accepted)return;
    const before=targets.map((emp)=>({id:emp.id,active:emp.active!==false}));
    const changed=await applyEmployeeActiveBulk(targets,nextActive);
    if(!changed.length){notify({tone:"warning",title:"Xodimlar yangilanmadi",message:"Tanlangan hisoblarni yangilab bo‘lmadi."});return}
    setSelectedEmployeeIds((ids)=>ids.filter((id)=>!changed.includes(id)));
    addActivityLog({type:"settings",title:nextActive?"Xodimlar faollashtirildi":"Xodimlar o‘chirildi",description:`${changed.length} ta xodim`});
    undo({title:nextActive?"Xodimlar faollashtirildi":"Xodimlar o‘chirildi",message:`${changed.length} ta xodim`,onUndo:async()=>{
      const restore=targets.filter((emp)=>changed.includes(emp.id));
      for(const emp of restore){
        const old=before.find((item)=>item.id===emp.id);
        if(old)await applyEmployeeActiveBulk([emp],old.active);
      }
    }});
  };
  const resetEmployeePassword=(emp)=>{setPasswordEmployee(emp);setPasswordValue("");setPasswordError("")};
  const saveEmployeePassword=async()=>{
    if(!passwordEmployee||passwordBusy)return;
    const policyError=newPasswordError(passwordValue);if(policyError){setPasswordError(policyError);return}
    setPasswordBusy(true);setPasswordError("");
    const result=await resetWorkspaceUserPassword(passwordEmployee.id,passwordValue);
    setPasswordBusy(false);
    if(!result.success){setPasswordError(result.message||"Parolni yangilab bo‘lmadi");return}
    setPasswordEmployee(null);setPasswordValue("");
  };
  const employeePermissionValue=(emp,permission)=>{
    if(emp?.role===ROLES.OWNER)return true;
    if(emp?.permissionOverrides&&Object.prototype.hasOwnProperty.call(emp.permissionOverrides,permission))return emp.permissionOverrides[permission]===true;
    return rolePermissions?.[emp?.role]?.[permission]===true;
  };
  const commitEmployeePermission=async(emp,overrides)=>{
    if(permissionSaveRef.current||!canManagePermissions||!emp?.accountId||emp.role===ROLES.OWNER)return;
    permissionSaveRef.current=true;setPermissionSaveBusy(true);
    try{
      const result=await updateWorkspaceUser(emp.id,{permissionOverrides:overrides});
      if(!result?.success){
        notify({tone:"danger",title:"Ruxsat saqlanmadi",message:result?.message||"Server xatosi. Qayta urinib ko‘ring."});
        return;
      }
      setEmployees(items=>items.map(item=>item.id===emp.id?{...item,permissionOverrides:overrides}:item));
    }catch(error){
      notify({tone:"danger",title:"Ruxsat saqlanmadi",message:error?.message||"Server bilan bog‘lanib bo‘lmadi"});
    }finally{
      permissionSaveRef.current=false;setPermissionSaveBusy(false);
    }
  };
  const setEmployeePermission=async(emp,permission,value)=>{
    if(permissionSaveRef.current)return;
    const defaults=rolePermissions?.[emp?.role]?.[permission]===true;
    const overrides={...(emp?.permissionOverrides||{})};
    if((value===true)===defaults)delete overrides[permission];else overrides[permission]=value===true;
    await commitEmployeePermission(emp,overrides);
  };
  const resetEmployeePermissions=async(emp)=>{
    await commitEmployeePermission(emp,{});
  };
  const startTelegramConnect=async()=>{
    if(!canWrite||telegramBusy)return;
    const telegramWindow=typeof window!=="undefined"?openTelegramHandoff(window.open.bind(window)):null;
    if(!telegramWindow){notify({tone:"warning",title:"Telegram oynasi bloklandi",message:"Brauzerda yangi oynaga ruxsat bering va qayta urinib ko‘ring."});return}
    const attempt=++telegramConnectAttempt.current;
    telegramConnectAbort.current?.abort();
    const controller=new AbortController();
    telegramConnectAbort.current=controller;
    // Preserve the platform document on every device. The blank window is opened
    // synchronously from the click, then receives the one-time Telegram link.
    let telegramNavigated=false;
    setTelegramClock(Date.now());
    updateTelegramConnection(prev=>({...prev,connected:false,deepLink:"",fallbackCommand:"",fallbackExpiresAt:0,connecting:true}));
    setTelegramBusy(true);
    try{
      const result=await createTelegramConnection({storeId:currentStoreId});
      if(!isCurrentTelegramConnectAttempt({signal:controller.signal,attempt,currentAttempt:telegramConnectAttempt.current})){
        if(telegramWindow&&!telegramWindow.closed)telegramWindow.close();
        return;
      }
      navigate({pathname:location.pathname,search:settingsSearchForTab(location.search,"Telegram")},{replace:true});
      const fallbackExpiresAt=Date.now()+Number(result.expiresInSeconds||0)*1000;
      setTelegramClock(Date.now());
      updateTelegramConnection(prev=>({...prev,connected:false,connectionId:"",groupName:"",chatId:"",deepLink:result.deepLink,fallbackCommand:result.fallbackCommand,fallbackExpiresAt,botUsername:result.botUsername,connecting:true}));
      if(!sendTelegramHandoff(telegramWindow,result.deepLink))throw new Error("Telegram oynasi yopilgan. Qayta urinib ko‘ring.");
      telegramNavigated=true;
      addActivityLog({type:"settings",title:"Telegram ulash boshlandi",description:`${currentStore?.name||"Filial"} uchun Telegram guruh tanlash oynasi ochildi`});
      if(telegramConnectAttempt.current===attempt)setTelegramBusy(false);
      const linked=await waitForTelegramConnection({storeId:currentStoreId,signal:controller.signal});
      if(!isCurrentTelegramConnectAttempt({signal:controller.signal,attempt,currentAttempt:telegramConnectAttempt.current}))return;
      updateTelegramConnection(prev=>({...prev,...linked,connecting:false,deepLink:linked.connected?"":result.deepLink,fallbackCommand:linked.connected?"":result.fallbackCommand,fallbackExpiresAt:linked.connected?0:fallbackExpiresAt}));
      if(linked.connected){
        addActivityLog({type:"settings",title:"Telegram guruhi ulandi",description:`${currentStore?.name||"Filial"} · ${linked.groupName||"Telegram guruhi"}`});
        notify({tone:"success",title:"Telegram ulandi",message:`${linked.groupName||"Telegram guruhi"} muvaffaqiyatli bog‘landi.`});
      }else notify({tone:"info",title:"Ulanish kutilmoqda",message:linked.message||"Telegramda guruhni tanlab botni qo‘shing."});
    }catch(error){
      const current=isCurrentTelegramConnectAttempt({signal:controller.signal,attempt,currentAttempt:telegramConnectAttempt.current});
      if(!current){if(!telegramNavigated&&telegramWindow&&!telegramWindow.closed)telegramWindow.close();return}
      if(!telegramNavigated&&telegramWindow&&!telegramWindow.closed)telegramWindow.close();
      updateTelegramConnection(prev=>({...prev,connecting:false}));
      notify({tone:"danger",title:"Telegram ulanmadi",message:error?.message||"Telegram ulanishini boshlash mumkin bo‘lmadi."});
    }finally{if(telegramConnectAbort.current===controller)telegramConnectAbort.current=null;if(telegramConnectAttempt.current===attempt)setTelegramBusy(false)}
  };
  const copyTelegramFallback=async()=>{
    if(!telegramFallback.command)return;
    try{await navigator.clipboard.writeText(telegramFallback.command);notify({tone:"success",title:"Ulash kodi nusxalandi",message:"Telegram guruhiga yuboring."})}
    catch{notify({tone:"warning",title:"Nusxalab bo‘lmadi",message:"Buyruqni belgilab qo‘lda nusxalang."})}
    const timeoutMs=telegramFallbackPollWindow({fallbackExpiresAt:currentTelegram.fallbackExpiresAt});
    if(!timeoutMs)return;
    const attempt=++telegramConnectAttempt.current;
    telegramConnectAbort.current?.abort();
    const controller=new AbortController();
    telegramConnectAbort.current=controller;
    updateTelegramConnection(prev=>({...prev,connecting:true}));
    try{
      const linked=await waitForTelegramConnection({storeId:currentStoreId,signal:controller.signal,timeoutMs});
      if(!isCurrentTelegramConnectAttempt({signal:controller.signal,attempt,currentAttempt:telegramConnectAttempt.current}))return;
      updateTelegramConnection(prev=>({...prev,...linked,connecting:false,fallbackCommand:linked.connected?"":prev.fallbackCommand,fallbackExpiresAt:linked.connected?0:prev.fallbackExpiresAt}));
      if(linked.connected)notify({tone:"success",title:"Telegram ulandi",message:`${linked.groupName||"Telegram guruhi"} muvaffaqiyatli bog‘landi.`});
    }catch(error){
      if(isCurrentTelegramConnectAttempt({signal:controller.signal,attempt,currentAttempt:telegramConnectAttempt.current})){
        updateTelegramConnection(prev=>({...prev,connecting:false}));
        notify({tone:"warning",title:"Ulanish holati tekshirilmadi",message:error?.message||"Qayta urinib ko‘ring."});
      }
    }finally{if(telegramConnectAbort.current===controller)telegramConnectAbort.current=null}
  };
  const disconnectTelegram=async()=>{
    if(!canWrite||telegramBusy)return;
    setTelegramBusy(true);
    try{
      await disconnectTelegramGroup({connectionId:currentTelegram.connectionId});
      updateTelegramConnection(prev=>({...prev,connected:false,connectionId:"",groupName:"",chatId:"",deepLink:"",fallbackCommand:"",fallbackExpiresAt:0,connecting:false,connectedAt:""}));
      addActivityLog({type:"settings",title:"Telegram uzildi",description:`${currentStore?.name||"Filial"} Telegram guruhidan uzildi`});
    }catch(error){notify({tone:"danger",title:"Telegramni uzib bo‘lmadi",message:error?.message||"Qayta urinib ko‘ring."})}
    finally{setTelegramBusy(false)}
  };
  const changeTelegramSetting=async(key,value)=>{
    if(!canWrite||!currentTelegram.connected||telegramBusy||telegramSavePending.current)return;
    telegramSavePending.current=true;
    setTelegramBusy(true);
    const previousValue=currentTelegram.settings?.[key];
    const nextSettings={...(currentTelegram.settings||{}),[key]:value};
    updateTelegramConnection(prev=>({...prev,settings:nextSettings}));
    try{
      await updateTelegramConnectionSettings({connectionId:currentTelegram.connectionId,settings:{[key]:value}});
      notify({tone:"success",title:"Telegram sozlamasi saqlandi"});
    }catch(error){
      updateTelegramConnection(prev=>({...prev,settings:{...(prev.settings||{}),[key]:previousValue}}));
      notify({tone:"danger",title:"Telegram sozlamasi saqlanmadi",message:error?.message||"Qayta urinib ko‘ring."});
    }finally{setTelegramBusy(false);telegramSavePending.current=false}
  };
  const testTelegram=async()=>{
    if(!currentTelegram.connected||telegramBusy)return;
    setTelegramBusy(true);
    try{
      await sendTelegramTestMessage({connectionId:currentTelegram.connectionId});
      setTestSent(true);setTimeout(()=>setTestSent(false),1400);
      notify({tone:"success",title:"Test xabar yuborildi",message:currentTelegram.groupName||"Telegram guruhi"});
    }catch(error){notify({tone:"danger",title:"Test xabar yuborilmadi",message:error?.message||"Qayta urinib ko‘ring."})}
    finally{setTelegramBusy(false)}
  };
  const settingLabels={sale:"Savdo",dailyReport:"Kunlik hisobot",shiftClose:"Smena ochilishi / yopilishi",returns:"Qaytarish",expenses:"Xarajatlar",transfers:"Transferlar",inventoryReceived:"Omborga kirim",lowStock:"Kam qoldiq",outOfStock:"Tugagan mahsulot",supplierDebt:"Ta’minotchi qarzi"};
  const modulePermissionDefs=[
    ["moduleDashboard","Boshqaruv paneli"],["moduleShifts","Kassa / Smena"],["moduleSales","Savdo / POS"],["moduleHistory","Savdo tarixi"],
    ["moduleProducts","Mahsulotlar"],["moduleInventory","Ombor"],["moduleSuppliers","Ta’minotchilar"],["moduleExpenses","Xarajatlar"],
    ["moduleAnalytics","Analitika"],["moduleSellerAnalytics","Sotuvchi tahlili"],["moduleActivityLog","Amallar tarixi"],["moduleSettings","Sozlamalar"],["moduleBilling","Tarif va to‘lovlar"],
  ];
  const actionPermissionDefs=[
    ["productWrite","Mahsulot yaratish / tahrirlash"],["inventoryAdjust","Ombor qoldig‘ini o‘zgartirish"],["transferView","Transferlarni ko‘rish"],["transferCreate","Transfer yaratish"],["transferApprove","Transferni jo‘natish / tasdiqlash"],["transferReceive","Transferni qabul qilish"],["transferCancel","Transferni bekor qilish"],["customerFinancialWrite","Mijoz moliyaviy sozlamalarini boshqarish"],["supplierWrite","Ta’minotchini boshqarish"],["returns","Qaytarish"],["expensesWrite","Xarajat qo‘shish"],["analytics","Analitika amallari"],["shiftRecon","Smena hisob-kitobi"],["inventoryCountApprove","Inventarizatsiyani tasdiqlash"],["closeBusinessDay","Savdo kunini yopish"],["dataExport","Ma’lumot eksport qilish"],["settingsWrite","Sozlamalarni o‘zgartirish"],["billingWrite","Tarif va to‘lovlarni boshqarish"],
  ];
  const permissionRoles=[ROLES.OWNER,ROLES.ADMIN,ROLES.MANAGER,ROLES.CASHIER,ROLES.SALES,ROLES.WAREHOUSE];
  const togglePermission=(permission,role)=>{if(!canManagePermissions||role===ROLES.OWNER)return;setRolePermissions(prev=>({...prev,[role]:{...(prev[role]||{}),[permission]:prev?.[role]?.[permission]!==true}}));addActivityLog({type:"settings",title:"Rol ruxsati o‘zgartirildi",description:`${role} · ${permission}`})};
  const paymentLabels={cash:"Naqd",card:"Karta",transfer:"O‘tkazma",split:"Aralash"};
  const paymentMethods={cash:true,card:true,transfer:true,split:true,...(pos.paymentMethods||{})};
  const togglePaymentMethod=(key,value)=>{
    const active=Object.values(paymentMethods).filter(Boolean).length;if(!value&&active<=1)return;
    const next={...paymentMethods,[key]:value};updateSection("pos","paymentMethods",next);
    if(!next[pos.defaultPayment]){const fallback=Object.keys(next).find(item=>next[item]);if(fallback)updateSection("pos","defaultPayment",fallback)}
  };
  const applyPreset=(type)=>{
    const presets={
      clothing:{...DEFAULT_BUSINESS_FEATURES,sizeColor:true,variants:true,batchExpiry:false,serialImei:false,weightVolume:false},
      grocery:{...DEFAULT_BUSINESS_FEATURES,batchExpiry:true,weightVolume:true,serialImei:false,warranty:false},
      electronics:{...DEFAULT_BUSINESS_FEATURES,serialImei:true,warranty:true,variants:false,batchExpiry:false},
      cosmetics:{...DEFAULT_BUSINESS_FEATURES,variants:true,batchExpiry:true,serialImei:false,warranty:false},
      universal:{...DEFAULT_BUSINESS_FEATURES},
    };
    changeFeatures(presets[type]||presets.universal,type);
    addActivityLog({type:"settings",title:"Biznes turi tanlandi",description:type});
  };
  const sampleReceipt={saleNumber:"TEST",store:currentStore?.name||"Filial",sellerName:"Sinov kassiri",createdAt:new Date().toISOString(),paymentMethod:"cash",paymentBreakdown:{cash:205000},cashTendered:210000,change:5000,total:205000,items:[{name:"Mahsulot",quantity:1,unit:"dona",unitPrice:120000,lineTotal:120000},{name:"Mahsulot 2",quantity:1,unit:"dona",unitPrice:85000,lineTotal:85000}]};
  const sampleReceiptOptions=workspaceReceiptOptions({organization:org,receipt},{locale});
  const printReceiptTest=()=>printReceipt(sampleReceipt,sampleReceiptOptions,error=>notify({tone:"warning",title:"Sinov cheki chop etilmadi",message:error.message}));

  return <div className="pro-page settings-pro"><PageHeader title={t("nav.settings")} subtitle={t("settings.subtitle")} actions={<><span role="status" className={`settings-autosave ${persistenceError?"failed":workspaceSaveState||"idle"}`}>{persistenceError?<FiAlertTriangle/>:workspaceSaveState==="saved"?<FiCheck/>:<FiClock/>} {workspaceSaveState==="conflict"?"Sozlamalar konflikti":persistenceError?"Serverda saqlanmadi":workspaceSaveState==="saving"?"Serverga saqlanmoqda...":workspaceSaveState==="saved"?"Ish maydoni saqlangan":"Ish maydoni holati"}</span><Link className="pro-btn secondary" to="/billing"><FiCreditCard/> {t("nav.billing")}</Link></>}/>
    {workspaceSaveState==="conflict"?<div className="pro-alert danger" role="alert">{t("settings.conflict")}</div>:persistenceError&&<div className="pro-alert danger" role="alert">Sozlamalarni serverga saqlab bo‘lmadi: {persistenceError}. Ulanishni tekshiring. {workspaceSaveState==="failed"&&<button type="button" className="pro-btn secondary" onClick={retryWorkspaceSettings}>{t("settings.saveAgain")}</button>}</div>}
    <div className="settings-controlbar"><div className="settings-search"><FiSearch/><input ref={settingsSearchRef} aria-label={t("settings.search")} value={settingsQuery} onChange={e=>setSettingsQuery(e.target.value)} onKeyDown={searchKey} placeholder={t("settings.searchPlaceholder")}/>{settingsQuery?<button type="button" aria-label={t("common.clearSearch")} onClick={()=>{setSettingsQuery("");settingsSearchRef.current?.focus()}}>×</button>:<kbd className="settings-search-shortcut">Ctrl K</kbd>}</div>{STORE_SCOPED_TABS.has(tab)&&<div className="settings-scope"><button className={scope==="global"?"active":""} onClick={()=>setScope("global")}>{t("common.allBranches")}</button><button className={scope==="store"?"active":""} onClick={()=>setScope("store")}>{currentStore?.name||"Joriy filial"}</button>{scope==="store"&&<button className="settings-scope-reset" onClick={clearCurrentStoreOverrides}><FiRotateCcw/> {t("settings.resetGlobal")}</button>}</div>}</div>
    {settingsQuery&&<div className="settings-search-results">{filteredTabs.length?filteredTabs.map(([name,Icon])=><button key={name} onClick={()=>{selectTab(name);setSettingsQuery("")}}><Icon/><span><strong>{tabLabel(name)}</strong><small>{t("settings.openSection")}</small></span></button>):<span>{t("settings.noResult")}</span>}</div>}
    <div className={`settings-layout ${mobileSectionOpen?"mobile-section-open":""}`}><aside className="settings-nav settings-nav-premium" aria-label={t("settings.sections")}>{SETTINGS_GROUPS.map(group=>{
      const members=(settingsQuery?filteredTabs:tabs).filter(([name])=>group.tabs.includes(name)).sort((a,b)=>group.tabs.indexOf(a[0])-group.tabs.indexOf(b[0]));
      if(!members.length)return null;
      return <section key={group.id} className="settings-nav-group" aria-labelledby={'settings-group-'+group.id}><h3 id={'settings-group-'+group.id}>{groupLabel(group)}</h3>{members.map(([name,Icon])=><button type="button" key={name} aria-current={tab===name?"page":undefined} className={tab===name?"active":""} onClick={()=>chooseSearchResult(name)}><Icon aria-hidden="true"/><span>{tabLabel(name)}</span></button>)}</section>
    })}</aside>
      <section className="pro-card settings-content"><button type="button" className="settings-mobile-back" onClick={()=>setMobileSectionOpen(false)}><FiChevronLeft/><span>{t("nav.settings")}</span><strong>{tabLabel(tab)}</strong></button>
        <div className="settings-section-path"><span>{groupLabel(activeGroup)}</span><span aria-hidden="true">/</span><strong>{tab}</strong></div>
        {tab==="Telegram"&&telegramFallback.visible&&<div className="telegram-fallback"><span><strong>{t("settings.notAutoConfirmed")}</strong><small>{t("settings.telegramCommand")}</small><code>{telegramFallback.command}</code></span><button type="button" className="pro-btn secondary" onClick={copyTelegramFallback}><FiCopy/> {t("settings.copyCode")}</button></div>}
        {tab==="Tashkilot"&&<><div className="pro-card-head"><div><h2>{t("settings.organizationTitle")}</h2><p>{t("settings.organizationHint")}</p></div></div><div className="pro-form-grid"><label className="pro-field"><span>{t("register.businessName")}</span><input disabled={!canWrite} value={org.businessName} onChange={e=>updateSection("organization","businessName",e.target.value)}/></label><label className="pro-field"><span>{t("common.phone")}</span><input disabled={!canWrite} value={org.phone} onChange={e=>updateSection("organization","phone",e.target.value)}/></label><label className="pro-field full"><span>{t("settings.address")}</span><input disabled={!canWrite} value={org.address} onChange={e=>updateSection("organization","address",e.target.value)}/></label><label className="pro-field"><span>{t("settings.businessType")}</span><PremiumSelect disabled={!canWrite} value={org.businessType||"universal"} onChange={e=>applyPreset(e.target.value)}><option value="universal">{t("settings.universal")}</option><option value="grocery">{t("settings.grocery")}</option><option value="clothing">{t("settings.clothing")}</option><option value="electronics">{t("settings.electronics")}</option><option value="cosmetics">{t("settings.cosmetics")}</option></PremiumSelect></label><label className="pro-field"><span>{t("settings.currency")}</span><PremiumSelect disabled={!canWrite} value={org.currency} onChange={e=>updateSection("organization","currency",e.target.value)}><option>UZS</option><option>USD</option><option>EUR</option></PremiumSelect></label><label className="pro-field"><span>{t("settings.timezone")}</span><PremiumSelect disabled={!canWrite} value={org.timezone} onChange={e=>updateSection("organization","timezone",e.target.value)}><option>Asia/Tashkent</option><option>Asia/Almaty</option><option>Europe/Moscow</option></PremiumSelect></label><label className="pro-field"><span>{t("settings.dateFormat")}</span><PremiumSelect disabled={!canWrite} value={org.dateFormat||"DD.MM.YYYY"} onChange={e=>updateSection("organization","dateFormat",e.target.value)}><option>DD.MM.YYYY</option><option>MM/DD/YYYY</option><option>YYYY-MM-DD</option></PremiumSelect></label><label className="pro-field"><span>{t("settings.timeFormat")}</span><PremiumSelect disabled={!canWrite} value={org.timeFormat||"24"} onChange={e=>updateSection("organization","timeFormat",e.target.value)}><option value="24">{t("settings.hours24")}</option><option value="12">{t("settings.hours12")}</option></PremiumSelect></label></div></>}
        {tab==="Filiallar"&&<><div className="pro-card-head"><div><h2>{t("settings.branches")}</h2><p>Filial nomi, holati va asosiy tashkilot tuzilmasini boshqaring. Asosiy tarifga {includedStoreCount} ta filial kiradi. Joriy limit: {storeLimit} ta.</p></div>{activeStores.length<storeLimit?<button className="pro-btn primary" disabled={!canWrite} onClick={addStore}>{t("settings.addBranch")}</button>:<Link className="pro-btn primary" to="/billing">{t("settings.extraBranch")}</Link>}</div><div className="settings-list">{stores.map((s,i)=><div className="settings-store-row" key={s.id}><div className="store-index">{i+1}</div><label className="pro-field"><span>{t("settings.branchName")}</span><input disabled={!canWrite} value={s.name} onFocus={()=>storeNameBaselines.current.set(s.id,s.name)} onChange={e=>canWrite&&setStores(items=>items.map(x=>x.id===s.id?{...x,name:e.target.value}:x))} onBlur={()=>finishStoreRename(s)}/></label><StatusBadge tone={s.active!==false?"success":"neutral"}>{s.active!==false?"Faol":"Arxivda"}</StatusBadge><button className="pro-btn secondary" disabled={!canWrite||(s.active!==false&&activeStores.length<=1)||(s.active===false&&activeStores.length>=storeLimit)} onClick={()=>toggleStore(s.id)}>{s.active!==false?"Arxivlash":"Tiklash"}</button></div>)}</div></>}
        {tab==="Xodimlar"&&<>
          <div className="pro-card-head">
            <div><h2>{t("settings.staff")}</h2><p>{t("settings.staffHint")}</p></div>
            <button className="pro-btn primary" disabled={!canWrite} onClick={addEmployee}>{t("settings.addStaff")}</button>
          </div>
          <div className="pro-toolbar employee-toolbar">
            <div className="pro-search"><FiSearch/><input aria-label={t("settings.searchStaff")} value={employeeSearch} onChange={(event)=>setEmployeeSearch(event.target.value)} placeholder={t("settings.staffPlaceholder")}/></div>
            <PremiumSelect value={employeeStatus} onChange={(event)=>setEmployeeStatus(event.target.value)}><option value="all">{t("stock.allStates")}</option><option value="active">{t("common.active")}</option><option value="inactive">{t("settings.off")}</option></PremiumSelect>
            <ColumnPicker columns={employeeColumnDefs} visible={employeeColumns} onToggle={toggleEmployeeColumn}/>
            {canWrite&&selectableEmployees.length>0&&<button type="button" className="pro-btn secondary compact-action" onClick={toggleAllEmployees}>{allFilteredEmployeesSelected?"Tanlovni bekor qilish":"Ko‘rinayotganlarni tanlash"}</button>}
          </div>
          {canWrite&&selectedEmployees.length>0&&<div className="employee-bulk-bar"><span><strong>{selectedEmployees.length} ta</strong> xodim tanlandi</span><div><button type="button" className="pro-btn secondary compact-action" onClick={()=>bulkEmployeeActive(true)}>{t("settings.activate")}</button><button type="button" className="pro-btn secondary compact-action employee-bulk-danger" onClick={()=>bulkEmployeeActive(false)}>{t("common.delete")}</button><button type="button" className="pro-btn ghost compact-action" onClick={()=>setSelectedEmployeeIds([])}>{t("common.cancel")}</button></div></div>}
          <div className="pro-table-wrap mobile-card-wrap native-scroll-table settings-employees-wrap">
            <table className="pro-table mobile-card-table settings-employees-table">
              <thead><tr>{canWrite&&<th className="employee-select-column"><PremiumCheckbox checked={allFilteredEmployeesSelected} onChange={(event)=>event.target.checked!==allFilteredEmployeesSelected&&toggleAllEmployees()} aria-label={t("settings.selectStaff")}/></th>}<th>{t("stock.employee")}</th>{showEmployeeColumn("phone")&&<th>{t("common.phone")}</th>}{showEmployeeColumn("login")&&<th>{t("auth.username")}</th>}{showEmployeeColumn("role")&&<th>{t("profile.role")}</th>}{showEmployeeColumn("store")&&<th>{t("common.branch")}</th>}{showEmployeeColumn("status")&&<th>{t("stock.status")}</th>}{showEmployeeColumn("account")&&<th>{t("settings.account")}</th>}{showEmployeeColumn("permissions")&&<th>{t("settings.personalPermission")}</th>}</tr></thead>
              <tbody>{filteredEmployees.length?filteredEmployees.map(emp=>{
                const ownerRow=emp.role===ROLES.OWNER;
                const protectedRow=protectedEmployee(emp);
                const accountReadOnly=!canWrite||!canAdministerStaff(currentUser?.appRole,emp.role);
                return <tr key={emp.id}>
                  {canWrite&&<td data-label={t("ui.select")} className="employee-select-cell">{protectedRow?<StatusBadge tone="neutral">{t("settings.protected")}</StatusBadge>:<PremiumCheckbox checked={selectedEmployeeIds.includes(emp.id)} onChange={(event)=>toggleEmployeeSelection(emp.id,event.target.checked)} aria-label={`${emp.name} xodimini tanlash`}/>}</td>}
                  <td data-label={t("stock.employee")}><input className="table-inline-input" disabled={accountReadOnly} value={emp.name} onChange={e=>updateEmployeeField(emp,"name",e.target.value)}/></td>
                  {showEmployeeColumn("phone")&&<td data-label={t("common.phone")}><input className="table-inline-input phone-inline" inputMode="tel" disabled={accountReadOnly} value={emp.phone||""} onChange={e=>updateEmployeeField(emp,"phone",formatUzPhone(e.target.value))} placeholder="+998 90 123 45 67"/></td>}
                  {showEmployeeColumn("login")&&<td data-label={t("auth.enter")}><span className="employee-account-copy"><strong>{emp.login||(ownerRow?currentUser?.username:"—")}</strong><small>{emp.accountId?"Kirish faol":"Kirish hisobi yo‘q"}</small></span></td>}
                  {showEmployeeColumn("role")&&<td data-label={t("profile.role")}><PremiumSelect className="table-inline-select" disabled={accountReadOnly||ownerRow} value={emp.role} onChange={e=>updateEmployeeField(emp,"role",e.target.value)}><option value={ROLES.OWNER}>{roleLabel(ROLES.OWNER)}</option><option value={ROLES.ADMIN}>{roleLabel(ROLES.ADMIN)}</option><option value={ROLES.MANAGER}>{roleLabel(ROLES.MANAGER)}</option><option value={ROLES.CASHIER}>{roleLabel(ROLES.CASHIER)}</option><option value={ROLES.SALES}>{roleLabel(ROLES.SALES)}</option><option value={ROLES.WAREHOUSE}>{roleLabel(ROLES.WAREHOUSE)}</option></PremiumSelect></td>}
                  {showEmployeeColumn("store")&&<td data-label={t("common.branch")}><PremiumSelect className="table-inline-select" disabled={accountReadOnly} value={emp.storeId||""} onChange={e=>updateEmployeeField(emp,"storeId",e.target.value)}>{stores.map(store=><option key={store.id} value={store.id}>{store.name}</option>)}</PremiumSelect></td>}
                  {showEmployeeColumn("status")&&<td data-label={t("stock.status")}><button disabled={!canWrite||protectedRow} className={`status-toggle ${emp.active!==false?"on":""}`} onClick={()=>updateEmployeeField(emp,"active",emp.active===false)}>{emp.active!==false?"Faol":"O‘chiq"}</button></td>}
                  {showEmployeeColumn("account")&&<td data-label={t("settings.account")}>{emp.accountId?<button className="pro-btn secondary compact-action" disabled={accountReadOnly} onClick={()=>resetEmployeePassword(emp)}>Parolni yangilash</button>:<StatusBadge tone="neutral">{t("settings.noAccount")}</StatusBadge>}</td>}
                  {showEmployeeColumn("permissions")&&<td data-label={t("settings.personalPermission")}>{emp.accountId&&emp.role!==ROLES.OWNER?<button className="pro-btn secondary compact-action" disabled={!canManagePermissions} onClick={()=>setPermissionEmployee(emp)}><FiShield/> {t("settings.configure")}</button>:<span className="permission-default-label">{emp.role===ROLES.OWNER?"To‘liq":"Rol bo‘yicha"}</span>}</td>}
                </tr>
              }):<tr><td colSpan={employeeColumns.length+2}><div className="pro-empty"><FiUsers/><strong>{t("settings.noStaff")}</strong><span>{t("settings.staffFilterHint")}</span></div></td></tr>}</tbody>
            </table>
          </div>
        </>}
        {tab==="Ruxsatlar"&&<>
          <div className="pro-card-head"><div><h2>{t("settings.roles")}</h2><p>{t("settings.rolesHint")}</p></div></div>
          <div className="permission-note"><FiShield/><span><strong>{t("settings.permissionControl")}</strong><small>{t("settings.permissionHint")}</small></span></div>
          <div className="pro-table-wrap permission-desktop"><table className="pro-table permission-table"><thead><tr><th>{t("settings.permission")}</th>{permissionRoles.map(role=><th key={role}>{roleLabel(role)}</th>)}</tr></thead><tbody><tr className="permission-section-row"><td colSpan={permissionRoles.length+1}>{t("settings.modules")}</td></tr>{modulePermissionDefs.map(([id,label])=><tr key={id}><td><strong>{label}</strong><small>{t("settings.viewModule")}</small></td>{permissionRoles.map(role=><td key={role}><label className="permission-check"><input type="checkbox" aria-label={`${label}: ${roleLabel(role)}`} checked={role===ROLES.OWNER?true:rolePermissions?.[role]?.[id]===true} disabled={!canManagePermissions||role===ROLES.OWNER} onChange={()=>togglePermission(id,role)}/><span><FiCheck/></span></label></td>)}</tr>)}<tr className="permission-section-row"><td colSpan={permissionRoles.length+1}>{t("stock.actions")}</td></tr>{actionPermissionDefs.map(([id,label])=><tr key={id}><td><strong>{label}</strong><small>{t("settings.actionPermission")}</small></td>{permissionRoles.map(role=><td key={role}><label className="permission-check"><input type="checkbox" aria-label={`${label}: ${roleLabel(role)}`} checked={role===ROLES.OWNER?true:rolePermissions?.[role]?.[id]===true} disabled={!canManagePermissions||role===ROLES.OWNER} onChange={()=>togglePermission(id,role)}/><span><FiCheck/></span></label></td>)}</tr>)}</tbody></table></div>
          <div className="permission-mobile">
            <div className="permission-mobile-head"><span><strong>{t("settings.chooseRole")}</strong><small>{t("settings.mobileRoleHint")}</small></span><PremiumSelect value={mobilePermissionRole} onChange={e=>setMobilePermissionRole(e.target.value)}>{permissionRoles.map(role=><option key={role} value={role}>{roleLabel(role)}</option>)}</PremiumSelect></div>
            {mobilePermissionRole===ROLES.OWNER&&<div className="permission-owner-note"><FiShield/><span><strong>{t("role.OWNER")}</strong><small>{t("settings.ownerFull")}</small></span></div>}
            <section className="permission-mobile-group"><h3>{t("settings.modules")}</h3>{modulePermissionDefs.map(([id,label])=><SwitchRow key={id} title={label} desc={t("settings.viewModule")} checked={mobilePermissionRole===ROLES.OWNER?true:rolePermissions?.[mobilePermissionRole]?.[id]===true} disabled={!canManagePermissions||mobilePermissionRole===ROLES.OWNER} onChange={()=>togglePermission(id,mobilePermissionRole)}/>)}</section>
            <section className="permission-mobile-group"><h3>{t("stock.actions")}</h3>{actionPermissionDefs.map(([id,label])=><SwitchRow key={id} title={label} desc={t("settings.actionPermission")} checked={mobilePermissionRole===ROLES.OWNER?true:rolePermissions?.[mobilePermissionRole]?.[id]===true} disabled={!canManagePermissions||mobilePermissionRole===ROLES.OWNER} onChange={()=>togglePermission(id,mobilePermissionRole)}/>)}</section>
          </div>
        </>}
        {tab==="Chek"&&<><div className="pro-card-head"><div><h2>{t("settings.receiptTitle")}</h2><p>{t("settings.receiptHint")}</p></div><button className="pro-btn secondary" type="button" onClick={printReceiptTest}><FiPrinter/> {t("settings.testPrint")}</button></div><div className="receipt-settings-layout"><div><div className="pro-form-grid"><label className="pro-field"><span>{t("pos.receiptWidth")}</span><PremiumSelect disabled={!canWrite} value={receipt.width} onChange={e=>updateSection("receipt","width",e.target.value)}><option value="58">58 mm</option><option value="80">80 mm</option></PremiumSelect></label><label className="pro-field"><span>Chek shabloni</span><PremiumSelect disabled={!canWrite} value={receipt.template||"classic"} onChange={e=>updateSection("receipt","template",e.target.value)}><option value="classic">{t("ui.default")}</option><option value="compact">Ixcham — qog‘ozni tejash</option><option value="large">Yirik matn — o‘qish qulay</option></PremiumSelect></label><label className="pro-field"><span>Chop etish usuli</span><PremiumSelect disabled value={receipt.printMode||"browser"} onChange={()=>{}}><option value="browser">Brauzer printer oynasi</option></PremiumSelect><small>Fizik printer brauzerning chop etish oynasida tanlanadi.</small></label><label className="pro-field"><span>Nusxa soni</span><PremiumSelect disabled={!canWrite} value={String(receipt.copies||1)} onChange={e=>updateSection("receipt","copies",Math.max(1,Math.min(3,Number(e.target.value))))}><option value="1">1 nusxa</option><option value="2">2 nusxa</option><option value="3">3 nusxa</option></PremiumSelect></label><label className="pro-field full"><span>Chek osti matni</span><input disabled={!canWrite} value={receipt.footer} onChange={e=>updateSection("receipt","footer",e.target.value)}/></label></div><ReceiptLogo key={`${currentUser?.id}:${currentUser?.organizationId}:${scope}:${currentStoreId}`} value={receipt.logoData} disabled={!canWrite} onChange={value=>updateSection("receipt","logoData",value)}/><div className="settings-switch-group"><SwitchRow disabled={!canWrite} title={t("settings.receiptLogo")} desc={t("settings.logoHint")} checked={receipt.showLogo} onChange={v=>updateSection("receipt","showLogo",v)}/><SwitchRow disabled={!canWrite} title={t("settings.showPhone")} desc={org.phone||"Telefonni Tashkilot bo‘limida kiriting."} checked={receipt.showPhone===true} onChange={v=>updateSection("receipt","showPhone",v)}/><SwitchRow disabled={!canWrite} title={t("settings.showAddress")} desc={org.address||"Manzilni Tashkilot bo‘limida kiriting."} checked={receipt.showAddress===true} onChange={v=>updateSection("receipt","showAddress",v)}/><SwitchRow disabled={!canWrite} title={t("settings.showCashier")} checked={receipt.showCashier} onChange={v=>updateSection("receipt","showCashier",v)}/><SwitchRow disabled={!canWrite} title={t("settings.showPayment")} checked={receipt.showPaymentBreakdown} onChange={v=>updateSection("receipt","showPaymentBreakdown",v)}/><SwitchRow disabled={!canWrite} title={t("settings.autoPrint")} desc={t("settings.autoPrintHint")} checked={!!pos.autoPrintReceipt} onChange={v=>updateSection("pos","autoPrintReceipt",v)}/></div></div><div className="settings-receipt-preview"><span>SINOV CHEKI · {sampleReceiptOptions.width} mm</span><iframe title={t("settings.testReceipt")} sandbox="" style={{display:"block",width:"100%",height:440,border:0,background:"#fff"}} srcDoc={receiptHtml(sampleReceipt,{...sampleReceiptOptions,copies:1})}/></div></div></>}
        {tab==="POS"&&<><div className="pro-card-head"><div><h2>{t("settings.posTitle")}</h2><p>{t("settings.posHint")}</p></div></div><div className="settings-subsection"><h3>{t("settings.paymentMethods")}</h3><p>{t("settings.paymentMethodsHint")}</p><div className="settings-switch-group two-col">{Object.entries(paymentLabels).map(([key,label])=><SwitchRow key={key} disabled={!canWrite} title={label} checked={paymentMethods[key]!==false} onChange={value=>togglePaymentMethod(key,value)}/>)}</div><label className="pro-field settings-default-payment"><span>Standart to‘lov turi</span><PremiumSelect disabled={!canWrite} value={pos.defaultPayment} onChange={e=>updateSection("pos","defaultPayment",e.target.value)}>{Object.entries(paymentLabels).filter(([key])=>paymentMethods[key]!==false).map(([key,label])=><option key={key} value={key}>{label}</option>)}</PremiumSelect></label></div><div className="settings-subsection"><h3>Savdo qoidalari</h3><div className="pro-form-grid"><label className="pro-field"><span>Chegirma limiti (%)</span><input disabled={!canWrite} type="number" min="0" max="100" value={pos.discountLimit} onChange={e=>updateSection("pos","discountLimit",Math.max(0,Math.min(100,Number(e.target.value))))}/></label></div><div className="settings-switch-group"><SwitchRow disabled={!canWrite} title={t("settings.scanAdd")} checked={pos.barcodeAutoAdd} onChange={v=>updateSection("pos","barcodeAutoAdd",v)}/><SwitchRow disabled={!canWrite} title={t("settings.enterAdd")} checked={pos.enterAddsProduct} onChange={v=>updateSection("pos","enterAddsProduct",v)}/><SwitchRow disabled={!canWrite} title={t("settings.blockZero")} checked={pos.blockNegativeStock} onChange={v=>updateSection("pos","blockNegativeStock",v)}/><SwitchRow disabled={!canWrite} title={t("settings.confirmSale")} desc={t("settings.confirmSaleHint")} checked={!!pos.saleConfirmation} onChange={v=>updateSection("pos","saleConfirmation",v)}/><SwitchRow disabled={!canWrite} title={t("settings.cashierDiscount")} checked={!!pos.cashierDiscountAllowed} onChange={v=>updateSection("pos","cashierDiscountAllowed",v)}/><SwitchRow disabled={!canWrite} title={t("pos.hold")} checked={pos.holdCartEnabled} onChange={v=>updateSection("pos","holdCartEnabled",v)}/></div></div></>}
        {tab==="Ombor"&&<><div className="pro-card-head"><div><h2>{t("settings.inventoryTitle")}</h2><p>{t("settings.inventoryHint")}</p></div></div><div className="pro-form-grid"><label className="pro-field"><span>Standart kam qoldiq chegarasi</span><input disabled={!canWrite} type="number" min="0" value={inv.defaultLowStock} onChange={e=>updateSection("inventory","defaultLowStock",Math.max(0,Number(e.target.value)))}/></label><label className="pro-field"><span>Tannarx usuli</span><input readOnly value="O‘rtacha tannarx"/><small>Har yangi kirimda mavjud va yangi qoldiq qiymati asosida avtomatik hisoblanadi.</small></label></div><div className="settings-switch-group"><SwitchRow disabled={!canWrite} title={t("settings.blockNegative")} checked={inv.blockNegativeStock} onChange={v=>updateSection("inventory","blockNegativeStock",v)}/><SwitchRow disabled={!canWrite} title={t("settings.confirmTransfer")} desc={t("settings.transferHint")} checked={inv.transferApproval} onChange={v=>updateSection("inventory","transferApproval",v)}/><SwitchRow disabled={!canWrite} title={t("settings.confirmCount")} desc={t("settings.countHint")} checked={inv.countApproval!==false} onChange={v=>updateSection("inventory","countApproval",v)}/></div><div className="settings-info-row"><FiLayers/><span><strong>Partiya, yaroqlilik muddati va IMEI</strong><small>Bu imkoniyatlar “Funksiyalar” bo‘limida biznes turiga qarab yoqiladi.</small></span></div></>}
        {tab==="Ish kuni"&&<><div className="pro-card-head"><div><h2>{t("settings.workdayTitle")}</h2><p>{t("settings.workdayHint")}</p></div></div><div className="pro-form-grid"><label className="pro-field"><span>{t("settings.dayStart")}</span><PremiumTimeInput disabled={!canWrite} value={businessDay.startTime||"00:00"} onChange={e=>updateSection("businessDay","startTime",e.target.value)}/></label><label className="pro-field"><span>Ish kuni yopilishi</span><PremiumTimeInput disabled={!canWrite} value={businessDay.closeTime||"23:59"} onChange={e=>updateSection("businessDay","closeTime",e.target.value)}/></label><label className="pro-field"><span>Maksimal smena davomiyligi</span><input disabled={!canWrite} type="number" min="1" max="48" value={businessDay.maxShiftHours||12} onChange={e=>updateSection("businessDay","maxShiftHours",Math.min(48,Math.max(1,Number(e.target.value))))}/><small>{t("ui.hour")}</small></label><label className="pro-field"><span>Yopilishdan oldin ogohlantirish</span><input disabled={!canWrite} type="number" min="0" max="240" value={businessDay.warnBeforeCloseMinutes??30} onChange={e=>updateSection("businessDay","warnBeforeCloseMinutes",Math.min(240,Math.max(0,Number(e.target.value))))}/><small>{t("ui.minute")}</small></label></div><div className="settings-info-row"><FiClock/><span><strong>Smena nazorati</strong><small>Smena maksimal vaqtdan oshsa yoki ish kuni yopilishiga yaqinlashsa kassada ogohlantirish ko‘rinadi.</small></span></div></>}
        {tab==="Bildirishnomalar"&&<><div className="pro-card-head"><div><h2>{t("settings.notificationTitle")}</h2><p>Topbar bildirishnoma markazida qaysi signallar ko‘rinishini tanlang.</p></div></div><div className="settings-switch-group"><SwitchRow disabled={!canWrite} title={t("settings.lowStock")} desc={t("settings.lowStockHint")} checked={notificationSettings.lowStock!==false} onChange={v=>updateSection("notifications","lowStock",v)}/><SwitchRow disabled={!canWrite} title={t("settings.outOfStock")} checked={notificationSettings.outOfStock!==false} onChange={v=>updateSection("notifications","outOfStock",v)}/><SwitchRow disabled={!canWrite} title={t("settings.shiftAlerts")} desc={t("settings.shiftAlertsHint")} checked={notificationSettings.shift!==false} onChange={v=>updateSection("notifications","shift",v)}/><SwitchRow disabled={!canWrite} title={t("settings.approvals")} desc={t("settings.approvalsHint")} checked={notificationSettings.approvals!==false} onChange={v=>updateSection("notifications","approvals",v)}/><SwitchRow disabled={!canWrite} title={t("nav.billing")} desc="Tarif muddati va to‘lov tekshiruvi haqida." checked={notificationSettings.billing!==false} onChange={v=>updateSection("notifications","billing",v)}/><SwitchRow disabled={!canWrite} title="Ta’minotchi qarzi" desc="Qarz muddati yaqinlashganda yoki o‘tganda." checked={notificationSettings.supplierDebt!==false} onChange={v=>updateSection("notifications","supplierDebt",v)}/></div></>}
        {tab==="Telegram"&&<><div className="pro-card-head"><div><h2>{t("settings.telegramTitle")}</h2><p>@zenixposbot ni ishchi guruhingizga ulang. Guruh tanlash Telegram ichida ochiladi va ulanish avtomatik tasdiqlanadi.</p><small className="settings-context-note">Joriy filial: {currentStore?.name||"Filial"}</small></div><StatusBadge tone={currentTelegram.connected?"success":currentTelegram.connecting?"warning":"neutral"}>{currentTelegram.connected?"Ulangan":currentTelegram.connecting?"Ulanish kutilmoqda":"Ulanmagan"}</StatusBadge></div>{currentTelegram.connected?<div className="telegram-connected-card"><div className="telegram-connected-icon"><FiCheck/></div><div><small>Ulangan guruh</small><strong>{currentTelegram.groupName||"Telegram guruhi"}</strong><span>{currentTelegram.connectedAt?`Ulangan: ${new Date(currentTelegram.connectedAt).toLocaleString("uz-UZ")}`:"Bildirishnomalar faol"}</span></div><button className="pro-btn secondary" disabled={!canWrite||telegramBusy} onClick={disconnectTelegram}>Uzish</button></div>:<div className="telegram-onboarding"><div className="telegram-steps"><div><b>1</b><span><strong>Guruhni ulashni bosing</strong><small>Zenix POS xavfsiz bir martalik ulash havolasini yaratadi.</small></span></div><div><b>2</b><span><strong>Telegramda guruhni tanlang</strong><small>@zenixposbot guruhga avtomatik qo‘shiladi.</small></span></div><div><b>3</b><span><strong>Tayyor</strong><small>Guruh Zenix POS akkauntingiz va joriy filial bilan avtomatik bog‘lanadi.</small></span></div></div><button className="pro-btn primary telegram-start" disabled={telegramConnectAction.disabled} onClick={startTelegramConnect}><FiSmartphone/> {telegramConnectAction.label}</button></div>}<div className="settings-switch-group two-col">{Object.entries(settingLabels).map(([key,label])=><SwitchRow disabled={!canWrite||!currentTelegram.connected||telegramBusy} key={key} title={label} checked={currentTelegram.settings?.[key]!==false} onChange={v=>changeTelegramSetting(key,v)}/>)}</div>{currentTelegram.connected&&<div className="telegram-report-settings"><label className="pro-field"><span>Kunlik hisobot vaqti</span><input type="time" disabled={!canWrite||telegramBusy||currentTelegram.settings?.dailyReport===false} value={currentTelegram.settings?.dailyReportTime||"21:00"} onChange={event=>changeTelegramSetting("dailyReportTime",event.target.value)}/><small>Oraliq hisobot tashkilot vaqt mintaqasi bo‘yicha bir marta yuboriladi. Kun yopilganda yakuniy hisobot keladi.</small></label></div>}<button className="pro-btn secondary" disabled={!canWrite||!currentTelegram.connected||telegramBusy} onClick={testTelegram}><FiBell/> {testSent?"Test xabar yuborildi":telegramBusy?"Yuborilmoqda...":"Test xabar yuborish"}</button></>}
        {tab==="Interfeys"&&<><div className="pro-card-head"><div><h2>{t("settings.interfaceTitle")}</h2><p>Kundalik ko‘rinish sozlamalari sodda qoldirilgan. Texnik parametrlar “Kengaytirilgan” ichida.</p></div><button className="pro-btn secondary" onClick={resetUiPreferences}><FiRotateCcw/> {t("settings.restoreDefaults")}</button></div><p role="status" className="settings-context-note">Bu faqat sizning akkauntingiz ko‘rinishi. {uiPreferenceStatus?.state==="saving"?"Serverga saqlanmoqda...":uiPreferenceStatus?.state==="saved"?"Serverda saqlangan.":uiPreferenceStatus?.state==="failed"?"Serverda saqlanmadi.":""}</p>{uiPreferenceStatus?.state==="failed"&&<div role="alert" className="pro-alert warning">{uiPreferenceStatus.error} <button type="button" className="pro-btn secondary" onClick={retryUiPreferences}>{t("settings.saveAgain")}</button></div>}<div className="appearance-grid"><label className="pro-field"><span>Mavzu</span><PremiumSelect value={uiPreferences.theme} onChange={e=>changeUi({theme:e.target.value})}><option value="light">Yorug‘</option><option value="dark">Qorong‘i</option><option value="system">Tizim bo‘yicha</option></PremiumSelect></label><label className="pro-field"><span>Asosiy rang</span><div className="color-field"><input type="color" value={uiPreferences.accent} onChange={e=>changeUi({accent:e.target.value})}/><input value={uiPreferences.accent} onChange={e=>changeUi({accent:e.target.value})}/></div></label><label className="pro-field"><span>Elementlar zichligi</span><PremiumSelect value={uiPreferences.density} onChange={e=>changeUi({density:e.target.value})}><option value="compact">Ixcham</option><option value="comfortable">Qulay</option></PremiumSelect></label><label className="pro-field"><span>Matn o‘lchami</span><PremiumSelect value={uiPreferences.fontScale} onChange={e=>changeUi({fontScale:e.target.value})}><option value="small">Kichik</option><option value="default">{t("ui.default")}</option><option value="large">Katta</option></PremiumSelect></label></div><button type="button" className="pro-btn secondary interface-advanced-toggle" onClick={()=>setAdvancedUi(v=>!v)}><FiSliders/> {advancedUi?"Kengaytirilgan sozlamalarni yopish":"Kengaytirilgan sozlamalar"}</button>{advancedUi&&<div className="interface-advanced-panel"><div className="appearance-grid"><label className="pro-field"><span>Karta yumaloqligi</span><PremiumSelect value={uiPreferences.radius} onChange={e=>changeUi({radius:e.target.value})}><option value="small">Kichik</option><option value="medium">{t("ui.default")}</option><option value="large">Katta</option></PremiumSelect></label><label className="pro-field"><span>Yon menyu kengligi</span><input type="range" min="220" max="290" value={uiPreferences.sidebarWidth} onChange={e=>changeUi({sidebarWidth:Number(e.target.value)})}/><small>{uiPreferences.sidebarWidth}px</small></label><label className="pro-field"><span>Mahsulot ko‘rinishi</span><PremiumSelect value={uiPreferences.productView} onChange={e=>changeUi({productView:e.target.value})}><option value="grid">{t("common.cards")}</option><option value="list">Ro‘yxat</option></PremiumSelect></label><label className="pro-field"><span>Ombor ustunlari</span><PremiumSelect value={uiPreferences.inventoryColumns} onChange={e=>changeUi({inventoryColumns:Number(e.target.value)})}><option value="2">2 ustun</option><option value="3">3 ustun</option><option value="4">4 ustun</option></PremiumSelect></label><label className="pro-field"><span>Jadval zichligi</span><PremiumSelect value={uiPreferences.tableDensity} onChange={e=>changeUi({tableDensity:e.target.value})}><option value="compact">Ixcham</option><option value="comfortable">Qulay</option></PremiumSelect></label><label className="pro-field"><span>Yon menyu rejimi</span><PremiumSelect value={uiPreferences.sidebarMode} onChange={e=>changeUi({sidebarMode:e.target.value})}><option value="compact">Ixcham</option><option value="comfortable">Qulay</option></PremiumSelect></label></div><div className="settings-switch-group"><SwitchRow title={t("settings.cardShadow")} checked={uiPreferences.cardShadow} onChange={v=>changeUi({cardShadow:v})}/><SwitchRow title={t("settings.compactTopbar")} checked={uiPreferences.navbarCompact} onChange={v=>changeUi({navbarCompact:v})}/><SwitchRow title={t("settings.reduceMotion")} checked={uiPreferences.reducedMotion} onChange={v=>changeUi({reducedMotion:v})}/></div></div>}<div className="interface-preview"><FiMonitor/><div><strong>Jonli ko‘rinish faol</strong><small>O‘zgartirishlar shu zahoti ko‘rinadi.</small></div></div></>}
        {tab==="Funksiyalar"&&<><div className="pro-card-head"><div><h2>{t("settings.featuresTitle")}</h2><p>Biznes turini tanlang yoki kerakli imkoniyatlarni o‘zingiz yoqing.</p></div></div><div className="feature-presets"><button className={(org.businessType||"universal")==="clothing"?"active":""} disabled={!canWrite} onClick={()=>applyPreset("clothing")}>{t("settings.clothing")}</button><button className={org.businessType==="grocery"?"active":""} disabled={!canWrite} onClick={()=>applyPreset("grocery")}>{t("settings.grocery")}</button><button className={org.businessType==="electronics"?"active":""} disabled={!canWrite} onClick={()=>applyPreset("electronics")}>{t("settings.electronics")}</button><button className={org.businessType==="cosmetics"?"active":""} disabled={!canWrite} onClick={()=>applyPreset("cosmetics")}>{t("settings.cosmetics")}</button><button className={(org.businessType||"universal")==="universal"?"active":""} disabled={!canWrite} onClick={()=>applyPreset("universal")}>Universal</button></div><div className="settings-switch-group two-col"><SwitchRow disabled={!canWrite} title={t("settings.variants")} desc={t("settings.variantsHint")} checked={businessFeatures.variants} onChange={v=>changeFeatures(s=>({...s,variants:v}))}/><SwitchRow disabled={!canWrite} title={t("settings.sizeColor")} desc="Kiyim va variantli mahsulotlar" checked={businessFeatures.sizeColor} onChange={v=>changeFeatures(s=>({...s,sizeColor:v}))}/><SwitchRow disabled={!canWrite} title={t("settings.weightVolume")} checked={businessFeatures.weightVolume} onChange={v=>changeFeatures(s=>({...s,weightVolume:v}))}/><SwitchRow disabled={!canWrite} title={t("settings.batchExpiry")} checked={businessFeatures.batchExpiry} onChange={v=>changeFeatures(s=>({...s,batchExpiry:v}))}/><SwitchRow disabled={!canWrite} title="Serial / IMEI" checked={businessFeatures.serialImei} onChange={v=>changeFeatures(s=>({...s,serialImei:v}))}/><SwitchRow disabled={!canWrite} title={t("settings.warranty")} checked={businessFeatures.warranty} onChange={v=>changeFeatures(s=>({...s,warranty:v}))}/><SwitchRow disabled={!canWrite} title={t("settings.trackSupplier")} checked={businessFeatures.supplierTracking} onChange={v=>changeFeatures(s=>({...s,supplierTracking:v}))}/><SwitchRow disabled={!canWrite} title="Filiallararo transfer" checked={businessFeatures.stockTransfers} onChange={v=>changeFeatures(s=>({...s,stockTransfers:v}))}/></div><div className="pro-card-head"><div><h2>Mijoz sodiqligi</h2><p>Barcha filiallar uchun avtomatik bonus ballari.</p></div></div><div className="settings-switch-group"><SwitchRow disabled={!canWrite} title="Bonus ballarini avtomatik hisoblash" desc="Mijoz tanlangan va to‘liq to‘langan yangi savdolarga ball beriladi." checked={workspaceSettings.loyalty?.enabled===true} onChange={v=>updateSection("loyalty","enabled",v)}/></div><div className="pro-form-grid"><label className="pro-field"><span>1 ball uchun xarid summasi</span><PremiumSelect disabled={!canWrite||!workspaceSettings.loyalty?.enabled} value={String(workspaceSettings.loyalty?.spendPerPoint||10000)} onChange={e=>updateSection("loyalty","spendPerPoint",Number(e.target.value))}>{[...new Set([1000,5000,10000,25000,50000,100000,1000000,workspaceSettings.loyalty?.spendPerPoint||10000])].sort((a,b)=>a-b).map(v=><option key={v} value={String(v)}>{v.toLocaleString("uz-UZ")} · 1 ball</option>)}</PremiumSelect><small>Masalan, 35 000 / 10 000 = 3 ball. Qaytarishda ball mutanosib kamayadi.</small></label></div><p className="pro-alert warning">Ballar pul yoki chegirma emas. Nasiya va eski savdolar uchun ball berilmaydi. Bonus to‘lovi sinov bosqichida; cashback mavjud emas.</p><div className="pro-card-head"><div><h2>Bonus sarflash</h2><p>Qiymat va limitni sozlang. {!COMMERCE_RELEASE&&'Faollashtirish hozircha yopiq.'}</p></div></div><div className="pro-form-grid">{[["valuePerPoint","1 ball qiymati (so‘m)",[100,500,1000,5000,10000]],["maxShareBps","Maksimal to‘lov ulushi (%)",[1000,2500,5000,7500,10000]]].map(([key,label,values])=>{const policy=workspaceSettings.loyalty?.redemption||{enabled:false,valuePerPoint:100,maxShareBps:5000};return <label className="pro-field" key={key}><span>{label}</span><PremiumSelect disabled={!canWrite||!canManagePermissions||org.currency!=="UZS"} value={String(policy[key])} onChange={e=>updateSection("loyalty","redemption",{...policy,[key]:Number(e.target.value)})}>{[...new Set([...values,policy[key]])].sort((a,b)=>a-b).map(v=><option value={String(v)} key={v}>{key==="maxShareBps"?v/100:v}</option>)}</PremiumSelect></label>})}</div><SwitchRow title="Bonus sarflash" checked={workspaceSettings.loyalty?.redemption?.enabled===true} disabled={!canWrite||!canManagePermissions||(!workspaceSettings.loyalty?.redemption?.enabled&&(!COMMERCE_RELEASE||org.currency!=="UZS"||!workspaceSettings.loyalty?.redemption))} onChange={enabled=>updateSection("loyalty","redemption",{...workspaceSettings.loyalty.redemption,enabled})}/><PromotionSettings canActivate={COMMERCE_RELEASE} policy={workspaceSettings.promotions} products={inventoryState} stores={stores} canEdit={canWrite&&canManagePermissions} ensureCatalog={ensureCatalog} catalogComplete={catalogComplete} onChange={policy=>setWorkspaceSettings(prev=>({...prev,promotions:policy}))}/></>}
        {tab==="Eksport"&&<ExportCenter/>}
        {tab==="Xavfsizlik"&&<><div className="pro-card-head"><div><h2>{t("auth.security")}</h2><p>{t("settings.securityHint")}</p></div></div><div className="settings-list"><div className="pro-card"><strong>{t("settings.sessionPassword")}</strong><p>Server tasdiqlagan faol qurilmalar ro‘yxati, boshqa sessiyalarni yopish va parolni yangilash shaxsiy profil markazida mavjud.</p><Link className="pro-btn secondary" to="/profile"><FiShield/> Xavfsizlik profilini ochish</Link></div><div className="pro-card"><strong>{t("settings.roles")}</strong><p>Biznes ma’lumotlariga kirishni mavjud ruxsatlar bo‘limida boshqaring.</p><button type="button" className="pro-btn secondary" onClick={()=>selectTab("Ruxsatlar")}><FiUsers/> Ruxsatlarni ochish</button></div><div className="pro-alert warning">Ikki bosqichli tasdiqlash (2FA) hozircha mavjud emas. Faol sessiyalar himoyasi parol va server sessiyasiga asoslanadi.</div></div></>}
        {tab==="Diagnostika"&&<SystemDiagnostics/>}
        {tab==="Tarix"&&<SettingsHistory key={currentUser?.organizationId||"org"} allowed={hasPermission("moduleActivityLog",currentUser?.appRole)} organization={org}/>}
      </section>
    </div>
    <Modal open={!!passwordEmployee} onClose={()=>!passwordBusy&&setPasswordEmployee(null)} title="Vaqtinchalik parolni yangilash" subtitle={`${passwordEmployee?.name||"Xodim"} keyingi kirishda yangi parolni o‘zgartiradi.`} size="sm" footer={<><button className="pro-btn secondary" disabled={passwordBusy} onClick={()=>setPasswordEmployee(null)}>{t("common.cancel")}</button><button className="pro-btn primary" disabled={passwordBusy||passwordValue.length<8} onClick={saveEmployeePassword}>{passwordBusy?"Saqlanmoqda...":"Parolni yangilash"}</button></>}>
      {passwordError&&<div className="pro-alert danger">{passwordError}</div>}
      <label className="pro-field"><span>Yangi vaqtinchalik parol</span><input autoFocus type="password" value={passwordValue} onChange={e=>setPasswordValue(e.target.value)} placeholder={t("register.minEight")} autoComplete="new-password"/><small>Xodim bu parol bilan kirgach, uni shaxsiy paroliga almashtirishga majbur bo‘ladi.</small></label>
    </Modal>
    <Modal open={!!permissionEmployee} onClose={()=>!permissionSaveBusy&&setPermissionEmployee(null)} title={`${permissionEmployee?.name||"Xodim"} — individual ruxsatlar`} subtitle="Rol sozlamalaridan faqat kerakli amallarni alohida o‘zgartiring." size="lg" footer={<><button className="pro-btn secondary" disabled={permissionSaveBusy} onClick={()=>permissionEmployee&&resetEmployeePermissions(employees.find(item=>item.id===permissionEmployee.id)||permissionEmployee)}>Rol sozlamalariga qaytarish</button><button className="pro-btn primary" disabled={permissionSaveBusy} onClick={()=>setPermissionEmployee(null)}>Tayyor</button></>}>
      {permissionEmployee&&(()=>{const emp=employees.find(item=>item.id===permissionEmployee.id)||permissionEmployee;const overrides=emp.permissionOverrides||{};const overrideCount=Object.keys(overrides).length;return <div className="employee-permission-editor"><div className="employee-permission-summary"><FiShield/><span><strong>{roleLabel(emp.role)} roli asosida</strong><small>{overrideCount?`${overrideCount} ta individual o‘zgarish bor`:"Hozir barcha ruxsatlar rol sozlamalaridan olinadi"}</small></span></div><div className="employee-permission-groups"><section><h3>{t("settings.modules")}</h3>{modulePermissionDefs.map(([key,label])=><SwitchRow key={key} title={label} desc={Object.prototype.hasOwnProperty.call(overrides,key)?"Alohida sozlangan":"Rol bo‘yicha"} checked={employeePermissionValue(emp,key)} onChange={value=>setEmployeePermission(emp,key,value)} disabled={!canManagePermissions||permissionSaveBusy}/>)}</section><section><h3>{t("stock.actions")}</h3>{actionPermissionDefs.map(([key,label])=><SwitchRow key={key} title={label} desc={Object.prototype.hasOwnProperty.call(overrides,key)?"Alohida sozlangan":"Rol bo‘yicha"} checked={employeePermissionValue(emp,key)} onChange={value=>setEmployeePermission(emp,key,value)} disabled={!canManagePermissions||permissionSaveBusy}/>)}</section></div></div>})()}
    </Modal>
    <Modal open={employeeModal} onClose={closeEmployeeModal} title="Yangi xodim" subtitle="Xodim uchun filial, rol va alohida login yarating." size="sm" footer={<><button className="pro-btn secondary" disabled={employeeBusy} onClick={closeEmployeeModal}>{t("common.cancel")}</button><button className="pro-btn primary" disabled={employeeBusy} onClick={createEmployee}>{employeeBusy?"Yaratilmoqda...":"Xodimni yaratish"}</button></>}>
      {employeeError&&<div className="pro-alert danger">{employeeError}</div>}
      <div className="pro-form-grid employee-create-form"><label className="pro-field full"><span>{t("profile.fullName")}</span><input autoFocus value={employeeForm.name} onChange={e=>setEmployeeForm({...employeeForm,name:e.target.value})} placeholder="Masalan, Sardor Tursunov"/></label><label className="pro-field full"><span>Telefon raqami *</span><input inputMode="tel" value={employeeForm.phone} onChange={e=>setEmployeeForm({...employeeForm,phone:formatUzPhone(e.target.value)})} placeholder="+998 90 123 45 67"/><small>Majburiy. Bir xil raqam ikki faol xodimda ishlatilmaydi.</small></label><label className="pro-field full"><span>{t("auth.username")}</span><input autoCapitalize="none" value={employeeForm.login} onChange={e=>setEmployeeForm({...employeeForm,login:e.target.value})} placeholder="sardor"/></label><label className="pro-field full"><span>{t("auth.temporaryPassword")}</span><input type="password" value={employeeForm.password} onChange={e=>setEmployeeForm({...employeeForm,password:e.target.value})} placeholder="Kamida 8 belgi"/></label><label className="pro-field"><span>{t("profile.role")}</span><PremiumSelect value={employeeForm.role} onChange={e=>setEmployeeForm({...employeeForm,role:e.target.value})}>{currentUser?.appRole===ROLES.OWNER&&<option value={ROLES.OWNER}>{roleLabel(ROLES.OWNER)}</option>}<option value={ROLES.ADMIN}>{roleLabel(ROLES.ADMIN)}</option><option value={ROLES.MANAGER}>{roleLabel(ROLES.MANAGER)}</option><option value={ROLES.CASHIER}>{roleLabel(ROLES.CASHIER)}</option><option value={ROLES.SALES}>{roleLabel(ROLES.SALES)}</option><option value={ROLES.WAREHOUSE}>{roleLabel(ROLES.WAREHOUSE)}</option></PremiumSelect></label><label className="pro-field"><span>{t("common.branch")}</span><PremiumSelect value={employeeForm.storeId} onChange={e=>setEmployeeForm({...employeeForm,storeId:e.target.value})}>{activeStores.map(store=><option key={store.id} value={store.id}>{store.name}</option>)}</PremiumSelect></label></div>
      <div className="employee-security-note"><FiShield/><span><strong>{t("auth.security")}</strong><small>Parollar serverda kuchli xesh ko‘rinishida saqlanadi. Sessiyalar HttpOnly cookie orqali boshqariladi va faol qurilmalarni profilingizdan yopishingiz mumkin.</small></span></div>
    </Modal>
  </div>;
}
export default Settings;
