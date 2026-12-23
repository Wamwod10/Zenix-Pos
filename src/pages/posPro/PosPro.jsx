import {useLocale} from "../../i18n/LocaleContext";
import {useEffect,useMemo,useRef,useState} from 'react';
import {useNavigate} from 'react-router-dom';
import {FiGrid,FiZap,FiCamera,FiArrowRight,FiPause,FiFolder,FiPrinter,FiTrash2,FiCreditCard,FiDollarSign,FiSearch} from 'react-icons/fi';
import useWorkspaceAppearance from '../../utils/useWorkspaceAppearance';
import usePosWindowLease from './usePosWindowLease';
import WorkspaceHeader from './WorkspaceHeader';
import Tracking from './Tracking';
import {useAuth} from '../../context/AuthContext';
import {useStore} from '../../context/StoreContext';
import {useFeedback} from '../../context/FeedbackContext';
import useUnsavedGuard from '../../utils/useUnsavedGuard';
import {api} from '../../services/apiClient';
import {workspaceTime,workspaceDateISO} from '../../utils/workspaceDate';
import Modal from '../../components/Modal';
import {PremiumSelect} from '../../components/Ui';
import BarcodeScannerModal from '../../components/BarcodeScannerModal';
import useProCatalog from './useProCatalog';
import useProSession from './useProSession';
import {createHidScanner,decodeWeightBarcode,validateWeightSchemes,hardwareCapabilities} from './hardware';
import {cartTotals,formatProMoney as formatPrice} from './model';
import {displayUnit,formatStock,formatDiscount} from './presentation';
import {selectSearchResult} from './catalogSelection';
import Cart from './Cart';
import TouchConsole from './TouchConsole';
import Payment,{paymentLabels} from './Payment';
import Receipt,{printReceipt} from './Receipt';
import {workspaceReceiptOptions} from './receiptFormat';
import DeviceReadiness from './DeviceReadiness';
import useCustomerDisplay from './useCustomerDisplay';
import './posPro.scss';
import './posQuick.scss';
import {normalizedPosLayout,posCatalogVisible,posSearchResults,posPrimaryPaymentMethod,posPrimaryPaymentLabel} from './posLayout';

export default function PosPro(){
 const {currentUser}=useAuth(),store=useStore();
 useWorkspaceAppearance(store.uiPreferences,store.effectiveWorkspaceSettings);
 const identity=`${currentUser.organizationId}:${currentUser.id}:${store.currentStoreId}`,lease=usePosWindowLease(identity),navigate=useNavigate();
 return <main className="pos-pro-shell">{lease.state==='owned'?<Workspace key={identity} user={currentUser} store={store}/>:<section className="pp-lease" role="status"><img src="/zenix-logo.png" alt="ZENIX POS" width="56" height="56"/><h1>POS Pro</h1><h2>{lease.state==='waiting'?'Ish maydoni tekshirilmoqda':lease.state==='blocked'?'POS boshqa oynada ochiq':'Xavfsiz oynalar nazorati mavjud emas'}</h2><p>{lease.state==='blocked'?'Bir kassir va filial uchun bitta faol POS oynasi ishlaydi. Avval boshqa POS oynasini yoping. Draft va savdo jurnali himoyalangan.':lease.state==='unsupported'?'Ushbu brauzer Web Locks imkoniyatini bermadi. Chrome yoki Edge orqali localhost / HTTPS manzilini oching. Savdo bloklangan.':'Sessiya va draft himoyasi tekshirilmoqda.'}</p><button onClick={lease.retry} disabled={lease.state==='waiting'}>Qayta tekshirish</button><button onClick={()=>navigate('/sales')}>Platformaga qaytish</button></section>}</main>;

}
function Workspace({user,store}){
 const {t,locale}=useLocale();
 const {confirm,guardNavigation}=useFeedback(),navigate=useNavigate(),catalog=useProCatalog(store.currentStoreId),settings=store.effectiveWorkspaceSettings;
 const canDiscount=user.appRole!=='CASHIER'||settings.pos.cashierDiscountAllowed===true,discountLimit=Math.max(0,Number(settings.pos.discountLimit??20)),creditAllowed=settings.pos.paymentMethods?.credit!==false;
 const primaryPaymentMethod=posPrimaryPaymentMethod(settings.pos.paymentMethods,creditAllowed,settings.pos.defaultPayment);
 const session=useProSession({user,store,catalog,canDiscount,discountLimit,creditAllowed});
 const openElsewhere=Object.values(store.activeShifts||{}).find(s=>s.status==='open'&&s.storeId!==store.currentStoreId&&String(s.cashierAccountId||s.cashierId)===String(user.id));
 const openElsewhereStore=store.stores.find(s=>s.id===openElsewhere?.storeId&&s.active!==false);
 const canVisitOpenShift=Boolean(openElsewhereStore)&&!['CASHIER','SALES','WAREHOUSE'].includes(user.appRole);
 const showOpenShift=()=>canVisitOpenShift&&guardNavigation(()=>{store.setSelectedStoreId(openElsewhere.storeId);navigate('/shifts')});
 const layoutKey=`zenix:pos-pro-layout:v1:${user.organizationId}:${user.id}`;
 const [layout,setLayout]=useState(()=>{try{return normalizedPosLayout(localStorage.getItem(layoutKey))}catch{return 'classic'}});
 const changeLayout=value=>{if(!['classic','touch','quick'].includes(value))return;setLayout(value);try{localStorage.setItem(layoutKey,value)}catch{session.setNotice('Layout tanlovi saqlanmadi. Qurilma xotirasini tekshiring.')}};
 const [browseCatalog,setBrowseCatalog]=useState(false);
 const [popularPending,setPopularPending]=useState(false),[popularError,setPopularError]=useState(''),[popularRetry,setPopularRetry]=useState(0);
 const [touchLineId,setTouchLineId]=useState(null);
 const touchLine=useMemo(()=>session.cart.find(p=>p.id===touchLineId)||session.cart.at(-1),[session.cart,touchLineId]);
 const [search,setSearch]=useState(''),[category,setCategory]=useState(''),[barcode,setBarcode]=useState(''),[online,setOnline]=useState(navigator.onLine),[clock,setClock]=useState(new Date());
 const [modal,setModal]=useState(''),[payment,setPayment]=useState(''),[kiosk,setKiosk]=useState(Boolean(document.fullscreenElement)),[camera,setCamera]=useState(false),[priceProduct,setPriceProduct]=useState(null),[scanPending,setScanPending]=useState(0);
 const [summary,setSummary]=useState(null),[summaryError,setSummaryError]=useState(''),[catalogMode,setCatalogMode]=useState('all'),[customerQuery,setCustomerQuery]=useState(''),[customers,setCustomers]=useState([]),[customerLoading,setCustomerLoading]=useState(false),[customerError,setCustomerError]=useState(''),[customerRetry,setCustomerRetry]=useState(0),[width,setWidth]=useState(String(settings.receipt.width||'80'));
 const deviceKey=`zenix:pos-pro-device:v1:${user.organizationId}:${user.id}:${store.currentStoreId}`;
 const [schemeText,setSchemeText]=useState(()=>{try{return localStorage.getItem(deviceKey)||'[]'}catch{return '[]'}}),[schemes,setSchemes]=useState(()=>{try{return validateWeightSchemes(JSON.parse(localStorage.getItem(deviceKey)||'[]'))}catch{return []}});
 const [configError,setConfigError]=useState(''),[openingCash,setOpeningCash]=useState(''),[shiftBusy,setShiftBusy]=useState(false),[shiftError,setShiftError]=useState(''),[trackingId,setTrackingId]=useState(null);
 const [autoPrintError,setAutoPrintError]=useState('');
 const [activeProductId,setActiveProductId]=useState(null),[barcodeFocused,setBarcodeFocused]=useState(false);
 const searchRef=useRef(null),barcodeRef=useRef(null),queue=useRef(Promise.resolve()),pendingScans=useRef(0),active=useRef(true),actions=useRef(null),lastSale=useRef(null),summaryRequest=useRef(false);
 const totals=useMemo(()=>cartTotals(session.promotions.lines,session.cartPct),[session.promotions.lines,session.cartPct]);
 const display=useCustomerDisplay({locale,business:settings.organization?.businessName||user.organizationName,branch:store.currentStore?.name,cart:session.promotions.lines,cartPct:session.cartPct,confirmedSale:session.receipt});
 const options=workspaceReceiptOptions(settings,{locale,width,business:settings.organization?.businessName||user.organizationName||'ZENIX POS',branch:store.currentStore?.name,cashier:user.name});
 useEffect(()=>{const changed=()=>setKiosk(Boolean(document.fullscreenElement));document.addEventListener('fullscreenchange',changed);return()=>document.removeEventListener('fullscreenchange',changed)},[]);
 useEffect(()=>{if(session.ready&&!modal&&!payment&&!camera&&!trackingId&&!session.receipt)barcodeRef.current?.focus()},[session.ready,modal,payment,camera,trackingId,session.receipt]);
 useUnsavedGuard(session.cart.length>0||Boolean(session.recovery)||Boolean(session.holdRecovery),'Joriy POS Pro chek drafti saqlanadi. Noma’lum to‘lov bo‘lsa, shu savdoni qayta tekshiring.');
 useEffect(()=>{active.current=true;const tick=setInterval(()=>setClock(new Date()),1000);const status=()=>setOnline(navigator.onLine);window.addEventListener('online',status);window.addEventListener('offline',status);return()=>{active.current=false;clearInterval(tick);window.removeEventListener('online',status);window.removeEventListener('offline',status)}},[]);
 useEffect(()=>{
  // Quick cashier mode never loads an idle product page: barcode lookup and
  // cart pinning use independent scoped catalog endpoints and still work.
  // A search, explicit catalog toggle, category or popular view opts in.
  if(catalogMode==='popular'||!posCatalogVisible({layout,search,category,catalogMode,browse:browseCatalog}))return;
  const timer=setTimeout(()=>{void catalog.search({...(search.trim()?{search:search.trim()}:{}),...(category?{category}:{})})},160);
  return()=>clearTimeout(timer);
 },[layout,search,category,catalogMode,browseCatalog,catalog.search]);
 const refreshSummary=async()=>{
  if(!navigator.onLine||document.hidden||summaryRequest.current)return;summaryRequest.current=true;
  try{const data=await api.get(`/api/sales/pos-pro/summary?${new URLSearchParams({storeId:store.currentStoreId,...(store.activeShift?{shiftId:store.activeShift.id}:{})})}`,{signal:AbortSignal.timeout(10000)});if(active.current){setSummary(data);setSummaryError('')}}
  catch(e){if(active.current)setSummaryError(e.status===404?'Live panel uchun Phase 2 backend kerak.':e.message)}finally{summaryRequest.current=false}
 };
 const refreshRef=useRef(refreshSummary);refreshRef.current=refreshSummary;
 useEffect(()=>{void refreshRef.current();const interval=setInterval(()=>void refreshRef.current(),60000);const visible=()=>{if(!document.hidden)void refreshRef.current()};window.addEventListener('online',visible);document.addEventListener('visibilitychange',visible);return()=>{clearInterval(interval);window.removeEventListener('online',visible);document.removeEventListener('visibilitychange',visible)}},[store.activeShift?.id]);
 useEffect(()=>{
  const sale=session.receipt;
  if(!sale||lastSale.current===sale)return;
  lastSale.current=sale;setAutoPrintError('');void refreshRef.current();
  // Fresh, locally acknowledged checkout only. Recovered or replayed receipts
  // stay available for manual print, rather than printing twice.
  if(session.freshReceipt===sale&&settings.pos.autoPrintReceipt===true)
   printReceipt(sale,options,error=>{if(active.current)setAutoPrintError(error?.message||'Avtomatik chek chop etilmadi. Qayta chop eting.')});
 },[session.receipt]);
 useEffect(()=>{setWidth(String(settings.receipt.width||'80'))},[settings.receipt.width]);
 useEffect(()=>{
  if(catalogMode!=='popular')return;
  const ids=[...new Set((summary?.popular||[]).map(row=>row?.product_id).filter(Boolean))].slice(0,40);
  if(!ids.length){setPopularError('');setPopularPending(false);return}
  let cancelled=false;
  setPopularError('');setPopularPending(true);
  // The existing scoped ID-resolution endpoint is authoritative. Do not
  // launch a parallel first-page catalog search just to show popular items.
  void catalog.resolve(ids).then(result=>{
   if(!cancelled&&result.missingIds?.length)
    setPopularError('Ayrim mashhur mahsulotlar joriy filialda mavjud emas.');
  }).catch(()=>{
   if(!cancelled)setPopularError('Mashhur mahsulotlarni yuklab bo‘lmadi. Qayta urining.');
  }).finally(()=>{if(!cancelled)setPopularPending(false)});
  return()=>{cancelled=true};
 },[catalogMode,summary?.popular,popularRetry,catalog.resolve]);
 useEffect(()=>{
  if(modal!=='customer')return;
  let current=true;
  const controller=new AbortController();
  setCustomers([]);setCustomerError('');setCustomerLoading(true);
  const t=setTimeout(()=>{
   api.get(`/api/customers?q=${encodeURIComponent(customerQuery)}&limit=12`,{signal:controller.signal})
    .then(data=>{if(current)setCustomers(data.items||[])})
    .catch(e=>{if(current){setCustomers([]);setCustomerError(e?.message||'Mijozlarni yuklab bo‘lmadi')}})
    .finally(()=>{if(current)setCustomerLoading(false)});
  },180);
  return()=>{current=false;clearTimeout(t);controller.abort()};
 },[modal,customerQuery,customerRetry]);
 const lookup=async(code)=>{
  try{return {product:await catalog.barcode(code),quantity:1}}
  catch(e){if(e.code!=='BARCODE_NOT_FOUND')throw e;
   const decoded=decodeWeightBarcode(code,schemes);if(!decoded)throw e;
   const product=await catalog.barcode(decoded.productCode),unit=String(product.unit||'').toLowerCase();
   const units={kg:['mass',1],g:['mass',.001],gr:['mass',.001],gramm:['mass',.001],l:['volume',1],litr:['volume',1],ml:['volume',.001]};
   const from=units[decoded.unit],to=units[unit];if(!to||from[0]!==to[0])throw Error('Tarozi va mahsulot birliklari mos emas');
   const raw=decoded.amount!==undefined?decoded.amount/Number(product.sellPrice):decoded.quantity*from[1]/to[1],quantity=Math.round(raw*1000)/1000;
   if(!Number.isFinite(quantity)||quantity<=0||Math.abs(raw-quantity)>0.0000001)throw Error('Yorliq miqdori mahsulotning 0.001 aniqligiga mos emas');
   return {product,quantity};
  }
 };
 const enqueue=(code,priceOnly=false)=>{
  code=String(code||'').trim();if(!code||(!priceOnly&&session.locked))return;
  pendingScans.current++;setScanPending(pendingScans.current);setBarcode('');
  queue.current=queue.current.then(async()=>{try{const found=await lookup(code);if(!active.current)return;if(priceOnly)setPriceProduct(found.product);else {actions.current.session.add(found.product,found.quantity);setTouchLineId(found.product.id)}}catch(e){if(active.current)session.setError(e.message)}finally{pendingScans.current--;if(active.current)setScanPending(pendingScans.current)}});
 };
 const openCustomer=()=>{setCustomerQuery('');setCustomers([]);setCustomerError('');setCustomerLoading(true);setModal('customer')};
 const openPayment=method=>{
  if(session.locked||pendingScans.current)return;
  if(!online){session.setError('Internet yo‘q: savdo yozilmaydi, draft saqlangan.');return}
  if(!store.activeShift){session.setError('Avval smena oching');return}
  if(!session.cart.length){session.setError('Chek bo‘sh');return}
  if(!session.promotions.ready){session.promotions.refresh();session.setError('Aksiya hisobi yangilanmoqda. Qayta urining.');return}
  if(settings.pos.paymentMethods?.[method]===false){session.setError('Ushbu to‘lov usuli filialda o‘chirilgan');return}
  if(method==='credit'&&!session.customerId){openCustomer();session.setError('Nasiya uchun mijoz tanlang');return}
  session.setError('');setPayment(method);
 };
 const openPrimaryPayment=()=>{if(primaryPaymentMethod)openPayment(primaryPaymentMethod)};
 const remove=async id=>{if(session.locked||pendingScans.current)return;const ok=await confirm({title:'Mahsulotni olib tashlash',message:'Mahsulot joriy chekdan olib tashlanadi.',confirmLabel:'Olib tashlash',tone:'danger'});if(ok)session.remove(id)};
 const clear=async()=>{if(session.locked||pendingScans.current||!session.cart.length)return;const ok=await confirm({title:'Chekni bekor qilish',message:'Joriy chek tozalanadi. Serverda savdo yaratilmaydi.',confirmLabel:'Chekni bekor qilish',tone:'danger'});if(ok)session.reset()};
 const holdCurrent=()=>{if(session.locked||pendingScans.current||!online||settings.pos.holdCartEnabled===false)return;void session.hold()};
 const holds=()=>{if(session.locked||pendingScans.current)return;setModal('holds');void session.loadHolds()};
 const printError=error=>{if(active.current)session.setError(error?.message||'Printer oynasini ochib bo‘lmadi')};
 const print=()=>{const sale=session.receipt||lastSale.current;if(sale)printReceipt(sale,options,printError);else session.setError('Avval server tasdiqlagan savdoni yakunlang')};
 actions.current={session,enqueue,openPayment,openPrimaryPayment,holdCurrent,holds,print,modal,payment};
 useEffect(()=>{
  const scanner=createHidScanner(code=>actions.current.enqueue(code));
  const shortcuts={F2:()=>searchRef.current?.focus(),F3:()=>barcodeRef.current?.focus(),F4:()=>{setPriceProduct(null);setModal('price')},F5:()=>actions.current.holdCurrent(),F6:()=>actions.current.holds(),F7:()=>actions.current.openPayment('cash'),F8:()=>actions.current.openPayment('card'),F9:()=>actions.current.openPayment('split'),F10:()=>actions.current.print(),F12:()=>actions.current.openPrimaryPayment()};
  const handle=e=>{
   const blocked=Boolean(document.querySelector('[role="dialog"],[aria-modal="true"]')),editable=Boolean(e.target.closest?.('input,textarea,select,[contenteditable="true"]'));
   if(blocked&&e.key==='F10'&&actions.current.session.receipt){e.preventDefault();if(!e.repeat)actions.current.print();return}
   if(e.key==='Escape'&&!blocked&&document.fullscreenElement){void document.exitFullscreen?.();return}
   if(e.key==='F5'&&(e.ctrlKey||e.metaKey||e.shiftKey||!actions.current.session.cart.length))return;
   const key=e.altKey&&/^\d$/.test(e.key)?`F${e.key==='0'?10:e.key}`:e.key;
   if(!blocked&&shortcuts[key]){e.preventDefault();e.stopPropagation();scanner.reset();if(!e.repeat)shortcuts[key]();return}
   if(scanner.key({key:e.key,timeStamp:e.timeStamp,repeat:e.repeat,ctrlKey:e.ctrlKey,altKey:e.altKey,metaKey:e.metaKey,blocked,editable}))e.preventDefault();
  };
  window.addEventListener('keydown',handle,true);return()=>window.removeEventListener('keydown',handle,true);
 },[kiosk]);
 const products=catalogMode==='popular'?(summary?.popular||[]).map(p=>catalog.view.products.find(v=>v.id===p.product_id)).filter(Boolean):catalog.view.results;
 const searchReady=!catalog.pending&&!catalog.error&&catalog.appliedQuery?.search===search.trim()&&catalog.appliedQuery?.category===category;
 const catalogVisible=posCatalogVisible({layout,search,category,catalogMode,browse:browseCatalog});
 const resultsToRender=posSearchResults({products,catalogMode,search,searchReady});
 const resultBusy=catalogMode==='popular'?popularPending:catalog.pending||Boolean(!searchReady&&!catalog.error);
 const chooseProduct=product=>{if(session.locked||catalogMode==='all'&&!searchReady)return;session.add(product);setTouchLineId(product.id);if(search.trim()){setSearch('');setActiveProductId(null);barcodeRef.current?.focus()}};
 const searchKey=event=>{
  if(!['Enter','ArrowDown','ArrowUp'].includes(event.key))return;
  event.preventDefault();if(event.repeat||!search.trim()||!searchReady||session.locked)return;
  const available=products.filter(p=>!p.archived&&p.quantity>0);
  if(event.key==='Enter'){const selected=selectSearchResult(available,search,activeProductId);if(selected)chooseProduct(selected);return}
  if(!available.length)return;
  const index=available.findIndex(p=>p.id===activeProductId),next=event.key==='ArrowDown'?(index+1)%available.length:(index<=0?available.length:index)-1;
  setActiveProductId(available[next].id);document.getElementById(`pp-product-${available[next].id}`)?.scrollIntoView({block:'nearest'});
 };
 const saveSchemes=()=>{try{const parsed=validateWeightSchemes(JSON.parse(schemeText));localStorage.setItem(deviceKey,JSON.stringify(parsed));setSchemes(parsed);setConfigError('');setModal('')}catch(e){setConfigError(e.message)}};
 const caps=hardwareCapabilities();
 return <div className={`pos-pro${layout==='touch'?' pp-touch':''}${layout==='quick'?' pp-quick':''}${kiosk?' pp-kiosk':''}`}>
  <WorkspaceHeader layout={layout} onLayout={changeLayout} store={store} user={user} disabled={session.locked||session.cart.length>0||scanPending>0} online={online} time={workspaceTime(clock,settings.organization)} fullscreen={kiosk} onFullscreen={async()=>{try{if(document.fullscreenElement)await document.exitFullscreen();else if(document.documentElement.requestFullscreen)await document.documentElement.requestFullscreen();else session.setError('Brauzer to‘liq ekran imkoniyatini bermadi. POS mustaqil oynada ishlaydi.')}catch{session.setError('To‘liq ekran ochilmadi. Brauzer ruxsatini tekshiring.')}}} onDevices={()=>setModal('hardware')} onReturn={()=>guardNavigation(()=>navigate('/sales'))}/>
  {!online&&<div className="pp-warning" role="status">Internet yo‘q. Faqat draft saqlanadi; savdo serverga yozilmaydi.</div>}
  {!store.activeShift&&<section className="pp-shift-gate" role="status"><div><strong>{openElsewhere?'Boshqa filialda smena ochiq':'Smena yopiq'}</strong><p>{openElsewhere?`${openElsewhereStore?.name||openElsewhere.storeName||'Boshqa filial'}dagi smenangiz ochiq. ${canVisitOpenShift?'Avval uni Kassa / Smena bo‘limida yakunlang.':'Administratorga murojaat qiling.'} Joriy savat draft sifatida saqlanadi.`:session.cart.length?'Draft — hali sotilmagan. Savat saqlangan; to‘lov uchun smena oching.':'Mahsulotlarni savatga qo‘shishingiz mumkin. To‘lov uchun smenani oching.'}</p></div><button disabled={!online||session.locked||scanPending>0||!store.hasPermission('moduleShifts')||Boolean(openElsewhere&&!canVisitOpenShift)} onClick={()=>{if(openElsewhere&&canVisitOpenShift){showOpenShift();return}setShiftError('');setModal('shift')}}>{openElsewhere&&canVisitOpenShift?'Ochiq smenaga o‘tish':'Smenani ochish'}</button><button disabled={shiftBusy} onClick={()=>store.reloadStore({silent:true})}>Holatni yangilash</button></section>}
  {session.error&&<div className="pp-error" role="alert">{session.error}<button aria-label="Xabarni yopish" onClick={()=>session.setError('')}>×</button></div>}
  {session.notice&&<div className="pp-warning" role="status">{session.notice}<button onClick={()=>session.setNotice('')}>Tushunarli</button></div>}
  {session.recovery&&<div className="pp-recovery"><strong>Oldingi savdo natijasi tekshirilishi kerak.</strong><button disabled={session.busy||!online} onClick={()=>session.recover()}>{t("pos.verifyResult")}</button><button disabled={session.busy||!online} onClick={()=>session.recover(true)}>Aynan shu savdoni qayta yuborish</button></div>}
  {session.holdRecovery&&<div className="pp-recovery">Hold natijasi noma’lum. Savat himoyalangan.<button disabled={session.busy||!online} onClick={()=>session.hold()}>Hold saqlashni qayta tekshirish</button></div>}
  <div className="pp-workspace">
   <section className="pp-catalog pp-panel" aria-label={t("pos.catalog")}><div className="pp-panel-head"><h2>{layout==='quick'?'Tezkor qidiruv':'Mahsulotlar'}</h2><span className="pp-scan-status" role="status" data-state={scanPending?'busy':barcodeFocused&&!session.locked?'ready':'idle'}>{scanPending?`${scanPending} skan kutilmoqda`:barcodeFocused&&!session.locked?'Barcode kiritishga tayyor':'F3 · Barcode maydoni'}</span></div><label className="pp-barcode-label" htmlFor="pp-barcode">Barcode · F3</label><form className="pp-barcode" onSubmit={e=>{e.preventDefault();enqueue(barcode)}}><input id="pp-barcode" ref={barcodeRef} onFocus={()=>setBarcodeFocused(true)} onBlur={()=>setBarcodeFocused(false)} disabled={session.locked} aria-label="Barcode" placeholder="Kod kiriting" value={barcode} onChange={e=>setBarcode(e.target.value)} autoComplete="off"/><button type="submit" disabled={session.locked} aria-label="Barcode qo‘shish"><FiArrowRight/></button><button type="button" aria-label="Kamera scanner" disabled={session.locked} onClick={()=>setCamera(true)}><FiCamera/></button></form><label className="pp-field"><span>Tezkor qidiruv · F2</span><div className="pp-search-control"><FiSearch/><input ref={searchRef} aria-label="POS Pro qidiruv" placeholder="Nomi yoki SKU" value={search} role="combobox" aria-autocomplete="list" aria-expanded={Boolean(search.trim()&&searchReady&&resultsToRender.length)} aria-controls="pp-catalog-results" aria-activedescendant={activeProductId&&searchReady?`pp-product-${activeProductId}`:undefined} aria-describedby="pp-search-help" onChange={e=>{setSearch(e.target.value);setActiveProductId(null);setCatalogMode('all')}} onKeyDown={searchKey}/></div></label><small id="pp-search-help">{catalogMode==='all'&&!searchReady?(catalog.error?'Qidiruvni qayta urining':'Natijalar tekshirilmoqda...'):'↑/↓ tanlash · Enter qo‘shish'}</small><div className="pp-catalog-tabs"><button aria-pressed={catalogMode==='all'&&catalogVisible} onClick={()=>{const closeQuick=layout==='quick'&&catalogMode==='all'&&catalogVisible;setCatalogMode('all');if(layout==='quick'){setBrowseCatalog(!closeQuick);setSearch('');setCategory('');setActiveProductId(null)}}}><FiGrid/>{layout==='quick'&&catalogMode==='all'&&catalogVisible?'Katalogni yopish':'Katalog'}</button><button aria-pressed={catalogMode==='popular'} onClick={()=>{setSearch('');setCategory('');setActiveProductId(null);setCatalogMode('popular')}}><FiZap/>Smenada ko‘p sotilgan</button></div><PremiumSelect aria-label={t("pos.category")} value={category} onChange={e=>{setCategory(e.target.value);setActiveProductId(null);setCatalogMode('all')}}><option value="">{t("pos.allCategories")}</option>{catalog.view.categories.map(c=><option key={c}>{c}</option>)}</PremiumSelect>
    {catalogMode==='all'&&catalog.error&&<div className="pp-error" role="alert">{catalog.error}<button onClick={()=>catalog.search({search,category})}>{t("common.retry")}</button></div>}
    {catalogMode==='popular'&&popularError&&<div className="pp-error" role="alert">{popularError}<button type="button" onClick={()=>setPopularRetry(value=>value+1)}>{t("common.retry")}</button></div>}
    {layout==='quick'&&!catalogVisible&&<div className="pp-quick-intro" role="status"><FiSearch/><strong>Mahsulotlarni qidiruv yoki skaner orqali qo‘shing</strong><p>Mahsulotlar katalogi yashirilgan. F2 — qidirish, F3 — barcode. Kerak bo‘lsa, “Katalog” tugmasini bosing.</p><button type="button" onClick={()=>searchRef.current?.focus()}><FiSearch/> {t("pos.searchProduct")}</button></div>}<div className="pp-products" hidden={!catalogVisible} id="pp-catalog-results" role="listbox" aria-label="Qidiruv natijalari" aria-busy={resultBusy}>{resultsToRender.map(p=><button key={p.id} id={`pp-product-${p.id}`} role="option" aria-selected={activeProductId===p.id} className="pp-product" disabled={session.locked||p.archived||p.quantity<=0||Boolean(catalogMode==='all'&&!searchReady)} onClick={()=>chooseProduct(p)}><strong>{p.name}</strong><b>{formatPrice(p.sellPrice)}<small className="pp-unit-price"> / {displayUnit(p.unit)}</small></b><small><span className={p.quantity<=0?'pp-stock-empty':p.quantity<3?'pp-stock-low':''}>{p.quantity>0&&p.quantity<3?'Kam qoldi · ':''}{formatStock(p.quantity,p.unit)}</span><span>{p.barcode||p.sku||'Barcode yo‘q'}</span></small></button>)}{!resultsToRender.length&&<div className="pp-empty" role="status">{catalogMode==='popular'?(popularPending?'Mashhur mahsulotlar yuklanmoqda…':popularError?'Ma’lumotni yangilash uchun qayta urining.':summaryError?'Smena statistikasi mavjud emas.':'Hozircha ushbu smenada ko‘p sotilgan mahsulotlar yo‘q.'):(resultBusy?'Natijalar tekshirilmoqda…':catalog.error?'Qidiruv amalga oshmadi.':'Mahsulot topilmadi')}</div>}</div><div className="pp-catalog-actions">{catalogVisible&&catalogMode==='all'&&catalog.view.hasMore&&<button aria-label="Yana 40 mahsulot" className="pp-load-more" disabled={catalog.pending} aria-busy={catalog.pending} onClick={()=>catalog.search({},true)}><span>{catalog.pending?'Mahsulotlar yuklanmoqda...':'Yana 40 mahsulot'}</span><FiArrowRight/></button>}<button onClick={()=>{setPriceProduct(null);setModal('price')}}>Narx tekshirish · F4</button></div>
   </section>
   <Cart touch={layout==='touch'} quick={layout==='quick'} total={totals.total} selectedId={touchLine?.id} onSelect={setTouchLineId} session={session} canDiscount={canDiscount} onRemove={remove} onTracking={setTrackingId} operatorRail={<div className="pp-cart-actions" role="group" aria-label="Kassir amallari"><button disabled={session.locked||!session.cart.length||scanPending>0||settings.pos.holdCartEnabled===false||!online} onClick={holdCurrent}><FiPause/>Hold · F5</button><button disabled={session.locked} onClick={holds}><FiFolder/>Cheklar · F6</button><button disabled={session.locked||!session.cart.length||scanPending>0} onClick={clear}><FiTrash2/>{t("common.cancel")}</button><button disabled={!lastSale.current&&!session.receipt} onClick={print}><FiPrinter/>Chek · F10</button></div>} onScan={()=>barcodeRef.current?.focus()} onSearch={()=>searchRef.current?.focus()} onCheckout={()=>document.getElementById('pp-payment-terminal')?.scrollIntoView({block:'start',behavior:'auto'})} shiftOpen={Boolean(store.activeShift)}/>
   {layout==='touch'&&<TouchConsole line={touchLine} cartPct={session.cartPct} locked={session.locked||scanPending>0||Boolean(payment||modal||camera||trackingId||session.receipt)} canDiscount={canDiscount} onQuantity={session.quantity} onDiscount={session.discount} onSearch={()=>searchRef.current?.focus()} onBarcode={()=>barcodeRef.current?.focus()}/>}
   <aside id="pp-payment-terminal" className="pp-terminal pp-panel" aria-label={t("pos.paymentTerminal")}><div className="pp-terminal-heading"><h2>{t("pos.paymentTerminal")}</h2><button className="pp-customer" disabled={session.locked} onClick={openCustomer}>{session.customer?`Mijoz: ${session.customer}`:'Mijoz tanlash'}</button></div><div className={`pp-total${totals.total>=1e9?' pp-total-long':''}`}><small>{t("pos.totalDue")}</small><strong data-testid="pos-pro-total">{formatPrice(totals.total)}</strong></div><div className="pp-terminal-body"><div className="pp-totals-row"><span>{t("pos.itemsTotal")}</span><b>{formatPrice(totals.subtotal)}</b></div><div className="pp-totals-row"><span>{t("receipt.discount")}</span><b>{formatDiscount(totals.discount)}</b></div><label className="pp-field"><span>Savat chegirmasi %</span><input aria-label={t("pos.cartDiscount")} type="number" min="0" max={discountLimit} disabled={session.locked||!canDiscount} value={session.cartPct} onChange={e=>session.discount(null,e.target.value)}/></label><p className="pp-payment-heading">{t("pos.selectPayment")}</p><div className="pp-payments">{Object.entries(paymentLabels).filter(([method])=>settings.pos.paymentMethods?.[method]!==false&&(method!=='credit'||creditAllowed)).map(([method,label])=><button key={method} className={`pp-pay-${method}`} aria-describedby="pp-checkout-status" aria-pressed={payment===method} disabled={session.locked||!session.cart.length||scanPending>0||!online||!store.activeShift} onClick={()=>openPayment(method)}><span className="pp-payment-label">{method==='cash'?<FiDollarSign/>:<FiCreditCard/>}{t("payment."+method)}</span>{({cash:'F7',card:'F8',split:'F9'})[method]&&<kbd>{({cash:'F7',card:'F8',split:'F9'})[method]}</kbd>}</button>)}</div></div><div className="pp-settlement"><button className="pp-checkout" aria-describedby="pp-checkout-status" disabled={!primaryPaymentMethod||session.locked||!session.cart.length||scanPending>0||!online||!store.activeShift} onClick={openPrimaryPayment}>{posPrimaryPaymentLabel(primaryPaymentMethod)} <kbd>F12</kbd></button><p id="pp-checkout-status" className="pp-checkout-reason" role="status">{!store.activeShift?'Avval smenani oching':!online?'Offline: faqat draft saqlanadi':session.recovery||session.holdRecovery?'Avval oldingi amal natijasini tekshiring':scanPending?'Barcode javobi kutilmoqda':session.locked?'Server tekshiruvi kutilmoqda':!session.cart.length?'Savatga mahsulot qo‘shing':!primaryPaymentMethod?'Barcha to‘lov usullari o‘chirilgan. Administratorga murojaat qiling.':'1. To‘lov usuli → 2. Tekshirish → 3. Tasdiqlash'}</p></div>
    <details className="pp-live"><summary>{t("pos.shiftSummary")}</summary>{summaryError?<p>{summaryError}<button onClick={refreshSummary}>{t("common.refresh")}</button></p>:summary?<><div><span>{t("nav.sales")}</span><b>{formatPrice(summary.total)}</b></div><div><span>{t("pos.receipts")}</span><b>{summary.count}</b></div><div><span>{t("payment.cash")}</span><b>{formatPrice(summary.cash)}</b></div><div><span>{t("payment.card")}</span><b>{formatPrice(summary.card)}</b></div>{summary.loyalty!==undefined&&<div><span>{t("payment.loyalty")}</span><b>{formatPrice(summary.loyalty)}</b></div>}{summary.recent?.map(s=><p key={s.id}>{s.sale_number} · {formatPrice(s.total)}</p>)}<small>Server ma’lumoti · har 60 soniyada</small></>:<p>{t("common.loading")}</p>}</details>
   </aside>
  </div>
  <footer className="pp-shortcuts"><span className="pp-input-note">Kiritish: klaviatura yoki HID</span><details><summary>Klaviatura yordami</summary><div className="pp-shortcut-grid">{[['F2','Qidiruv'],['F3','Barcode'],['F4','Narx tekshirish'],['F5','Hold'],['F6','Cheklar'],['F7','Naqd'],['F8','Karta'],['F9','Aralash'],['F10','Chek'],['F12',posPrimaryPaymentLabel(primaryPaymentMethod)],['Esc','Ortga / yopish'],['Ctrl+R','Yangilash']].map(([key,label])=><span key={key}><kbd>{key}</kbd>{label}</span>)}<small>Muqobil: ekrandagi tugmalar, Alt+2…9. F5 bo‘sh chekda brauzerni yangilaydi.</small></div></details></footer>
  {payment&&<Payment key={payment} method={payment} total={totals.total} storeId={store.currentStoreId} loyaltyEnabled={settings.loyalty?.redemption?.enabled===true} todayISO={workspaceDateISO(clock,settings.organization?.timezone||'Asia/Tashkent')} customerId={session.customerId} creditAllowed={creditAllowed} busy={session.busy} error={session.error} onClose={()=>{setPayment('');barcodeRef.current?.focus()}} onConfirm={async input=>{const success=await session.checkout(input);if(active.current&&(success||session.hasPendingCheckout())){setPayment('');if(!success)barcodeRef.current?.focus()}}}/>}
  <Modal open={modal==='shift'} onClose={()=>!shiftBusy&&setModal('')} title="Smena ochish" subtitle="Joriy filial kassasidagi boshlang‘ich naqd summani kiriting." footer={<button className="pro-btn primary" disabled={shiftBusy||!online||Boolean(openElsewhere)||openingCash===''||!Number.isFinite(Number(openingCash))||Number(openingCash)<0} onClick={async()=>{setShiftBusy(true);setShiftError('');try{const result=await store.commitShiftOpen({shift:{id:`PRO-SHIFT-${crypto.randomUUID()}`,storeId:store.currentStoreId,openingCash:Number(openingCash)}});if(result?.success){setModal('');setOpeningCash('')}else{setShiftError(result?.message||'Smena ochilmadi. Holatni yangilang.');await store.reloadStore({silent:true})}}catch(e){setShiftError(e.message)}finally{setShiftBusy(false)}}}>{shiftBusy?'Server tekshiruvi...':'Smenani ochish'}</button>}><label className="pp-field">Boshlang‘ich naqd<input aria-label="Boshlang‘ich naqd" type="number" min="0" value={openingCash} disabled={shiftBusy} onChange={e=>setOpeningCash(e.target.value)}/></label>{shiftError&&<p role="alert" className="pp-error">{shiftError}</p>}</Modal>
  {trackingId&&session.cart.some(p=>p.id===trackingId)&&<Tracking key={trackingId} line={session.cart.find(p=>p.id===trackingId)} storeId={store.currentStoreId} onSave={selection=>session.tracking(trackingId,selection)} onClose={()=>setTrackingId(null)}/>}
  <Modal open={modal==='holds'} onClose={()=>!session.busy&&setModal('')} title="Kutayotgan cheklar"><div className="pp-holds">{session.held.length?session.held.map(h=><button disabled={session.locked} key={h.id} onClick={async()=>{if(await session.resume(h))setModal('')}}><strong>{h.name}</strong><span>{h.cart.length} qator · {formatPrice(h.total)}</span><small>{h.customer}</small></button>):<p>Hold cheklari yo‘q.</p>}</div></Modal>
  <Modal open={modal==='price'} onClose={()=>setModal('')} title={t("pos.priceCheck")}><form className="pp-barcode" onSubmit={e=>{e.preventDefault();enqueue(barcode,true)}}><input aria-label="Narx uchun barcode" placeholder="Barcode kiriting va Enter" value={barcode} onChange={e=>setBarcode(e.target.value)}/><button>{t("pos.check")}</button></form>{priceProduct&&<div className="pp-price-check"><h3>{priceProduct.name}</h3><strong>{formatPrice(priceProduct.sellPrice)} / {priceProduct.unit}</strong><p>Qoldiq: {priceProduct.quantity} {priceProduct.unit}</p></div>}</Modal>
  <Modal open={modal==='customer'} onClose={()=>setModal('')} title={t("pos.chooseCustomer")}><label className="pp-field">{t("pos.nameOrPhone")}<input aria-label="Mijoz ismi yoki telefoni" value={customerQuery} onChange={e=>{setCustomers([]);setCustomerLoading(true);setCustomerError('');setCustomerQuery(e.target.value)}}/></label>{customerLoading&&<p role="status">Mijozlar qidirilmoqda...</p>}{customerError&&<div className="pp-error" role="alert">{customerError} <button type="button" onClick={()=>setCustomerRetry(n=>n+1)}>{t("common.retry")}</button></div>}{!customerLoading&&!customerError&&!customers.length&&<p role="status">{t("pos.customerNotFound")}</p>}<div className="pp-holds"><button onClick={()=>{session.setCustomer('');session.setCustomerId('');setModal('')}}>{t("pos.noCustomer")}</button>{!customerLoading&&!customerError&&customers.map(c=><button key={c.id} onClick={()=>{session.setCustomer(c.name);session.setCustomerId(c.id);setModal('')}}><strong>{c.name}</strong><small>{c.phone}</small></button>)}</div></Modal>
  <Modal open={modal==='hardware'} onClose={()=>setModal('')} title={t("pos.devicesReceipt")}><div className="pp-hardware"><p>Klaviatura / HID kiritishi mavjud. Fizik scanner tekshirilmagan; ulanish holati brauzer orqali aniqlanmaydi. Scanner Enter suffix yuborishi kerak.</p><label className="pp-field">{t("pos.receiptWidth")}<PremiumSelect value={width} onChange={e=>setWidth(e.target.value)}><option value="58">58 mm</option><option value="80">80 mm</option></PremiumSelect></label><p>Brauzer orqali chop etish mavjud. Printer dialogida mos qog‘ozni tanlang.</p><p>Web Serial API: {caps.serialAPI?'brauzerda mavjud':'mavjud emas'}. WebUSB API: {caps.usbAPI?'mavjud':'mavjud emas'}.</p><button disabled>Elektron tarozi — qurilma adapteri ulanmagan</button><button disabled>ESC/POS / kassa tortmasi — bridge ulanmagan</button><p>Bank terminali: qo‘lda tasdiqlash. Fiskal provider ulanmagan. Soxta QR yaratilmaydi.</p><button disabled={!store.hasPermission('settingsWrite')} onClick={()=>{setConfigError('');setModal('scale')}}>Tarozi barcode sxemasi</button><section><h3>Mijoz uchun ikkinchi ekran</h3><p>Joriy savat va jami summani alohida brauzer oynasida ko‘rsating. Oynani ikkinchi monitorga olib o‘ting. Mijoz va kassir shaxsiy ma’lumotlari ko‘rsatilmaydi.</p><button type="button" onClick={display.openDisplay}>{display.open?"Mijoz ekraniga o‘tish":"Mijoz ekranini ochish"}</button>{display.open&&<button type="button" onClick={display.closeDisplay}>Mijoz ekranini yopish</button>}{display.error&&<p role="alert">{display.error}</p>}</section><DeviceReadiness online={online} capabilities={caps}/></div></Modal>
  <Modal open={modal==='scale'} onClose={()=>setModal('hardware')} title="Tarozi yorlig‘i dekoderi" subtitle="Faqat qurilmangizga mos aniq sxemani kiriting. [] — o‘chirilgan." footer={<button className="pro-btn primary" onClick={saveSchemes}>Tekshirish va saqlash</button>}><p>Mahsulot kodi katalogdagi aniq barcode bilan teng bo‘lishi kerak. EAN-13 checksum majburiy. Oddiy barcode avval tekshiriladi.</p><pre>{'[ { "prefix":"21", "productStart":2, "productLength":5, "valueStart":7, "valueLength":5, "divisor":1000, "unit":"kg", "encoding":"weight" } ]'}</pre><textarea aria-label="Tarozi sxemasi JSON" rows={8} value={schemeText} onChange={e=>setSchemeText(e.target.value)}/>{configError&&<p role="alert">{configError}</p>}</Modal>
  <BarcodeScannerModal open={camera} onClose={()=>setCamera(false)} onDetected={code=>{setCamera(false);enqueue(code)}}/>
  <Receipt sale={session.receipt} autoPrintError={autoPrintError} options={options} onClose={()=>{session.setReceipt(null);barcodeRef.current?.focus()}} onPrintError={printError}/>
 </div>;
}
