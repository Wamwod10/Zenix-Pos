import {formatPrice} from "../utils/formatPrice";
import {useLocale} from "../i18n/LocaleContext";
import useWorkspaceAppearance from '../utils/useWorkspaceAppearance';
import {launchPosPro} from '../utils/launchPosPro';
import {FiLock} from 'react-icons/fi';
import { useEffect, useMemo, useRef, useState } from "react";
import { NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";
import {workspaceAccessState} from '../utils/license';
import {trialOverview} from '../pages/dashboard/posGettingStarted';
import { useAuth } from "../context/AuthContext";
import { useStore } from "../context/StoreContext";
import { ROLE_LABELS, ROLES } from "../config/roles";
import { BILLING_CONFIG } from "../config/billing";
import {
  FiActivity, FiArchive, FiBarChart2, FiBell, FiBriefcase, FiCheck, FiChevronDown, FiCommand,
  FiCreditCard, FiGrid, FiHelpCircle, FiLogOut, FiMapPin, FiMenu, FiMoon, FiPackage, FiPlus, FiRefreshCw,
  FiSearch, FiSettings, FiShield, FiShoppingCart, FiSun, FiTruck, FiUserCheck, FiX, FiClock,
  FiCalendar, FiTrendingUp, FiWifiOff, FiMaximize2, FiMinimize2, FiUser,
} from "react-icons/fi";
import { formatWorkspaceDate, workspaceTime } from "../utils/workspaceDate";
import Modal from "../components/Modal";
import AppErrorBoundary from "../components/AppErrorBoundary";
import ZenixAI from '../pages/ai/ZenixAI';
import ZenixAILauncher from '../components/ZenixAILauncher';
import ZenixAIIcon from '../components/ZenixAIIcon';
import { useFeedback } from "../context/FeedbackContext";
import { api } from "../services/apiClient";
import "./mainlayout.scss";

const routeIndex = [
  ["Boshqaruv paneli","Boshqaruv, bosh sahifa","/"],["Kassa / Smena","Smena ochish, kassa","/shifts"],["Savdo","POS, kassa, sotuv","/sales"],["⚡ POS Pro","Supermarket kassasi, barcode","/pos-pro"],["Mijozlar","Mijoz, nasiya va to‘lovlar","/customers"],
  ["Savdo tarixi","Cheklar, qaytarish va savdo tarixi","/history"],["Mahsulotlar","Katalog, shtrix-kod va SKU","/products"],["Ombor","Qoldiq, inventarizatsiya va transfer","/inventory"],
  ["Ta’minotchilar","Ta’minotchi, qarz va xarid","/suppliers"],["Xarajatlar","Xarajat va kategoriyalar","/expenses"],["Analitika","Hisobot, foyda, trend","/analytics"],
  ["Sotuvchi tahlili","Sotuvchi va kassir natijalari","/seller-analytics"],["Amallar tarixi","Audit va amallar tarixi","/activity-log"],["Sozlamalar","Interfeys, tashkilot, POS","/settings"],["Tarif va to‘lovlar","Tarif, muddat va to‘lov","/billing"],["Yordam Markazi","Qo‘llanma, ishni boshlash va platformadan foydalanish","/help"],
];

const GUIDE_COACH = {
  start:["Tashkilot va filial ma’lumotlarini tekshiring.","Xodim va ruxsatlarni tayyorlang.","Omborda birinchi kirimni qiling.","Smenani ochib test savdosini bajaring."],
  sale:["Smena ochiq ekanini tekshiring.","Mahsulotni qidiring yoki shtrix-kodni skaner qiling.","Miqdor va kerak bo‘lsa chegirmani belgilang.","To‘lov usulini tanlab savdoni yakunlang."],
  receive:["Kirim oynasini oching.","Mavjud mahsulotni toping yoki yangi mahsulot yarating.","Miqdor, tannarx, sotuv narxi va ta’minotchini tekshiring.","To‘langan summa va qarzni tekshirib kirimni tasdiqlang."],
  "quick-receive":["Tezkor kirimni oching.","Bir nechta mahsulot qatorini tayyorlang.","Miqdor va narxlarni tekshiring.","Barchasini bir kirimda tasdiqlang."],
  "document-import":["Hujjatdan importni oching.","PDF, jadval yoki matnli hujjatni yuklang.","Zenix POS topgan qatorlarni ko‘rib chiqing.","Noaniq joylarni tuzatib, keyin kirimni tasdiqlang."],
  products:["Kerakli mahsulotni qidiring.","Katalog ma’lumotini ko‘ring yoki tahrirlang.","Qoldiqni o‘zgartirish uchun Omborga kirimdan foydalaning."],
  return:["Qaytariladigan savdoni oching.","Mahsulot va miqdorni belgilang.","Sabab va pul qaytarish usulini tekshiring.","Tasdiqlang — qoldiq va kassa hisobi yangilanadi."],
  transfer:["Qabul qiluvchi filialni tanlang.","Mahsulot va miqdorlarni qo‘shing.","Kerak bo‘lsa tasdiqlashdan o‘tkazing.","Qabul qiluvchi filial real kelgan miqdorni qabul qiladi."],
  count:["Real qoldiqni sanang.","Tizim qoldig‘i bilan farqni tekshiring.","Tasdiqlash talab qilinsa yuboring.","Qoldiq o‘zgargan bo‘lsa Zenix POS ziddiyatni ko‘rsatadi."],
  supplier:["Ta’minotchini tanlang.","Nakladnoy va ochiq qarzlarni ko‘ring.","Qisman yoki to‘liq to‘lovni kiriting.","Naqd to‘lovni xohlasangiz joriy kassaga bog‘lang."],
  shift:["Boshlang‘ich naqd bilan smenani oching.","Kassa kirim-chiqimlarini sabab bilan yozing.","Yopishda haqiqiy naqdni sanang.","Farq bo‘lsa sababini tekshirib smenani yoping."],
  employees:["Xodimlar bo‘limini oching.","Ism, telefon, login, rol va filialni kiriting.","Kerak bo‘lsa shaxsiy ruxsatlarni sozlang.","Xodim accounti va holatini tekshiring."],
  billing:["Joriy tugash sanasini tekshiring.","Qaysi sanagacha uzaytirishni tanlang.","Filial limiti va hisoblangan summani tekshiring.","To‘lov chekini yuboring va tasdiqlanishini kuting."],
  expenses:["Xarajat qo‘shishni oching.","Kategoriya, summa va to‘lov turini kiriting.","Kerak bo‘lsa chekni biriktiring.","Naqd xarajat smenadagi kassa chiqimiga tushishini tekshiring."],
  analytics:["Davr va filialni tanlang.","Sof savdo va foyda KPI’larini ko‘ring.","Kesimlar va dinamikani tahlil qiling.","Kerak bo‘lsa eksport qiling."],
  telegram:["Joriy filial uchun “Telegram guruhini ulash”ni bosing.","Telegram ochilganda kerakli ishchi guruhni tanlang.","@zenixposbot guruhga qo‘shilgach Zenix POS ulanishni avtomatik tasdiqlaydi.","Ulangan guruh nomini tekshirib, bildirishnomalarni yoqing."],
  settings:["Kerakli sozlama bo‘limini tanlang.","Sozlama barcha filialgami yoki joriy filialgami qo‘llanishini tekshiring.","O‘zgarishni kiriting — avtomatik saqlanish holatini kuzating.","Texnik sozlamalar Kengaytirilgan bo‘limida."],
};

const formatRate=(value)=>new Intl.NumberFormat("uz-UZ",{maximumFractionDigits:2}).format(Number(value||0));


function MainLayout(){
  const { currentUser, logout, getActiveSessions } = useAuth();
  const {
    inventory, suppliers, stores, currentStore, currentStoreId, setSelectedStoreId, addStore,
    dailySales, salesHistory, employees, activeShift, payments, organizations, platformOverview, uiPreferences, setUiPreferences, effectiveWorkspaceSettings:workspaceSettings, hasPermission,
    inventoryTransfers, inventoryCounts, businessFeatures, persistenceError, rolePermissions,catalogComplete,ensureCatalog,
  } = useStore();
  const navigate = useNavigate();
  const location=useLocation();
  const [sidebarOpen,setSidebarOpen]=useState(false);
  const [aiOpen,setAiOpen]=useState(false);
  const [aiMode,setAiMode]=useState('expanded');
  const aiPage=useRef(location.pathname);
  useEffect(()=>{if(aiPage.current!==location.pathname){aiPage.current=location.pathname;setAiOpen(false)}},[location.pathname]);
  const openAi=(mode='expanded')=>{setAiMode(mode);setAiOpen(true);setSidebarOpen(false)};
  const [search,setSearch]=useState("");
  const [searchOpen,setSearchOpen]=useState(false);
  const [notificationsOpen,setNotificationsOpen]=useState(false);
  const [notificationView,setNotificationView]=useState("all");
  const [storeOpen,setStoreOpen]=useState(false);
  const [mobileStoreOpen,setMobileStoreOpen]=useState(false);
  const [quickOpen,setQuickOpen]=useState(false);
  const [toolsOpen,setToolsOpen]=useState(false);
  const [shortcutOpen,setShortcutOpen]=useState(false);
  const [profileOpen,setProfileOpen]=useState(false);
  const [branchModal,setBranchModal]=useState(false);
  const [branchName,setBranchName]=useState("");
  const [branchError,setBranchError]=useState("");
  const [branchSaving,setBranchSaving]=useState(false);
  const [clock,setClock]=useState(()=>new Date());
  const [fx,setFx]=useState(null);
  const [fxStatus,setFxStatus]=useState("idle");
  const [readNotifications,setReadNotifications]=useState(()=>new Set());
  const [customerCreditStats,setCustomerCreditStats]=useState(null);
  const searchRef=useRef(null);
  const commandRef=useRef(null);
  const headerRef=useRef(null);
  const previousFocusRef=useRef(null);
  const { notify, dismiss, guardNavigation } = useFeedback();
  const [isOnline,setIsOnline]=useState(()=>typeof navigator === "undefined" ? true : navigator.onLine);
  const [isFullscreen,setIsFullscreen]=useState(()=>Boolean(document.fullscreenElement));
  const [guideStep,setGuideStep]=useState(0);
  const wasOfflineRef=useRef(!isOnline);
  const guideParams=new URLSearchParams(location.search);
  const guideId=guideParams.get("guide")||"";
  const guideSteps=GUIDE_COACH[guideId]||[];

  const isPlatform=currentUser?.appRole===ROLES.PLATFORM_ADMIN;
  const management=[ROLES.OWNER,ROLES.ADMIN,ROLES.MANAGER];
  const ownerAdmin=[ROLES.OWNER,ROLES.ADMIN];
  const canApproveInventoryCount=!isPlatform&&hasPermission("inventoryCountApprove",currentUser?.appRole);
  const canApproveTransfer=!isPlatform&&hasPermission("transferApprove",currentUser?.appRole);
  const canOpenSettings=!isPlatform&&hasPermission("moduleSettings",currentUser?.appRole);
  const canAddStore=!isPlatform&&hasPermission("settingsWrite",currentUser?.appRole);
  const activeStores=stores.filter(store=>store.active!==false);
  const hasStoreSelector=!isPlatform&&management.includes(currentUser?.appRole)&&activeStores.length>0;
  const currentOrg=organizations.find(item=>item.id===currentUser?.organizationId);
  const subscriptionAccess=workspaceAccessState({organization:currentOrg,now:Date.now()+(currentOrg?.serverClockOffset||0)});
  const trial=trialOverview(currentOrg,clock.getTime());
  const includedStores=Number(currentOrg?.includedStores||BILLING_CONFIG.annual.includedStores);
  const storeLimit=currentOrg?.planCode&&!currentOrg.legacy?Number(currentOrg?.limits?.stores??currentOrg.storeLimit):Math.max(includedStores,Number(currentOrg?.storeLimit||includedStores));
  const countedStores=currentOrg?.planCode&&!currentOrg.legacy?stores.length:activeStores.length;
  const branchNeedsBilling=countedStores>=storeLimit;

  const {t,locale}=useLocale();
  const menuItems=isPlatform?[{title:t("nav.platform"),path:"/platform",icon:FiShield}]:[
    {title:t("nav.dashboard"),path:"/",icon:FiGrid,permission:"moduleDashboard",group:t("group.main")},{title:t("nav.shifts"),path:"/shifts",icon:FiBriefcase,permission:"moduleShifts",group:t("group.sales")},
    {title:t("nav.sales"),path:"/sales",icon:FiShoppingCart,permission:"moduleSales",group:t("group.sales")},{title:t("nav.posPro"),path:"/pos-pro",icon:FiShoppingCart,permission:"moduleSales",group:t("group.sales")},{title:t("nav.customers"),path:"/customers",icon:FiUser,permission:"moduleSales",group:t("group.sales")},{title:t("nav.history"),path:"/history",icon:FiClock,permission:"moduleHistory",group:t("group.sales")},
    {title:t("nav.products"),path:"/products",icon:FiPackage,permission:"moduleProducts",group:t("group.inventory")},{title:t("nav.inventory"),path:"/inventory",icon:FiArchive,permission:"moduleInventory",group:t("group.inventory")},
    {title:t("nav.suppliers"),path:"/suppliers",icon:FiTruck,permission:"moduleSuppliers",group:t("group.inventory")},{title:t("nav.expenses"),path:"/expenses",icon:FiCreditCard,permission:"moduleExpenses",group:t("group.analytics")},
    {title:t("nav.analytics"),path:"/analytics",icon:FiBarChart2,permission:"moduleAnalytics",group:t("group.analytics")},{title:t("nav.sellerAnalytics"),path:"/seller-analytics",icon:FiUserCheck,permission:"moduleSellerAnalytics",group:t("group.analytics")},
    {title:t("nav.activityLog"),path:"/activity-log",icon:FiActivity,permission:"moduleActivityLog",group:t("group.management")},{title:t("nav.settings"),path:"/settings",icon:FiSettings,permission:"moduleSettings",group:t("group.management")},{title:t("nav.billing"),path:"/billing",icon:FiCreditCard,permission:"moduleBilling",group:t("group.management")},{title:t("nav.help"),path:"/help",icon:FiHelpCircle,group:t("group.management")},
  ];
  const visibleMenu=isPlatform?menuItems:menuItems.filter(item=>{
    if(item.path==="/suppliers"&&businessFeatures?.supplierTracking===false)return false;
    return !item.permission||hasPermission(item.permission,currentUser?.appRole);
  });
  const canOpenAi=!isPlatform&&['moduleDashboard','moduleHistory','moduleAnalytics','moduleSellerAnalytics','moduleExpenses','moduleSuppliers','moduleProducts','moduleInventory'].some(p=>hasPermission(p,currentUser?.appRole));
  const aiSessionId=currentUser?.sessionId||getActiveSessions?.().find(session=>session.current)?.id;
  const aiIdentity=JSON.stringify([currentUser?.id,currentUser?.organizationId,aiSessionId,currentUser?.appRole,currentUser?.permissionOverrides,rolePermissions?.[currentUser?.appRole],currentStoreId]);
  const groupedMenu=visibleMenu.reduce((groups,item)=>{const key=item.group||"Platform";(groups[key]||(groups[key]=[])).push(item);return groups},{});
  const currentMenuItem=visibleMenu.find((item)=>item.path==="/"?location.pathname==="/":location.pathname===item.path||location.pathname.startsWith(`${item.path}/`));
  const mobilePriority=["/","/sales","/inventory","/analytics","/products","/shifts","/history","/platform"];
  const mobileNavItems=mobilePriority.map((path)=>visibleMenu.find((item)=>item.path===path)).filter(Boolean).slice(0,4);
  const mobileMoreActive=!mobileNavItems.some((item)=>item.path==="/"?location.pathname==="/":location.pathname===item.path||location.pathname.startsWith(`${item.path}/`));

  useWorkspaceAppearance(uiPreferences,workspaceSettings);

  useEffect(()=>{
    let interval=null;
    const sync=()=>{setClock(new Date());interval=window.setInterval(()=>setClock(new Date()),60_000)};
    const timeout=window.setTimeout(sync,60_000-(Date.now()%60_000)+25);
    return()=>{window.clearTimeout(timeout);if(interval)window.clearInterval(interval)};
  },[]);
  useEffect(()=>setGuideStep(0),[guideId]);
  useEffect(()=>{if(new URLSearchParams(location.search).get('ai')==='open'&&canOpenAi)setAiOpen(true)},[location.search,canOpenAi]);
  useEffect(()=>{
    const update=()=>{
      const next=navigator.onLine;
      setIsOnline(next);
      if(!next){
        wasOfflineRef.current=true;
        notify({id:"zenix-offline",tone:"warning",title:"Internet uzildi",message:"Server bilan aloqa uzildi. Yangi operatsiyalarni bajarishdan oldin internet qayta ulanishini kuting.",duration:0});
      }else if(wasOfflineRef.current){
        wasOfflineRef.current=false;
        dismiss("zenix-offline");
        notify({tone:"success",title:"Internet qayta ulandi",message:"Ulanish tiklandi."});
      }
    };
    window.addEventListener("online",update);window.addEventListener("offline",update);
    return()=>{window.removeEventListener("online",update);window.removeEventListener("offline",update)};
  },[notify,dismiss]);
  useEffect(()=>{
    if(persistenceError)notify({id:"zenix-persistence-error",tone:"danger",title:"Ma’lumot saqlanmadi",message:persistenceError,duration:0});
    else dismiss("zenix-persistence-error");
  },[persistenceError,notify,dismiss]);
  useEffect(()=>{const onChange=()=>setIsFullscreen(Boolean(document.fullscreenElement));document.addEventListener("fullscreenchange",onChange);return()=>document.removeEventListener("fullscreenchange",onChange)},[]);
  const toggleFullscreen=async()=>{try{if(document.fullscreenElement)await document.exitFullscreen();else await document.documentElement.requestFullscreen()}catch{notify({tone:"warning",title:"To‘liq ekran ochilmadi",message:"Brauzer fullscreen rejimini blokladi."})}};
  useEffect(()=>{
    const ids=Array.isArray(uiPreferences?.readNotificationIds)?uiPreferences.readNotificationIds:[];
    setReadNotifications(new Set(ids));
  },[uiPreferences?.readNotificationIds,currentUser?.id]);
  useEffect(()=>{setMobileStoreOpen(false);setSidebarOpen(false);setSearch("");setSearchOpen(false);setQuickOpen(false);setToolsOpen(false);setShortcutOpen(false);setProfileOpen(false)},[location.pathname]);
  useEffect(()=>{const fn=e=>{
    if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==="k"){e.preventDefault();setSearchOpen(true);setTimeout(()=>searchRef.current?.focus(),0)}
    if((e.ctrlKey||e.metaKey)&&e.key==="/"){e.preventDefault();setShortcutOpen(v=>!v)}
    if(e.key==="Escape"){setSearchOpen(false);setNotificationsOpen(false);setStoreOpen(false);setQuickOpen(false);setToolsOpen(false);setShortcutOpen(false);setProfileOpen(false);setSidebarOpen(false)}
  };window.addEventListener("keydown",fn);return()=>window.removeEventListener("keydown",fn)},[]);
  useEffect(()=>{document.body.style.overflow=(sidebarOpen||searchOpen)?"hidden":"";return()=>{document.body.style.overflow=""}},[sidebarOpen,searchOpen]);
  useEffect(()=>{
    if(!searchOpen){previousFocusRef.current?.focus?.();return undefined}
    previousFocusRef.current=document.activeElement;
    const node=commandRef.current;
    const onKey=(event)=>{
      if(event.key!=="Tab"||!node)return;
      const focusables=[...node.querySelectorAll('button:not([disabled]),input:not([disabled]),[tabindex]:not([tabindex="-1"])')];
      if(!focusables.length)return;
      const first=focusables[0],last=focusables[focusables.length-1];
      if(event.shiftKey&&document.activeElement===first){event.preventDefault();last.focus()}
      else if(!event.shiftKey&&document.activeElement===last){event.preventDefault();first.focus()}
    };
    window.addEventListener("keydown",onKey);
    return()=>window.removeEventListener("keydown",onKey);
  },[searchOpen]);
  useEffect(()=>{
    const close=(event)=>{
      if(headerRef.current&&!headerRef.current.contains(event.target)){
        setStoreOpen(false);setQuickOpen(false);setToolsOpen(false);setShortcutOpen(false);setNotificationsOpen(false);setProfileOpen(false);
      }
    };
    document.addEventListener("mousedown",close);return()=>document.removeEventListener("mousedown",close);
  },[]);

  const refreshFx=async()=>{
    if(fxStatus==="loading")return;
    setFxStatus("loading");
    try{
      const response=await fetch("https://cbu.uz/uz/arkhiv-kursov-valyut/json/",{headers:{Accept:"application/json"}});
      if(!response.ok)throw new Error("FX unavailable");
      const data=await response.json();
      const wanted=new Set(["USD","EUR","RUB"]);
      const rates=data.filter(item=>wanted.has(item.Ccy)).map(item=>({code:item.Ccy,rate:Number(item.Rate),diff:Number(item.Diff||0),date:item.Date}));
      const payload={rates,updatedAt:new Date().toISOString()};
      setFx(payload);setFxStatus("ready");
    }catch{setFxStatus("error")}
  };
  useEffect(()=>{
    if(!toolsOpen)return;
    const age=fx?.updatedAt?Date.now()-new Date(fx.updatedAt).getTime():Infinity;
    if(age>30*60*1000)refreshFx();
  },[toolsOpen]);

  useEffect(()=>{
    if(isPlatform||!hasPermission("moduleSales",currentUser?.appRole)){setCustomerCreditStats(null);return undefined}
    let active=true;api.get("/api/customers/stats").then(data=>{if(active)setCustomerCreditStats(data)}).catch(()=>{});
    return()=>{active=false};
  },[isPlatform,currentUser?.organizationId,currentUser?.appRole,hasPermission]);

  const notifications=useMemo(()=>{
    const items=[];
    if(isPlatform){
      const review=Number(platformOverview?.review??payments?.filter(p=>p.status==="REVIEW").length??0);
      if(review)items.unshift({id:"pay",tone:"info",title:t("notice.paymentQueue",{count:review}),text:t("notice.checkPaymentQueue"),path:"/platform"});
      return items;
    }
    if(currentOrg?.settings?.billingNotice&&currentUser?.appRole===ROLES.OWNER)items.unshift({id:`billing-notice-${currentOrg.settings.billingNoticeAt}`,tone:"warning",title:t("notice.adminMessage"),text:currentOrg.settings.billingNotice,path:"/billing"});
    const notify=workspaceSettings.notifications||{};
    if(catalogComplete&&hasPermission("moduleInventory",currentUser?.appRole)){
      if(notify.outOfStock!==false)inventory.filter(p=>Number(p.quantity)<=0).slice(0,2).forEach(p=>items.push({id:`out-${p.id}`,tone:"danger",title:t("notice.outOfStock"),text:p.name,path:"/inventory"}));
      if(notify.lowStock!==false)inventory.filter(p=>Number(p.quantity)>0&&Number(p.quantity)<=Number(p.minStock??workspaceSettings.inventory.defaultLowStock??5)).slice(0,2).forEach(p=>items.push({id:`low-${p.id}`,tone:"warning",title:t("notice.lowStock"),text:`${p.name} · ${p.quantity} ${p.unit||t("receipt.unit")}`,path:"/inventory"}));
    }
    if(notify.shift!==false&&!activeShift&&hasPermission("moduleShifts",currentUser?.appRole))items.unshift({id:"shift",tone:"info",title:t("notice.shiftClosed"),text:t("notice.openShift"),path:"/shifts"});
    if(notify.approvals!==false&&(canApproveInventoryCount||canApproveTransfer)){
      if(canApproveInventoryCount){
        const pendingCounts=(inventoryCounts||[]).filter(item=>item.status==="PENDING"&&(!currentStoreId||item.storeId===currentStoreId));
        if(pendingCounts.length)items.unshift({id:"inventory-count-approval",tone:"warning",title:t("notice.countPending",{count:pendingCounts.length}),text:t("notice.checkCount"),path:"/inventory"});
      }
      if(canApproveTransfer){
        const pendingTransfers=(inventoryTransfers||[]).filter(item=>item.status==="PENDING"&&(!currentStoreId||item.fromStoreId===currentStoreId));
        if(pendingTransfers.length)items.unshift({id:"transfer-approval",tone:"warning",title:t("notice.transferPending",{count:pendingTransfers.length}),text:t("notice.checkTransfer"),path:"/inventory"});
      }
    }
    if(hasPermission("moduleSales",currentUser?.appRole)&&Number(customerCreditStats?.overdue||0)>0)items.unshift({id:"customer-credit-overdue",tone:"warning",title:t("notice.customerOverdue"),text:t("notice.collectAmount",{amount:formatPrice(customerCreditStats.overdue,"UZS",locale)}),path:"/customers"});
    if(notify.supplierDebt!==false&&hasPermission("moduleSuppliers",currentUser?.appRole)){
      const today=new Date(clock);today.setHours(0,0,0,0);
      const overdue=(suppliers||[]).flatMap(supplier=>(supplier.purchaseHistory||[]).filter(row=>Number(row.balance||0)>0&&row.dueDate&&new Date(`${String(row.dueDate).slice(0,10)}T00:00:00`).getTime()<today.getTime()).map(row=>({supplier,row})));
      if(overdue.length)items.unshift({id:"supplier-debt-overdue",tone:"warning",title:t("notice.supplierOverdue",{count:overdue.length}),text:t("notice.checkSupplierDebt"),path:"/suppliers"});
    }
    if(notify.billing!==false){
      const org=(organizations||[]).find(item=>item.id===currentUser?.organizationId);
      const rawExpiry=org?.expiryDate;
      const expiryMs=rawExpiry?new Date(String(rawExpiry).includes("T")?rawExpiry:`${rawExpiry}T23:59:59`).getTime():NaN;
      if(Number.isFinite(expiryMs)){
        const days=Math.ceil((expiryMs-clock.getTime())/86400000);
        if(days<0)items.unshift({id:"billing-expired",tone:"danger",title:t("notice.billingExpired"),text:t("notice.renewBilling"),path:"/billing"});
        else if(days<=14)items.unshift({id:"billing-expiring",tone:days<=3?"danger":"warning",title:t("notice.billingExpiring"),text:t("notice.daysRemaining",{count:Math.max(0,days)}),path:"/billing"});
      }
      const orgReview=(payments||[]).filter(p=>p.organizationId===currentUser?.organizationId&&p.status==="REVIEW").length;
      if(orgReview)items.unshift({id:"billing-review",tone:"info",title:t("notice.paymentReview"),text:t("notice.receiptReview"),path:"/billing"});
    }
    return items.slice(0,9);
  },[catalogComplete,inventory,suppliers,activeShift,isPlatform,payments,platformOverview,workspaceSettings.inventory.defaultLowStock,workspaceSettings.notifications,inventoryCounts,inventoryTransfers,organizations,currentUser?.appRole,currentUser?.organizationId,currentStoreId,clock,hasPermission,canApproveInventoryCount,canApproveTransfer,customerCreditStats,t,locale]);
  const unreadNotifications=notifications.filter(item=>!readNotifications.has(item.id));
  const visibleNotifications=notificationView==="unread"?unreadNotifications:notifications;
  const persistReadNotifications=(next)=>{
    setReadNotifications(next);
    setUiPreferences({readNotificationIds:[...next]});
  };
  const markNotificationRead=(id)=>{const next=new Set(readNotifications);next.add(id);persistReadNotifications(next)};
  const markAllNotificationsRead=()=>persistReadNotifications(new Set(notifications.map(item=>item.id)));
  useEffect(()=>{
    const activeIds=new Set(notifications.map((item)=>item.id));
    const pruned=new Set([...readNotifications].filter((id)=>activeIds.has(id)));
    if(pruned.size===readNotifications.size)return;
    setReadNotifications(pruned);
    setUiPreferences({readNotificationIds:[...pruned]});
  },[notifications,readNotifications,setUiPreferences]);

  useEffect(()=>{if(search.trim()&&!catalogComplete&&hasPermission("moduleProducts"))void ensureCatalog().catch(()=>{})},[search,catalogComplete,ensureCatalog,hasPermission]);
  const results=useMemo(()=>{
    const q=search.trim().toLowerCase();if(!q)return [];
    const allowed=(path)=>visibleMenu.some(item=>item.path===path);
    const routes=routeIndex.filter(([a,b,path])=>allowed(path)&&`${a} ${b}`.toLowerCase().includes(q)).map(([title,meta,path])=>({type:t("shell.section"),title,meta,path}));
    const products=allowed("/products")&&catalogComplete?inventory.filter(p=>`${p.name} ${p.sku||""} ${p.barcode||""} ${p.brand||""}`.toLowerCase().includes(q)).slice(0,5).map(p=>({type:t("shell.product"),title:p.name,meta:`${p.sku||t("shell.noSku")} · ${p.quantity} ${p.unit||t("receipt.unit")}`,path:"/products"})):[];
    const customerLookup=allowed("/customers")&&q.length>=2?[{type:t("shell.customer"),title:t("shell.customerSearch",{query:search.trim()}),meta:t("shell.customerCredit"),path:`/customers?search=${encodeURIComponent(search.trim())}`}]:[];
    const supplierResults=allowed("/suppliers")?suppliers.filter(s=>`${s.name} ${s.phone||""} ${s.contact||""}`.toLowerCase().includes(q)).slice(0,3).map(s=>({type:t("shell.supplier"),title:s.name,meta:s.phone||s.contact||t("shell.noContact"),path:"/suppliers"})):[];
    const invoices=allowed("/suppliers")?suppliers.flatMap(supplier=>(supplier.purchaseHistory||[]).map(row=>({supplier,row}))).filter(({supplier,row})=>`${row.invoiceNo||""} ${supplier.name} ${(row.items||[]).map(item=>item.name||item.productName||"").join(" ")}`.toLowerCase().includes(q)).slice(0,3).map(({supplier,row})=>({type:t("shell.invoice"),title:row.invoiceNo||t("shell.noInvoice"),meta:`${supplier.name} · ${row.date||row.dateISO||""}`,path:"/suppliers"})):[];
    const allSales=[...(dailySales||[]),...(salesHistory||[]).flatMap(day=>day.sales||[])];
    const sales=allowed("/history")?allSales.filter(sale=>`${sale.id||""} ${sale.customer||""} ${sale.sellerName||sale.seller||""} ${(sale.items||[]).map(item=>item.name||"").join(" ")}`.toLowerCase().includes(q)).slice(0,4).map(sale=>({type:t("shell.sale"),title:sale.id||t("shell.sale"),meta:`${sale.customer||sale.sellerName||sale.seller||t("shell.customer")} · ${sale.date||sale.dateISO||""}`,path:`/history?search=${encodeURIComponent(sale.id||q)}`})):[];
    const employeeResults=allowed("/settings")?(employees||[]).filter(employee=>`${employee.name||""} ${employee.phone||""} ${employee.login||""}`.toLowerCase().includes(q)).slice(0,3).map(employee=>({type:t("shell.employee"),title:employee.name,meta:`${employee.phone||t("shell.noPhone")} · ${(ROLE_LABELS[employee.role]?t("role."+employee.role):employee.role||t("shell.employee"))}`,path:"/settings?tab=Xodimlar"})):[];
    return [...routes,...products,...customerLookup,...sales,...supplierResults,...invoices,...employeeResults].slice(0,12);
  },[catalogComplete,search,inventory,suppliers,dailySales,salesHistory,employees,visibleMenu,t]);

  const quickActions=isPlatform?[{label:t("shell.reviewPayments"),path:"/platform",icon:FiShield}]:[
    hasPermission("moduleSales")&&{label:t("shell.newSale"),path:"/sales",icon:FiShoppingCart},
    hasPermission("moduleSales")&&{label:t("shell.addCustomer"),path:"/customers",icon:FiUser},
    hasPermission("moduleInventory")&&hasPermission("inventoryAdjust")&&{label:t("shell.receive"),path:"/inventory?receive=1",icon:FiArchive},
    hasPermission("moduleExpenses")&&hasPermission("expensesWrite")&&{label:t("shell.addExpense"),path:"/expenses?new=1",icon:FiCreditCard},
    hasPermission("moduleShifts")&&{label:activeShift?t("shell.viewShift"):t("shell.openShift"),path:"/shifts",icon:FiBriefcase},
  ].filter(Boolean);
  const themeIsDark=uiPreferences.theme==="dark"||(uiPreferences.theme==="system"&&window.matchMedia?.("(prefers-color-scheme: dark)").matches);
  const headerDate=formatWorkspaceDate(clock,workspaceSettings.organization);
  const headerTime=workspaceTime(clock,workspaceSettings.organization);
  const closeTransientUi=()=>{setMobileStoreOpen(false);setSearchOpen(false);setSearch("");setQuickOpen(false);setToolsOpen(false);setShortcutOpen(false);setNotificationsOpen(false);setProfileOpen(false);setStoreOpen(false);setSidebarOpen(false)};
  const go=(path,options)=>guardNavigation(()=>{if(path==='/pos-pro')launchPosPro(navigate);else navigate(path,options);closeTransientUi()});

  const selectBranch=id=>{
    if(!hasStoreSelector||!activeStores.some(store=>store.id===id))return;
    setMobileStoreOpen(false);setStoreOpen(false);
    if(id!==currentStoreId)void guardNavigation(()=>setSelectedStoreId(id));
  };
  const beginAddBranch=()=>{
    setStoreOpen(false);
    if(!canAddStore){notify({tone:"warning",title:t("shell.permissionDenied"),message:t("shell.branchPermission")});return}
    if(branchNeedsBilling){go("/billing?upgrade=1");return}
    setBranchName("");setBranchError("");setBranchModal(true);
  };
  const submitBranch=async()=>{
    if(branchSaving)return;
    setBranchSaving(true);setBranchError("");
    try{const result=await addStore({name:branchName});
      if(!result?.success){setBranchError(result?.message||t("shell.branchFailed"));return}
      setBranchModal(false);setBranchName("");setBranchError("");
    }finally{setBranchSaving(false)}
  };

  const closeGuide=()=>{const params=new URLSearchParams(location.search);params.delete("guide");navigate(`${location.pathname}${params.toString()?`?${params.toString()}`:""}`,{replace:true})};

  return <div className={`layout ${sidebarOpen?"sidebar-open":""} ${canOpenAi?'ai-available':''} ${canOpenAi&&aiOpen?`ai-open ai-${aiMode}`:''}`}>
    <aside className="sidebar">
      <div className="sidebar-brand">
        <div className="pos-logo-mark" style={{background:"transparent",boxShadow:"none",borderRadius:0}}><img src="/zenix-logo.png" alt="Zenix POS" width="40" height="40" style={{width:"100%",height:"100%",objectFit:"contain",transform:"scale(1.25)"}}/></div>
        <div className="brand-copy"><strong>ZENIX POS</strong><small>{t("shell.brand")}</small></div>
        <button className="sidebar-close" onClick={()=>setSidebarOpen(false)} aria-label={t("shell.closeMenu")}><FiX/></button>
      </div>
      <nav className="menu">{Object.entries(groupedMenu).map(([group,items])=><div className="menu-group" key={group}>{!isPlatform&&<div className="menu-group-label">{group}</div>}{items.map(item=>{const Icon=item.icon;return <NavLink key={item.path} to={item.path} end={item.path==="/"} onClick={(event)=>{event.preventDefault();go(item.path)}} className={({isActive})=>isActive?"menu-item active":"menu-item"}><span className="menu-icon"><Icon/></span><span>{item.title}</span></NavLink>})}</div>)}</nav>
      <div className="sidebar-foot"><span>{currentStore?.name||"Zenix POS"}</span><small>{ROLE_LABELS[currentUser?.appRole]?t("role."+currentUser.appRole):"—"}</small></div>
    </aside>
    <button className="sidebar-backdrop" aria-label={t("shell.closeMenu")} onClick={()=>setSidebarOpen(false)}/>

    <div className="main">
      <header className="header" ref={headerRef}>
        <button className="menu-toggle" onClick={()=>setSidebarOpen(true)} aria-label={t("shell.openMenu")}><FiMenu/></button>
        {hasStoreSelector?<button type="button" className="mobile-header-context mobile-branch-trigger" aria-label={`${t("layout.switchBranch")}: ${currentStore?.name||t("common.branch")}`} aria-haspopup="dialog" aria-expanded={mobileStoreOpen} onClick={()=>{setStoreOpen(false);setQuickOpen(false);setToolsOpen(false);setNotificationsOpen(false);setProfileOpen(false);setMobileStoreOpen(true)}}><strong>{currentMenuItem?.title||"Zenix POS"}</strong><span className="mobile-branch-line"><small>{currentStore?.name||t("common.branch")}</small><FiChevronDown aria-hidden="true"/></span></button>:<div className="mobile-header-context"><strong>{currentMenuItem?.title||"Zenix POS"}</strong><small>{isPlatform?t("nav.platform"):currentStore?.name||"Zenix POS"}</small></div>}
        <button className="global-search-trigger" type="button" onClick={()=>{setSearchOpen(true);setTimeout(()=>searchRef.current?.focus(),0)}}><FiSearch/><span>{t("shell.searchDots")}</span><kbd><FiCommand/> K</kbd></button>
        <div className="header-right">
          <button className="header-icon mobile-search-trigger" type="button" onClick={()=>{setSearchOpen(true);setTimeout(()=>searchRef.current?.focus(),0)}} aria-label={t("shell.search")}><FiSearch/></button>
          {!isOnline&&<div className="offline-status" role="status"><FiWifiOff/><span>{t("shell.offline")}</span></div>}
          {hasStoreSelector&&<div className="head-pop store-pop">
            <button className="header-store" onClick={()=>{setStoreOpen(v=>!v);setQuickOpen(false);setToolsOpen(false);setNotificationsOpen(false);setProfileOpen(false)}}><FiMapPin/><span><small>{t("common.branch")}</small><strong title={currentStore?.name}>{currentStore?.name}</strong></span><FiChevronDown/></button>
            {storeOpen&&<div className="head-menu store-menu"><div className="head-menu-title">{t("layout.activeBranches")}</div>{activeStores.map(s=><button key={s.id} onClick={()=>selectBranch(s.id)} className={s.id===currentStoreId?"active":""}><span><strong>{s.name}</strong><small>{s.id===currentStoreId?t("product.currentBranch"):t("layout.goToBranch")}</small></span>{s.id===currentStoreId&&<FiCheck/>}</button>)}{canAddStore&&<><div className="store-menu-divider"/><button className="store-add-action" onClick={beginAddBranch}><FiPlus/><span><strong>{t("shell.addBranch")}</strong><small>{branchNeedsBilling?t("shell.upgrade"): t("shell.branchLimit",{used:countedStores,limit:storeLimit})}</small></span></button></>}</div>}
          </div>}

          <div className="head-pop quick-pop"><button className="quick-action" onClick={()=>{setQuickOpen(v=>!v);setStoreOpen(false);setToolsOpen(false);setNotificationsOpen(false);setProfileOpen(false)}} aria-label={t("shell.quickActions")}><FiPlus/><span>{t("shell.quick")}</span></button>{quickOpen&&<div className="head-menu quick-menu"><div className="head-menu-title">{t("shell.quickActions")}</div>{quickActions.map(a=>{const Icon=a.icon;return <button key={a.label} onClick={()=>go(a.path)}><Icon/><span>{a.label}</span></button>})}</div>}</div>

          {!isPlatform&&<div className="head-pop tools-pop"><button className="header-tool" onClick={()=>{setToolsOpen(v=>!v);setShortcutOpen(false);setStoreOpen(false);setQuickOpen(false);setNotificationsOpen(false);setProfileOpen(false)}}><FiTrendingUp/><span>{t("shell.rates")}</span></button>{toolsOpen&&<div className="head-menu tools-menu"><div className="tools-menu-head"><div><strong>{t("shell.exchange")}</strong><small>{fx?.updatedAt?t("shell.updated",{time:workspaceTime(new Date(fx.updatedAt),workspaceSettings.organization)}):t("shell.centralBank")}</small></div><button onClick={refreshFx} aria-label={t("shell.refreshRates")}><FiRefreshCw className={fxStatus==="loading"?"spin":""}/></button></div><div className="fx-list">{fx?.rates?.length?fx.rates.map(rate=><div key={rate.code}><span><b>{rate.code}</b><small>1 {rate.code}</small></span><strong>{formatRate(rate.rate)} so‘m</strong><em className={rate.diff>0?"up":rate.diff<0?"down":""}>{rate.diff>0?"+":""}{formatRate(rate.diff)}</em></div>):<div className="tool-empty">{fxStatus==="loading"?t("shell.ratesLoading"):fxStatus==="error"?t("shell.ratesFailed"):t("shell.ratesRefresh")}</div>}</div></div>}</div>}

          {!isPlatform&&<div className="head-pop shortcut-pop"><button className="header-icon shortcut-trigger" onClick={()=>{setShortcutOpen(v=>!v);setToolsOpen(false);setStoreOpen(false);setQuickOpen(false);setNotificationsOpen(false);setProfileOpen(false)}} aria-label={t("shell.shortcuts")}><FiCommand/></button>{shortcutOpen&&<div className="head-menu shortcuts-menu"><div className="head-menu-title">{t("shell.shortcuts")}</div><div className="shortcut-row"><span>{t("shell.globalSearch")}</span><kbd>⌘ K</kbd></div><div className="shortcut-row"><span>{t("shell.posSearch")}</span><kbd>F2</kbd></div><div className="shortcut-row"><span>{t("shell.payment")}</span><kbd>F4</kbd></div><div className="shortcut-row"><span>{t("shell.close")}</span><kbd>Esc</kbd></div></div>}</div>}

          <div className="header-date" title={formatWorkspaceDate(clock,workspaceSettings.organization,{withTime:true})}><FiCalendar/><span>{headerDate}</span><i>·</i><strong>{headerTime}</strong></div>
          {canOpenAi&&<button className="zenix-ai-trigger" type="button" onClick={()=>openAi('expanded')} aria-expanded={aiOpen} aria-controls="zenix-ai-panel" title={t("shell.openAi")}><ZenixAIIcon/><span>ZENIX AI</span></button>}
          <button className="header-icon zenix-ai-mobile-overflow" onClick={toggleFullscreen} aria-label={isFullscreen?t("shell.exitFullscreen"):t("shell.fullscreen")}>{isFullscreen?<FiMinimize2/>:<FiMaximize2/>}</button>
          <button className="header-icon zenix-ai-mobile-overflow" onClick={()=>go(`/help?from=${encodeURIComponent(location.pathname)}`)} aria-label={t("shell.help")}><FiHelpCircle/></button>
          <button className="header-icon" onClick={()=>setUiPreferences({theme:themeIsDark?"light":"dark"})} aria-label={t("shell.theme")}>{themeIsDark?<FiSun/>:<FiMoon/>}</button>
          <div className="head-pop notification-pop"><button className="header-icon notification-btn" onClick={()=>{setNotificationsOpen(v=>!v);setStoreOpen(false);setQuickOpen(false);setToolsOpen(false);setShortcutOpen(false);setProfileOpen(false)}} aria-label={t("shell.notifications")}><FiBell/>{unreadNotifications.length>0&&<b>{unreadNotifications.length}</b>}</button>{notificationsOpen&&<div className="head-menu notification-panel"><div className="notification-title"><div><strong>{t("shell.notifications")}</strong><small>{notifications.length?t("shell.noticeCount",{unread:unreadNotifications.length,total:notifications.length}):t("shell.noNew")}</small></div>{unreadNotifications.length>0&&<button className="notice-read-all" onClick={markAllNotificationsRead}>{t("shell.markAll")}</button>}</div><div className="notification-view-tabs"><button type="button" className={notificationView==="all"?"active":""} onClick={()=>setNotificationView("all")}>{t("shell.all")} <span>{notifications.length}</span></button><button type="button" className={notificationView==="unread"?"active":""} onClick={()=>setNotificationView("unread")}>{t("shell.new")} <span>{unreadNotifications.length}</span></button></div>{notifications.length===0?<div className="head-empty">{t("shell.allGood")}</div>:visibleNotifications.length===0?<div className="head-empty">{t("shell.noNew")}</div>:visibleNotifications.map(n=>{const read=readNotifications.has(n.id);return <button key={n.id} className={`notice ${n.tone} ${read?"read":"unread"}`} onClick={()=>{markNotificationRead(n.id);go(n.path)}}><span className="notice-dot"/><span><strong>{n.title}</strong><small>{n.text}</small></span>{!read&&<i className="notice-unread"/>}</button>})}</div>}</div>
          <div className="head-pop profile-pop"><button className="profile-trigger" onClick={()=>{setProfileOpen(v=>!v);setStoreOpen(false);setQuickOpen(false);setToolsOpen(false);setNotificationsOpen(false)}} aria-label={t("shell.userMenu")}><span className="avatar">{currentUser?.name?.charAt(0)||"U"}</span><span className="profile-copy"><strong title={currentUser?.name}>{currentUser?.name}</strong><small>{ROLE_LABELS[currentUser?.appRole]?t("role."+currentUser.appRole):"—"}</small></span><FiChevronDown/></button>{profileOpen&&<div className="head-menu profile-menu"><div className="profile-menu-head"><span className="avatar">{currentUser?.name?.charAt(0)||"U"}</span><div><strong>{currentUser?.name}</strong><small>{currentUser?.organizationName||"Zenix POS"}</small></div></div><button onClick={()=>go("/profile")}><FiUser/> {t("shell.myProfile")}</button>{canOpenSettings&&<button onClick={()=>go("/settings")}><FiSettings/> {t("shell.settings")}</button>}
          {<><button className="zenix-ai-mobile-extra" onClick={()=>go(`/help?from=${encodeURIComponent(location.pathname)}`)}><FiHelpCircle/> {t("shell.help")}</button><button className="zenix-ai-mobile-extra" onClick={()=>{setProfileOpen(false);void toggleFullscreen()}}>{isFullscreen?<FiMinimize2/>:<FiMaximize2/>} {isFullscreen?t("shell.exitFullscreen"):t("shell.fullscreen")}</button></>}
          <button onClick={()=>guardNavigation(logout,{title:t("shell.logoutQuestion"),confirmLabel:t("shell.logout")})} className="danger"><FiLogOut/> {t("shell.logout")}</button></div>}</div>
        </div>
      </header>
      {!isOnline&&<div className="mobile-offline-banner" role="status"><FiWifiOff/><span>{t("shell.offlineLocal")}</span></div>}
      {canOpenAi&&<><ZenixAILauncher open={aiOpen} hidden={Boolean(guideSteps.length)} onOpen={()=>openAi('compact')}/><AppErrorBoundary><ZenixAI key={aiIdentity} open={aiOpen} mode={aiMode} onModeChange={setAiMode} onClose={()=>setAiOpen(false)}/></AppErrorBoundary></>}
      <main className="content" hidden={canOpenAi&&aiOpen&&aiMode==='expanded'}>
        {!isPlatform&&trial?.active&&location.pathname!=='/'&&<div className="pro-alert info" role="status"><FiCalendar/><div><strong>14 kunlik bepul sinov · {trial.days} kun qoldi</strong><span>Tanlangan tarif imkoniyatlari va limitlari amal qiladi. Sinov tugaganda ma’lumotlar saqlanadi, yozish amallari cheklanadi.</span></div>{hasPermission('moduleBilling',currentUser?.appRole)&&<NavLink className="pro-btn secondary" to="/billing">Tariflarni ko‘rish</NavLink>}</div>}
        {!isPlatform&&subscriptionAccess.readOnly&&<div className="pro-alert warning" role="status"><FiLock/><div><strong>Faqat ko‘rish rejimi</strong><span>{subscriptionAccess.reason==='BILLING_HOLD'?'Billing cheklovi bor.':'Trial yoki obuna muddati tugagan.'} Ma’lumotlaringiz saqlangan. Ko‘rish va to‘lovga ruxsat bor; biznes amallari bloklangan.</span>{hasPermission('moduleBilling')&&<NavLink className="pro-btn secondary" to="/billing">Obunani faollashtirish</NavLink>}</div></div>}
        <AppErrorBoundary key={location.pathname}><Outlet/></AppErrorBoundary>
      </main>
    </div>

    <nav className="mobile-bottom-nav" aria-label={t("shell.mobileNav")}>
      {mobileNavItems.map((item)=>{const Icon=item.icon;return <NavLink key={item.path} to={item.path} end={item.path==="/"} onClick={(event)=>{event.preventDefault();go(item.path)}} className={({isActive})=>isActive?"active":""}><Icon/><span>{item.path==="/" ? t("mobile.dashboard") : item.path==="/shifts" ? t("mobile.shifts") : item.title}</span></NavLink>})}
      <button type="button" className={mobileMoreActive||sidebarOpen?"active":""} onClick={()=>setSidebarOpen(true)}><FiMenu/><span>{t("shell.more")}</span></button>
    </nav>

    {searchOpen&&<div className="command-backdrop" onMouseDown={e=>{if(e.target===e.currentTarget)setSearchOpen(false)}}><div className="command-palette" ref={commandRef} role="dialog" aria-modal="true" aria-label={t("shell.globalSearch")}><div className="command-input"><FiSearch/><input ref={searchRef} value={search} onChange={e=>setSearch(e.target.value)} placeholder={t("shell.searchPlaceholder")}/><kbd>ESC</kbd></div><div className="command-results">{!search?<><div className="command-hint">{t("shell.quickGo")}</div>{(isPlatform?[["Platforma administratori","Mijozlar va to‘lovlar","/platform"]]:routeIndex.filter(([, ,path])=>visibleMenu.some(item=>item.path===path)).slice(0,6)).map(([title,meta,path])=><button key={path} onClick={()=>go(path)}><span><strong>{title}</strong><small>{meta}</small></span><em>{t("shell.section")}</em></button>)}</>:results.length?results.map((r,i)=><button key={`${r.type}-${r.title}-${i}`} onClick={()=>go(r.path)}><span><strong>{r.title}</strong><small>{r.meta}</small></span><em>{r.type}</em></button>):<div className="command-empty" role="status">{!catalogComplete&&hasPermission("moduleProducts")?t("shell.catalogPending"):t("shell.noResults")}</div>}</div></div></div>}

    {guideSteps.length>0&&<aside className="zenix-guide-coach" role="dialog" aria-label={t("shell.coach")}><div className="guide-coach-head"><span><small>Menga ko‘rsat</small><strong>{guideStep+1} / {guideSteps.length}</strong></span><button type="button" onClick={closeGuide} aria-label={t("shell.closeHelp")}><FiX/></button></div><p>{guideSteps[guideStep]}</p><div className="guide-coach-actions"><button type="button" className="pro-btn secondary" disabled={guideStep===0} onClick={()=>setGuideStep(step=>Math.max(0,step-1))}>{t("shell.previous")}</button>{guideStep<guideSteps.length-1?<button type="button" className="pro-btn primary" onClick={()=>setGuideStep(step=>Math.min(guideSteps.length-1,step+1))}>{t("shell.next")}</button>:<button type="button" className="pro-btn primary" onClick={closeGuide}>{t("shell.done")}</button>}</div></aside>}

    <Modal open={hasStoreSelector&&mobileStoreOpen} onClose={()=>setMobileStoreOpen(false)} title={t("layout.switchBranch")} subtitle={t("layout.chooseBranch")} size="sm" className="mobile-branch-picker"><div className="mobile-branch-options">{activeStores.map(store=><button key={store.id} type="button" aria-pressed={store.id===currentStoreId} className={store.id===currentStoreId?"active":""} onClick={()=>selectBranch(store.id)}><FiMapPin aria-hidden="true"/><span><strong>{store.name}</strong><small>{store.id===currentStoreId?t("product.currentBranch"):t("layout.goToBranch")}</small></span>{store.id===currentStoreId&&<FiCheck aria-hidden="true"/>}</button>)}</div></Modal>
    <Modal open={branchModal} onClose={()=>setBranchModal(false)} title={t("shell.newBranch")} subtitle={t("shell.branchDescription")} size="sm" footer={<><button className="pro-btn secondary" onClick={()=>setBranchModal(false)}>{t("shell.cancel")}</button><button className="pro-btn primary" disabled={branchSaving} onClick={submitBranch}>{branchSaving?t("shell.creating"):t("shell.createBranch")}</button></>}><label className="pro-field"><span>{t("shell.branchName")}</span><input autoFocus value={branchName} onChange={event=>{setBranchName(event.target.value);setBranchError("")}} onKeyDown={event=>event.key==="Enter"&&submitBranch()} placeholder={t("shell.branchExample")}/></label>{branchError&&<div className="pro-alert danger branch-error">{branchError}</div>}<div className="branch-info-card"><FiMapPin/><span><strong>{branchName.trim()||t("shell.newBranch")}</strong><small>{t("shell.branchInfo")}</small></span></div></Modal>
  </div>;
}
export default MainLayout;
