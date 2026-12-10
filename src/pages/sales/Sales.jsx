import {useLocale} from "../../i18n/LocaleContext";
import {refundAttemptKey,prepareRefundReference,settleRefund} from "../../utils/refundAttempt";
import {lineAmount,sumMoney,remainingPayment} from "../../utils/posMoney";
import {createPosCatalogSearch,searchPosCatalog} from "../../utils/posCatalogSearch";
import TodaySales from "./TodaySales";
import {usePromotionQuotes,quoteCart} from "../posPro/usePromotionQuotes";
import {promotionSignature} from "../posPro/promotionQuotes";
import {useLoyaltyQuote,getLoyaltyQuote} from "../posPro/useLoyaltyQuote";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  FiClock, FiCreditCard, FiDollarSign, FiMinus, FiPackage, FiPause, FiPercent,
  FiPlus, FiPrinter, FiRefreshCw, FiSearch, FiShoppingBag, FiShoppingCart,
  FiTrash2, FiUser, FiLayers, FiCamera,
} from "react-icons/fi";
import { Link } from "react-router-dom";
import { useAuth } from "../../context/AuthContext";
import { useStore } from "../../context/StoreContext";
import { ROLES } from "../../config/roles";
import { formatPrice } from "../../utils/formatPrice";
import { StatusBadge, PremiumSelect, PremiumDateInput } from "../../components/Ui";
import { workspaceDateISO, workspaceBusinessDateISO, formatWorkspaceDate, workspaceTime } from "../../utils/workspaceDate";
import {isAcceptableCreditDueDate} from "../../utils/creditDueDate";
import { saleNetPaymentBreakdown, saleNetRevenue } from "../../utils/reporting";
import { applyReturnToSale, getRefundAllocation, getRefundCashAdjustment, RETURN_REASONS } from "../../utils/returns";
import { allocateTrackedStock, restoreTrackedStock } from "../../utils/stockTracking";
import Modal from "../../components/Modal";
import BarcodeScannerModal from "../../components/BarcodeScannerModal";
import { useFeedback } from "../../context/FeedbackContext";
import { api } from "../../services/apiClient";
import {posDraftKey,readPosDraft,savePosDraft,clearPosDraft,persistedCartIntent} from "../../utils/posDraft";
import {attemptKey,readAttempt,settleAttempt,withAttemptLock,isConfirmedSale} from '../../utils/checkoutAttempt';
import {reconcilePersistedCart,cartReconciliationMessage,productPackaging,selectedPackaging} from "../../utils/posCartReconciliation";
import {receiptHtml,printReceipt,workspaceReceiptOptions} from "../posPro/receiptFormat";
import "./sales.scss";

const payLabels = { cash:"Naqd", card:"Karta", transfer:"O‘tkazma", split:"Aralash", credit:"Nasiya" };
function Sales(){
  const {t,locale}=useLocale();
  const {currentUser}=useAuth();
  const {undo,confirm}=useFeedback();
  const {
    inventory,dailySales,salesHistory,returns,reloadStore,remoteCatalog,
    activeShift,effectiveWorkspaceSettings:workspaceSettings,addActivityLog,currentStore,currentStoreId,workspaceReady,getStoreStock,getStoreProduct,loadSaleHolds,createSaleHold,deleteSaleHold,commitSaleTransaction,commitReturnTransaction,commitBusinessDay,hasPermission,
  }=useStore();
  const [search,setSearch]=useState("");
  const [barcodePending,setBarcodePending]=useState(0);
  const scanQueueRef=useRef(Promise.resolve());
  const [mobilePane,setMobilePane]=useState("catalog");
  const [category,setCategory]=useState("all");
  const [cart,setCart]=useState([]);
  const [payment,setPayment]=useState(workspaceSettings.pos.defaultPayment||"cash");
  const [cashTenderedInput,setCashTendered]=useState("");
  const [splitCard,setSplitCard]=useState("");
  const [splitTransfer,setSplitTransfer]=useState("");
  const [splitCashTendered,setSplitCashTendered]=useState("");
  const [customer,setCustomer]=useState("");
  const [customerId,setCustomerId]=useState("");
  const [customerOptions,setCustomerOptions]=useState([]);
  const [customerPickerOpen,setCustomerPickerOpen]=useState(false);
  const [quickCustomerOpen,setQuickCustomerOpen]=useState(false);
  const [quickCustomer,setQuickCustomer]=useState({name:"",phone:""});
  const [quickCustomerSaving,setQuickCustomerSaving]=useState(false);
  const [quickCustomerError,setQuickCustomerError]=useState("");
  const [creditPaid,setCreditPaid]=useState("");
  const [creditDueDate,setCreditDueDate]=useState("");
  const [note,setNote]=useState("");
  const [held,setHeld]=useState([]);
  const [heldModal,setHeldModal]=useState(false);
  const [holdToolsOpen,setHoldToolsOpen]=useState(false);
  const [todaySalesOpen,setTodaySalesOpen]=useState(false);
  const [scannerOpen,setScannerOpen]=useState(false);
  const [closeDayModal,setCloseDayModal]=useState(false);
  const [holdName,setHoldName]=useState("");
  const [receipt,setReceipt]=useState(null);
  const [receiptPrintError,setReceiptPrintError]=useState("");
  const [processing,setProcessing]=useState(false);
  const [returnProcessing,setReturnProcessing]=useState(false);
  const returnLookupBusyRef=useRef(false),returnIntentRef=useRef('');
  const [productLimit,setProductLimit]=useState(40);

  const [saleConfirmOpen,setSaleConfirmOpen]=useState(false);
  const [error,setError]=useState("");
  const [reconciliationNotice,setReconciliationNotice]=useState("");
  const [holdRestoring,setHoldRestoring]=useState(false);
  const [discountItem,setDiscountItem]=useState(null);
  const [discount,setDiscount]=useState("");
  const [cartDiscountModal,setCartDiscountModal]=useState(false);
  const [cartDiscountInput,setCartDiscountInput]=useState("0");
  const [cartDiscountPct,setCartDiscountPct]=useState(0);
  const [returnSale,setReturnSale]=useState(null);
  const [returnItem,setReturnItem]=useState(null);
  const [returnQty,setReturnQty]=useState(1);
  const [returnReason,setReturnReason]=useState("");
  const [refundMethod,setRefundMethod]=useState("original");
  const [returnError,setReturnError]=useState("");
  const [businessTick,setBusinessTick]=useState(Date.now());
  const searchRef=useRef(null);
  const checkoutRef=useRef(null);
  const scannerBufferRef=useRef("");
  const scannerLastKeyRef=useRef(0);
  const scannerResetRef=useRef(null);
  const holdCartActionRef=useRef(null);
  const holdCartEnabledRef=useRef(false);
  const draftKey=useMemo(()=>currentUser?.organizationId&&currentUser?.id&&currentStoreId?posDraftKey(currentUser.organizationId,currentUser.id,currentStoreId):null,[currentUser?.organizationId,currentUser?.id,currentStoreId]);
  returnIntentRef.current=JSON.stringify([draftKey,returnSale?.id,returnItem?.id,returnItem?.productId,returnQty,returnReason,refundMethod]);
  const [restoredDraftKey,setRestoredDraftKey]=useState(null);
  const checkoutReferenceRef=useRef(null);
  const saleBusyRef=useRef(false);
  const checkoutKey=useMemo(()=>attemptKey(currentUser?.organizationId,currentStoreId,currentUser?.id,'sale'),[currentUser?.organizationId,currentStoreId,currentUser?.id]);
  const [recoveryPacket,setRecoveryPacket]=useState(null);
  const finishCheckout=(sale,key=checkoutKey,scopeDraft=draftKey)=>{
    // A late response must never clear the newly selected cashier/branch draft.
    clearPosDraft(window.localStorage,scopeDraft);
    window.localStorage.setItem(`${key}:confirmed`,String(sale.clientReference||checkoutReferenceRef.current||sale.id));
    settleAttempt(window.localStorage,key,'confirmed');
    if(restoreContextRef.current?.draftKey!==scopeDraft)return;
    setRecoveryPacket(null);checkoutReferenceRef.current=null;
    setReceiptPrintError('');setReceipt(sale);loyalty.setPoints('');setCart([]);setReconciliationNotice('');setCashTendered('');setSplitCard('');setSplitTransfer('');setSplitCashTendered('');setCustomer('');setCustomerId('');setCreditPaid('');setCreditDueDate('');setNote('');setCartDiscountPct(0);setCartDiscountInput('0');setMobilePane('catalog');setProcessing(false);
    reloadStore({silent:true});
    return true;
  };
  const recoverCheckout=async(retry=false)=>{
    if(saleBusyRef.current)return;
    const key=checkoutKey,scopeDraft=draftKey;const packet=readAttempt(window.localStorage,key);
    if(!packet){setRecoveryPacket(null);return}
    saleBusyRef.current=true;setProcessing(true);setError('');
    try{await withAttemptLock(key,async()=>{
      // A different tab may have acknowledged this same sale while waiting for the lock.
      if(!readAttempt(window.localStorage,key)){if(restoreContextRef.current?.draftKey===scopeDraft){setRecoveryPacket(null);setCart([]);reloadStore({silent:true})}return}
      const found=await api.get(`/api/sales/reconciliation?storeId=${encodeURIComponent(packet.payload.storeId)}&clientReference=${encodeURIComponent(packet.clientReference)}`);
      let result=found.state==='confirmed'&&isConfirmedSale(found.sale)?{success:true,sale:{...packet.payload,id:found.sale.id,saleNumber:found.sale.sale_number,createdAt:found.sale.created_at}}:null;
      if(!result&&retry)result=await commitSaleTransaction({sale:packet.payload,storeId:packet.payload.storeId,lockHeld:true});
      if(result?.success)finishCheckout({...result.sale,clientReference:packet.clientReference},key,scopeDraft);
      else if(result?.state==='rejected'){setRecoveryPacket(null);setError(result.message);setRestoredDraftKey(null)}
      else{settleAttempt(window.localStorage,key,'unknown');setError('Tolov natijasi hali nomalum. Savat saqlangan; shu savdoni tekshiring yoki qayta urining.')}
    })}catch{setError('Aloqa tiklangach savdo natijasini tekshiring. Savat saqlangan.')}
    finally{saleBusyRef.current=false;setProcessing(false)}
  };
  const canDiscount=currentUser?.appRole!==ROLES.CASHIER||Boolean(workspaceSettings.pos.cashierDiscountAllowed);
  const discountLimit=Math.max(0,Number(workspaceSettings.pos.discountLimit||0));
  const restoreReady=Boolean(workspaceReady&&draftKey&&currentStore?.id===currentStoreId);
  const productById=useMemo(()=>new Map(inventory.map((item)=>[String(item.id),item])),[inventory]);
  const reconcileRestore=useCallback((saved,resolved=[])=>{
    const products=resolved.length?new Map([...productById,...resolved.map(p=>[String(p.id),p])]):productById;
    const result=reconcilePersistedCart({lines:saved?.cart,products,storeId:currentStoreId,discountAllowed:canDiscount,discountLimit});
    const allowedCartDiscount=result.lines.length?Math.max(0,Math.min(discountLimit,...result.lines.map(line=>{
      const itemPct=Number(line.discountPercent||0);
      return itemPct>=100?0:Math.max(0,((discountLimit-itemPct)/(100-itemPct))*100);
    }))):discountLimit;
    const requestedDiscount=Math.max(0,Number(saved?.cartDiscountPct||0));
    const restoredDiscount=canDiscount?Math.min(requestedDiscount,allowedCartDiscount):0;
    if(requestedDiscount!==restoredDiscount)result.changes.push({type:"discount_changed",name:"Savat",previousDiscount:requestedDiscount,currentDiscount:restoredDiscount});
    return {...result,cartDiscountPct:restoredDiscount};
  },[productById,currentStoreId,canDiscount,discountLimit]);
  // An awaited server DELETE may outlive a branch change or catalog refresh.
  const restoreContextRef=useRef(null);
  restoreContextRef.current={draftKey,restoreReady,reconcileRestore,cart};
  const holdRestorePendingRef=useRef(false);
  const reconciledCatalogRef=useRef(null);
  const checkoutReviewRequiredRef=useRef(false);
  const localHoldsKey=draftKey?`${draftKey}:holds`:null;
  const readLocalHolds=()=>{try{const value=JSON.parse(window.localStorage.getItem(localHoldsKey)||"[]");return Array.isArray(value)?value.filter(h=>String(h.id).startsWith("local-")).slice(0,50):[]}catch{return []}};
  const saveLocalHolds=(list)=>{
    try{
      if(!localHoldsKey)return false;
      window.localStorage.setItem(localHoldsKey,JSON.stringify(list.map(hold=>({...hold,cart:persistedCartIntent(hold.cart)}))));
      return true;
    }catch{return false}
  };
  const draftReady=restoreReady&&restoredDraftKey===draftKey;
  useEffect(()=>{
    if(!restoreReady||restoredDraftKey===draftKey)return;
    const pending=readAttempt(window.localStorage,checkoutKey);
    if(pending){checkoutReferenceRef.current=pending.clientReference;setRecoveryPacket(pending);setRestoredDraftKey(draftKey);recoverCheckout();return}
    setRecoveryPacket(null);
    const draft=readPosDraft(window.localStorage,draftKey);
    checkoutReferenceRef.current=draft?.checkoutReference||`POS-${crypto.randomUUID()}`;
    const restored=reconcileRestore(draft);
    reconciledCatalogRef.current=reconcileRestore;checkoutReviewRequiredRef.current=false;
    setCart(restored.lines);setReconciliationNotice(cartReconciliationMessage(restored.changes));
    setCustomer(draft?.customer||"");setCustomerId(draft?.customerId||"");setNote(draft?.note||"");
    setSplitCard(draft?.splitCard||"");setSplitTransfer(draft?.splitTransfer||"");setSplitCashTendered(draft?.splitCashTendered||"");setPayment(draft?.payment||workspaceSettings.pos.defaultPayment||"cash");setCashTendered(draft?.cashTendered||"");
    setCartDiscountPct(restored.cartDiscountPct);setCartDiscountInput(String(restored.cartDiscountPct));setCreditDueDate(draft?.creditDueDate||"");setCreditPaid(draft?.creditPaid||"");
    setRestoredDraftKey(draftKey);
  },[restoreReady,draftKey,restoredDraftKey,reconcileRestore,workspaceSettings.pos.defaultPayment,checkoutKey]);
  useEffect(()=>{
    if(!draftReady||holdRestoring||recoveryPacket||reconciledCatalogRef.current===reconcileRestore)return;
    reconciledCatalogRef.current=reconcileRestore;
    const current=reconcileRestore({cart,cartDiscountPct});
    if(JSON.stringify(current.lines)===JSON.stringify(cart)&&current.cartDiscountPct===cartDiscountPct)return;
    setCart(current.lines);setCartDiscountPct(current.cartDiscountPct);setCartDiscountInput(String(current.cartDiscountPct));
    const meaningful=current.changes.length||current.lines.some((line,index)=>line.quantity!==cart[index]?.quantity||JSON.stringify(line.tracking)!==JSON.stringify(cart[index]?.tracking));
    if(meaningful){
      checkoutReviewRequiredRef.current=true;
      setReconciliationNotice(cartReconciliationMessage(current.changes.length?current.changes:[{type:"product_updated",name:"Savat"}]));
      setSaleConfirmOpen(false);
    }
  },[draftReady,holdRestoring,recoveryPacket,reconcileRestore,cart,cartDiscountPct]);
  useEffect(()=>{
    if(!draftKey||!draftReady||holdRestoring||recoveryPacket)return;
    // Debounce keystrokes, but always flush a draft at pagehide before tab close.
    const persist=()=>{if(cart.length)savePosDraft(window.localStorage,draftKey,{cart,customer,customerId,note,payment,cashTendered:cashTenderedInput,cartDiscountPct,creditDueDate,creditPaid,splitCard,splitTransfer,splitCashTendered,checkoutReference:checkoutReferenceRef.current});else clearPosDraft(window.localStorage,draftKey)};
    const timeout=setTimeout(persist,180);
    window.addEventListener("pagehide",persist);
    return()=>{clearTimeout(timeout);if(checkoutReferenceRef.current)persist();window.removeEventListener("pagehide",persist)};
  },[draftKey,draftReady,holdRestoring,recoveryPacket,cart,customer,customerId,note,payment,cashTenderedInput,cartDiscountPct,creditDueDate,creditPaid,splitCard,splitTransfer,splitCashTendered]);
  useEffect(()=>{
    const changed=event=>{if(event.key!==checkoutKey)return;const packet=readAttempt(window.localStorage,checkoutKey);setRecoveryPacket(packet);if(packet)checkoutReferenceRef.current=packet.clientReference;if(!packet&&window.localStorage.getItem(`${checkoutKey}:confirmed`)===checkoutReferenceRef.current){clearPosDraft(window.localStorage,draftKey);setCart([]);checkoutReferenceRef.current=null;reloadStore({silent:true})}};
    const online=()=>{if(readAttempt(window.localStorage,checkoutKey))recoverCheckout()};
    window.addEventListener('storage',changed);window.addEventListener('online',online);
    return()=>{window.removeEventListener('storage',changed);window.removeEventListener('online',online)};
  },[checkoutKey,draftKey,reloadStore]);


  useEffect(()=>{
    let active=true;
    // During workspace hydration currentStoreId can still be the old local
    // placeholder "dokon-1". The API only accepts a real DB store UUID.
    if(!workspaceReady||!currentStoreId||!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(currentStoreId)){
      setHeld([]);return()=>{active=false};
    }
    void loadSaleHolds(currentStoreId).then((result)=>{if(active)setHeld([...(result?.success?result.holds||[]:[]),...readLocalHolds()])});
    return()=>{active=false};
  },[workspaceReady,currentStoreId,currentUser?.id,loadSaleHolds]);


  const paymentMethods={cash:true,card:true,transfer:true,split:true,...(workspaceSettings.pos.paymentMethods||{})};
  const enabledPaymentTypes=["cash","card","transfer","split","credit"].filter(type=>type==="credit"||paymentMethods[type]!==false);
  useEffect(()=>{
    if(!enabledPaymentTypes.includes(payment))setPayment(enabledPaymentTypes[0]||"cash");
  },[payment,enabledPaymentTypes.join("|")]);
  useEffect(()=>{
    if(!customerPickerOpen){setCustomerOptions([]);return undefined}
    let active=true;const query=customer.trim();
    setCustomerOptions([]);
    const timer=setTimeout(()=>{api.get(`/api/customers?q=${encodeURIComponent(query)}&limit=12`).then(data=>{if(active)setCustomerOptions(data.items||[])}).catch(()=>{if(active)setCustomerOptions([])})},query?160:0);
    return()=>{active=false;clearTimeout(timer)};
  },[customer,customerPickerOpen]);
  const selectCustomer=(item)=>{setCustomerId(item.id);setCustomer(item.name);setCustomerOptions([]);setCustomerPickerOpen(false)};
  const createQuickCustomer=async()=>{const name=quickCustomer.name.trim(),phone=quickCustomer.phone.trim();if(name.length<2||phone.length<5){setQuickCustomerError("Ism va telefonni to‘liq kiriting.");return}setQuickCustomerSaving(true);setQuickCustomerError("");try{const data=await api.post("/api/customers",{name,phone});selectCustomer(data.customer);setQuickCustomer({name:"",phone:""});setQuickCustomerOpen(false)}catch(error){setQuickCustomerError(error?.message||"Mijozni saqlab bo‘lmadi")}finally{setQuickCustomerSaving(false)}};
  useEffect(()=>{
    if(!activeShift)return undefined;
    setBusinessTick(Date.now());
    const timer=setInterval(()=>setBusinessTick(Date.now()),30000);
    return()=>clearInterval(timer);
  },[activeShift?.id]);

  const categories=useMemo(()=>remoteCatalog?.categories||[...new Set(inventory.filter(p=>!p.archived).map(p=>p.category).filter(Boolean))],[inventory,remoteCatalog?.categories]);
  const catalogSearch=useMemo(()=>createPosCatalogSearch(inventory),[inventory]);
  const filteredProducts=useMemo(()=>remoteCatalog?.results||searchPosCatalog(catalogSearch,search,category),[remoteCatalog?.results,catalogSearch,category,search]);
  const productByBarcode=useMemo(()=>{const map=new Map();for(const item of inventory){const code=String(item.barcode||"").trim();if(code&&!item.archived)map.set(code,item)}return map},[inventory]);
  const products=useMemo(()=>filteredProducts.slice(0,productLimit),[filteredProducts,productLimit]);
  const remoteSearch=remoteCatalog?.search,remotePin=remoteCatalog?.pin,remoteInvalidate=remoteCatalog?.invalidateSearch;
  const firstRemoteSearch=useRef(true);
  useEffect(()=>{
    if(!remoteSearch)return;
    if(firstRemoteSearch.current){firstRemoteSearch.current=false;return;}
    remoteInvalidate();
    const timer=setTimeout(()=>{setProductLimit(40);void remoteSearch({search,category:category==='all'?'':category})},60);
    return()=>clearTimeout(timer);
  },[search,category,remoteSearch,remoteInvalidate]);
  useEffect(()=>{remotePin?.(cart.map(p=>p.id))},[cart,remotePin]);
  useEffect(()=>setProductLimit(40),[category,search]);
  const topProducts=useMemo(()=>inventory.filter(p=>!p.archived&&p.quantity>0).slice(0,5),[inventory]);
  const canReturn=hasPermission("returns",currentUser?.appRole);
  const canCloseBusinessDay=hasPermission("closeBusinessDay",currentUser?.appRole);
  const blockNegative=workspaceSettings.pos.blockNegativeStock!==false;
  const organizationSettings=workspaceSettings.organization||{};
  const businessDay=workspaceSettings.businessDay||{};
  const maxShiftHours=Math.max(1,Number(businessDay.maxShiftHours||12));
  const activeShiftDuration=activeShift?.openedAtISO?Math.max(0,businessTick-new Date(activeShift.openedAtISO).getTime()):0;
  const longShift=Boolean(activeShift&&activeShiftDuration>=maxShiftHours*3600000);
  const businessClose=businessDay.closeTime||"23:59";
  const warnBeforeClose=Math.max(0,Number(businessDay.warnBeforeCloseMinutes||0));
  const toClockMinutes=(value)=>{const [hours,minutes]=String(value||"00:00").split(":").map(Number);return Math.max(0,Math.min(1439,(hours||0)*60+(minutes||0)))};
  const localClock=workspaceTime(new Date(businessTick),organizationSettings).slice(0,5);
  const minutesUntilClose=(toClockMinutes(businessClose)-toClockMinutes(localClock)+1440)%1440;
  const closeWarning=Boolean(activeShift&&warnBeforeClose>0&&minutesUntilClose<=warnBeforeClose);
  const receiptCopies=Math.max(1,Math.min(3,Number(workspaceSettings.receipt?.copies||1)));
  const receiptOptionsFor=sale=>workspaceReceiptOptions(workspaceSettings,{locale,branch:sale?.store||currentStore?.name||'',cashier:sale?.sellerName||currentUser?.name||'',copies:receiptCopies});
  const printConfirmedReceipt=sale=>{setReceiptPrintError('');printReceipt(sale,receiptOptionsFor(sale),error=>setReceiptPrintError(error?.message||'Chek chop etilmadi. Qayta urining.'))};
  const formatInputMoney=(value)=>value===""?"":new Intl.NumberFormat("uz-UZ",{maximumFractionDigits:0}).format(Math.max(0,Number(value||0)));
  const moneyDigits=(value)=>String(value||"").replace(/[^0-9]/g,"");
  const effectiveDiscount=(itemPct,cartPct)=>100-(100-Number(itemPct||0))*(100-Number(cartPct||0))/100;
  const maxCartDiscountAllowed=cart.length?Math.max(0,Math.min(discountLimit,...cart.map(item=>{const itemPct=Math.max(0,Number(item.discountPercent||0));if(itemPct>=100)return 0;return Math.max(0,((discountLimit-itemPct)/(100-itemPct))*100)}))):discountLimit;
  const maxItemDiscountAllowed=cartDiscountPct>=100?0:Math.max(0,((discountLimit-cartDiscountPct)/(100-cartDiscountPct))*100);
  const packFactor=useCallback(item=>Number(selectedPackaging(item,item.packUnit)?.factor||1),[]);
  const getBaseUnitPrice=(item)=>{const pack=selectedPackaging(item,item.packUnit);return pack?Number(pack.salePrice)/Number(pack.factor):Math.max(0,Number(item.sellPrice||item.price||0))};
  const getItemUnitPrice=(item)=>getBaseUnitPrice(item)*(1-Number(item.discountPercent||0)/100);
  const getFinalUnitPrice=(item)=>getItemUnitPrice(item)*(1-cartDiscountPct/100);
  const cartLineAmount=(item,discount=0)=>{const pack=selectedPackaging(item,item.packUnit);return pack?lineAmount(item.cartQty/Number(pack.factor),Number(pack.salePrice),discount):lineAmount(item.cartQty,getBaseUnitPrice(item),discount)};
  const promotionsEnabled=workspaceSettings.promotions?.enabled===true;
  const promotions=usePromotionQuotes(cart,cartDiscountPct,currentStoreId,promotionsEnabled);
  const payableLine=item=>item.promotionQuote?item.promotionNet:cartLineAmount(item,effectiveDiscount(item.discountPercent,cartDiscountPct));
  const subtotal=sumMoney(cart.map(item=>cartLineAmount(item)));
  const afterItemDiscount=sumMoney(cart.map(item=>cartLineAmount(item,Number(item.discountPercent||0))));
  const itemDiscountTotal=subtotal-afterItemDiscount;
  const cartDiscountAmount=sumMoney([afterItemDiscount,-sumMoney(cart.map(item=>cartLineAmount(item,effectiveDiscount(item.discountPercent,cartDiscountPct))))]);
  const total=Math.max(0,sumMoney(promotions.lines.map(payableLine)));
  const promotionDiscount=sumMoney([subtotal,-itemDiscountTotal,-cartDiscountAmount,-total]);
  const cartStockIssue=useMemo(()=>reconcilePersistedCart({lines:cart,products:productById,storeId:currentStoreId}).hasBlockingStockIssue,[cart,productById,currentStoreId]);
  const discountTotal=sumMoney([itemDiscountTotal,cartDiscountAmount,promotionDiscount]);
  const loyaltyEnabled=workspaceSettings.loyalty?.redemption?.enabled===true&&!!customerId&&payment!=="credit"&&cart.length>0;
  const loyalty=useLoyaltyQuote({enabled:loyaltyEnabled,storeId:currentStoreId,customerId,total});
  const redemption=loyalty.redemption;
  const payable=redemption?loyalty.quote.remaining:total;
  // Empty draft tender follows the live total; an entered tender stays fixed.
  const cashTendered=cashTenderedInput===""?String(payable):cashTenderedInput;
  const change=Math.max(0,sumMoney([Number(cashTendered||0),-payable]));
  const splitCardN=Math.max(0,Number(splitCard||0));
  const splitTransferN=Math.max(0,Number(splitTransfer||0));
  const splitCash=Math.max(0,remainingPayment(payable,[splitCardN,splitTransferN]));
  const splitCashTenderedN=Math.max(0,Number(splitCashTendered||0));
  const splitChange=Math.max(0,remainingPayment(splitCashTenderedN,[splitCash]));
  const splitMethodCount=[splitCash,splitCardN,splitTransferN].filter(value=>value>0.009).length;
  const splitValid=sumMoney([splitCardN,splitTransferN])<=payable&&splitMethodCount>=2&&(splitCash<=0||splitCashTenderedN>=splitCash);
  const storeDailySales=useMemo(()=>dailySales.filter(sale=>sale.storeId?String(sale.storeId)===String(currentStoreId):sale.store===currentStore?.name),[dailySales,currentStoreId,currentStore?.name]);

  const add=useCallback((product)=>{
    if(!draftReady||holdRestorePendingRef.current||processing||recoveryPacket)return;
    setError("");
    if(blockNegative&&Number(product.quantity)<=0){setError(`${product.name} omborda tugagan`);return}
    setCart(items=>{
      const existing=items.find(item=>item.id===product.id);
      if(existing){
        if(blockNegative&&existing.cartQty+packFactor(existing)>product.quantity){setError(`Omborda faqat ${product.quantity} ${product.unit||"dona"} bor`);return items}
        return items.map(item=>item.id===product.id?{...item,cartQty:item.cartQty+packFactor(item)}:item);
      }
      return [...items,{...product,cartQty:1,discountPercent:0}];
    });
  },[draftReady,processing,recoveryPacket,blockNegative,packFactor]);
  const latestAddRef=useRef(add);latestAddRef.current=add;
  const scanRemote=useCallback((code,fallback=null)=>{
    if(!remoteCatalog?.resolveBarcode)return;
    const scope=draftKey;setBarcodePending(n=>n+1);
    scanQueueRef.current=scanQueueRef.current.catch(()=>{}).then(async()=>{
      try{
        const product=await remoteCatalog.resolveBarcode(code);
        if(restoreContextRef.current?.draftKey===scope){latestAddRef.current(product);setSearch('');}
      }catch(e){if(restoreContextRef.current?.draftKey===scope){if(e.code==='BARCODE_NOT_FOUND'&&fallback){latestAddRef.current(fallback);setSearch('')}else setError(e?.message||'Shtrix-kodni tekshirib bo‘lmadi')}}
      finally{if(restoreContextRef.current?.draftKey===scope)setBarcodePending(n=>Math.max(0,n-1))}
    });
  },[remoteCatalog?.resolveBarcode,draftKey]);
  const qty=(id,next)=>{
    if(!draftReady||holdRestorePendingRef.current)return;
    const product=productById.get(String(id));
    const value=Math.max(0,blockNegative?Math.min(Number(next||0),Number(product?.quantity||0)):Number(next||0));
    setCart(items=>items.map(item=>item.id===id?{...item,cartQty:value}:item).filter(item=>item.cartQty>0));
  };
  const choosePackaging=(id,unit)=>{
    if(!draftReady||holdRestorePendingRef.current||processing)return;
    const item=cart.find(line=>line.id===id);if(!item)return;
    const pack=selectedPackaging(item,unit);if(unit&&!pack)return;
    const next=Math.round(item.cartQty/packFactor(item)*Number(pack?.factor||1)*1000)/1000;
    if(blockNegative&&next>Number(item.quantity||0)){setError('Qadoq uchun qoldiq yetarli emas');return;}
    setCart(lines=>lines.map(line=>line.id===id?{...line,packUnit:unit||null,cartQty:next,sellPrice:pack?Number(pack.salePrice)/Number(pack.factor):Number(productById.get(String(id))?.sellPrice||0)}:line));
  };
  useEffect(()=>{
    const onScannerKey=(event)=>{
      const target=event.target;
      const tag=target?.tagName?.toLowerCase();
      const editable=tag==="input"||tag==="textarea"||tag==="select"||target?.isContentEditable;
      if(editable)return;
      const now=performance.now();
      if(event.key==="Enter"){
        const code=scannerBufferRef.current.trim();
        scannerBufferRef.current="";
        if(scannerResetRef.current)window.clearTimeout(scannerResetRef.current);
        if(code.length<4)return;
        const exact=productByBarcode.get(code);
        if(exact&&workspaceSettings.pos.barcodeAutoAdd!==false){event.preventDefault();add(exact);setSearch("");return}
        if(!exact&&remoteCatalog&&workspaceSettings.pos.barcodeAutoAdd!==false){event.preventDefault();scanRemote(code);return}
        setSearch(code);
        requestAnimationFrame(()=>searchRef.current?.focus());
        return;
      }
      if(event.key.length!==1||event.ctrlKey||event.metaKey||event.altKey)return;
      if(now-scannerLastKeyRef.current>110)scannerBufferRef.current="";
      scannerLastKeyRef.current=now;
      scannerBufferRef.current+=event.key;
      if(scannerResetRef.current)window.clearTimeout(scannerResetRef.current);
      scannerResetRef.current=window.setTimeout(()=>{scannerBufferRef.current=""},180);
    };
    window.addEventListener("keydown",onScannerKey);
    return()=>{window.removeEventListener("keydown",onScannerKey);if(scannerResetRef.current)window.clearTimeout(scannerResetRef.current)};
  },[productByBarcode,workspaceSettings.pos.barcodeAutoAdd,add,currentStoreId,Boolean(remoteCatalog),scanRemote]);
  const handleSearchKey=(event)=>{
    if(event.key!=="Enter")return;
    const exact=productByBarcode.get(search.trim());
    if(!exact&&remoteCatalog&&search.trim()&&(workspaceSettings.pos.barcodeAutoAdd!==false||workspaceSettings.pos.enterAddsProduct)){
      const matches=searchPosCatalog(catalogSearch,search,category);
      const fallback=workspaceSettings.pos.enterAddsProduct&&!remoteCatalog.pending?products.find(p=>matches.some(m=>m.id===p.id)):null;
      event.preventDefault();scanRemote(search.trim(),fallback);return;
    }
    if(!exact&&!workspaceSettings.pos.enterAddsProduct)return;
    if(exact&&!workspaceSettings.pos.barcodeAutoAdd&&!workspaceSettings.pos.enterAddsProduct)return;
    const target=exact||products[0];
    if(!target)return;
    event.preventDefault();add(target);setSearch("");
  };
  const applyDiscount=()=>{
    if(!canDiscount){setDiscountItem(null);return}
    const value=Math.max(0,Math.min(Number(discount||0),maxItemDiscountAllowed));
    setCart(items=>items.map(item=>item.id===discountItem?.id?{...item,discountPercent:value}:item));
    setDiscountItem(null);setDiscount("");
  };
  const applyCartDiscount=()=>{
    if(!canDiscount){setCartDiscountModal(false);return}
    const value=Math.max(0,Math.min(Number(cartDiscountInput||0),maxCartDiscountAllowed));
    setCartDiscountPct(value);setCartDiscountInput(String(value));setCartDiscountModal(false);
  };
  const holdCart=async()=>{
    if(!draftReady||processing||recoveryPacket||holdRestorePendingRef.current||!workspaceSettings.pos.holdCartEnabled||!cart.length)return;
    const name=holdName.trim()||`Savat ${held.length+1}`;
    // Never send the temporary pre-hydration store id to the UUID-only API.
    const hasRealStore=workspaceReady&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(String(currentStoreId||""));
    holdRestorePendingRef.current=true;
    const result=hasRealStore?await createSaleHold({name,customerId,clientReference:checkoutReferenceRef.current||`POS-${crypto.randomUUID()}`,cart:persistedCartIntent(cart),total,customer,note,cartDiscountPct,storeId:currentStoreId,shiftId:activeShift?.id||null}):{success:false};
    holdRestorePendingRef.current=false;
    if(restoreContextRef.current.draftKey!==draftKey)return;
    let savedHold=result?.hold;
    if(!result?.success){setError(result?.message||"Savat saqlanmadi; mahsulotlar savatda qoldi.");return;}
    checkoutReferenceRef.current=null;
    if(draftKey)clearPosDraft(window.localStorage,draftKey);
    setHeld(items=>[savedHold,...items.filter(item=>item.id!==savedHold.id)]);
    setCart([]);setReconciliationNotice("");setCustomer("");setCustomerId("");setCreditPaid("");setCreditDueDate("");setNote("");setHoldName("");setCartDiscountPct(0);setCartDiscountInput("0");setHoldToolsOpen(false);
  };
  holdCartActionRef.current=holdCart;
  holdCartEnabledRef.current=Boolean(workspaceSettings.pos.holdCartEnabled);
  const restoreHold=async(heldCart)=>{
    if(!draftReady||holdRestorePendingRef.current){setError("Savatni tiklash uchun joriy filial ma’lumotlari yuklanishini kuting.");return;}
    // Replacing an unsent active cart silently would discard its products.
    if(cart.length){setError("Avval joriy savatni yakunlang yoki ushlab turing, keyin boshqa savatni tiklang.");setHeldModal(false);return;}
    holdRestorePendingRef.current=true;setHoldRestoring(true);
    try{
    let resolvedProducts=[];
    if(remoteCatalog){
      try{resolvedProducts=(await remoteCatalog.resolveProducts(heldCart.cart.map(p=>p.id))).products}
      catch(e){setError(e?.message||'Savat mahsulotlarini tekshirib bo‘lmadi');return;}
      if(restoreContextRef.current?.draftKey!==draftKey)return;
    }
    const local=String(heldCart.id).startsWith("local-");
    // Keep a durable draft *before* deleting the persisted hold. If the browser
    // closes between the DELETE response and the next React render, no data is lost.
    if(draftKey&&!savePosDraft(window.localStorage,draftKey,{
      cart:heldCart.cart,customer:heldCart.customer||"",customerId:heldCart.customerId||"",checkoutReference:heldCart.clientReference||`POS-HOLD-${heldCart.id}`,note:heldCart.note||"",
      payment,cashTendered:"",cartDiscountPct:Number(heldCart.cartDiscountPct||0),creditDueDate:"",creditPaid:"",
    })){
      setError("Savatni tiklashdan oldin qurilmaga zaxira saqlab bo‘lmadi.");return;
    }
    let result;
    try{result=local?{success:true}:await deleteSaleHold(heldCart.id)}
    catch(error){result={success:false,message:error?.message}}
    const latest=restoreContextRef.current;
    // The old branch draft was backed up above. Never install it in a new branch.
    if(latest.draftKey!==draftKey)return;
    if(!latest.restoreReady){setRestoredDraftKey(null);return;}
    if(!result?.success){
      // Server did not delete the hold, so restore the active draft rather than
      // leaving the device pointing to a different, un-restored cart.
      if(draftKey){
        if(cart.length)savePosDraft(window.localStorage,draftKey,{cart,customer,customerId,note,payment,cashTendered:cashTenderedInput,cartDiscountPct,creditDueDate,creditPaid,splitCard,splitTransfer,splitCashTendered,checkoutReference:checkoutReferenceRef.current});
        else clearPosDraft(window.localStorage,draftKey);
      }
      setError(result?.message||"Savatni davom ettirib bo‘lmadi");return;
    }
    if(local)saveLocalHolds(readLocalHolds().filter(item=>item.id!==heldCart.id));
    const current=latest.reconcileRestore(heldCart,resolvedProducts);
    reconciledCatalogRef.current=latest.reconcileRestore;checkoutReviewRequiredRef.current=false;
    checkoutReferenceRef.current=heldCart.clientReference||`POS-HOLD-${heldCart.id}`;
    setCart(current.lines);setReconciliationNotice(cartReconciliationMessage(current.changes));setCustomer(heldCart.customer||"");setCustomerId(heldCart.customerId||"");setNote(heldCart.note||"");
    setCashTendered("");setCreditPaid("");setCreditDueDate("");
    setCartDiscountPct(current.cartDiscountPct);setCartDiscountInput(String(current.cartDiscountPct));
    setHeld(items=>items.filter(item=>item.id!==heldCart.id));setHeldModal(false);
    }finally{holdRestorePendingRef.current=false;setHoldRestoring(false)}
  };
  const clearCart=()=>{if(!cart.length)return;const previous={cart:[...cart],cartDiscountPct};setCart([]);setCartDiscountPct(0);setCartDiscountInput("0");undo({title:"Savat tozalandi",message:`${previous.cart.reduce((sum,item)=>sum+Number(item.cartQty||0),0)} dona`,onUndo:()=>{setCart(previous.cart);setCartDiscountPct(previous.cartDiscountPct);setCartDiscountInput(String(previous.cartDiscountPct||0))}})};
  const requestDeleteHold=async(item)=>{
    if(!item)return;
    const accepted=await confirm({title:"Savatni o‘chirish",message:`${item.name} savati ushlab turilgan ro‘yxatdan o‘chiriladi.`,confirmLabel:"O‘chirish",cancelLabel:"Bekor qilish",tone:"danger"});if(!accepted)return;
    const local=String(item.id).startsWith("local-");
    const result=local?{success:true}:await deleteSaleHold(item.id);if(!result?.success){setError(result?.message||"Savatni o‘chirib bo‘lmadi");return}
    if(local)saveLocalHolds(readLocalHolds().filter(hold=>hold.id!==item.id));
    setHeld(items=>items.filter(row=>row.id!==item.id));
    undo({title:"Savat o‘chirildi",message:item.name,onUndo:async()=>{const restored=await createSaleHold({name:item.name,cart:item.cart,total:item.total,customer:item.customer,note:item.note,cartDiscountPct:item.cartDiscountPct,storeId:currentStoreId,shiftId:item.shiftId||activeShift?.id||null});if(restored?.success)setHeld(items=>[restored.hold,...items.filter(row=>row.id!==restored.hold.id)])}});
  };
  const completeSale=async()=>{
    if(processing||saleBusyRef.current||!draftReady||holdRestorePendingRef.current)return;
    if(readAttempt(window.localStorage,checkoutKey)){setRecoveryPacket(readAttempt(window.localStorage,checkoutKey));recoverCheckout(true);return}
    const current=reconcileRestore({cart,cartDiscountPct});
    const changed=JSON.stringify(current.lines)!==JSON.stringify(cart)||current.cartDiscountPct!==cartDiscountPct;
    if(changed||current.changes.length||current.hasBlockingStockIssue||checkoutReviewRequiredRef.current){
      if(changed){setCart(current.lines);setCartDiscountPct(current.cartDiscountPct);setCartDiscountInput(String(current.cartDiscountPct));}
      if(current.changes.length)setReconciliationNotice(cartReconciliationMessage(current.changes));
      checkoutReviewRequiredRef.current=false;setSaleConfirmOpen(false);
      setError("Savat yangilandi. Narx, miqdor va tanlovlarni tekshirib, savdoni qayta yakunlang.");return;
    }
    if(!activeShift){setError("Savdo qilish uchun avval smenani oching");return}
    if(!cart.length)return;
    if(cartStockIssue){setError("Joriy filial qoldig‘i yetarli emas. Savat miqdorini tuzating.");return;}
    const stale=blockNegative?cart.find(item=>getStoreStock(item.id,currentStoreId)<Number(item.cartQty||0)):null;
    if(stale){setError(`${stale.name}: joriy filial qoldig‘i o‘zgargan. Savat miqdorini yangilang.`);return}
    if(!["cash","card","transfer","split","credit"].includes(payment)){setError("Noto‘g‘ri to‘lov turi");return}
    if(payment==="credit"&&(!customerId||!creditDueDate)){setError("Nasiya savdo uchun mijoz va to‘lov muddatini tanlang");return}
    if(payment==="credit"&&!isAcceptableCreditDueDate(creditDueDate,workspaceDateISO(new Date(),workspaceSettings.organization?.timezone||"Asia/Tashkent"))){setError("Nasiya muddati haqiqiy sana va bugundan oldin bo‘lmasligi kerak.");return}
    if(!loyalty.ready){setError("Bonus hisobini tekshiring.");return}
    if(payment==="credit"&&Number(creditPaid||0)>total){setError("Boshlang‘ich to‘lov jami summadan oshmasligi kerak");return}
    if(payment==="cash"&&Number(cashTendered||0)<payable){setError("Mijoz bergan summa yetarli emas");return}
    if(payment==="split"&&!splitValid){setError(splitMethodCount<2?"Aralash to‘lovda kamida 2 ta to‘lov usulidan foydalaning":sumMoney([splitCardN,splitTransferN])>payable?"Karta va o‘tkazma summasi jami summadan oshmasligi kerak":"Mijoz bergan naqd summa naqd qismidan kam");return}
    const saleId=checkoutReferenceRef.current||`POS-${crypto.randomUUID()}`;
    checkoutReferenceRef.current=saleId;
    if(!savePosDraft(window.localStorage,draftKey,{cart,customer,customerId,note,payment,cashTendered:cashTenderedInput,cartDiscountPct,creditDueDate,creditPaid,splitCard,splitTransfer,splitCashTendered,checkoutReference:saleId})){setError("Savat qurilmaga saqlanmadi; qayta urinib koring.");return;}
    const soldAt=new Date().toISOString();
    const trackedUpdates=[];
    const trackingByProduct=new Map();
    for(const line of cart){
      const product=inventory.find((item)=>item.id===line.id);
      if(!product){setError(`${line.name}: mahsulot topilmadi`);return}
      const planned=allocateTrackedStock(product,currentStoreId,Number(line.cartQty||0),{saleId,soldAt,selection:line.tracking});
      if(!planned.success){setError(planned.message||`${line.name}: qoldiqni yangilab bo‘lmadi`);return}
      trackedUpdates.push(planned.product);
      trackingByProduct.set(line.id,planned.tracking);
    }
    saleBusyRef.current=true;setProcessing(true);setError("");
    let quoted=cart;
    try{if(promotionsEnabled){if(!promotions.ready)throw Error("Aksiya hisobini yangilang");quoted=await quoteCart(cart,cartDiscountPct,currentStoreId);if(promotionSignature(quoted)!==promotionSignature(promotions.lines)){promotions.refresh();throw Error("Aksiya o‘zgardi. Yangi summani tekshiring.")}}}catch(e){saleBusyRef.current=false;setProcessing(false);setError(e.message);return}
    try{if(redemption){const latest=await getLoyaltyQuote({storeId:currentStoreId,customerId,total,points:redemption.points});if(latest.amount!==redemption.amount)throw Error("Bonus hisobi o‘zgardi. Qayta tekshiring.")}}catch(e){saleBusyRef.current=false;setProcessing(false);setError(e.message);return}
    if(restoreContextRef.current.draftKey!==draftKey){saleBusyRef.current=false;setProcessing(false);return}
    const saleItems=quoted.map(item=>({...item,quantity:item.cartQty,qty:item.cartQty,finalPrice:item.promotionQuote?item.promotionNet/item.cartQty:getFinalUnitPrice(item),...(item.promotionQuote?{lineTotal:item.promotionNet}:{}),returnedQty:0,cartDiscountPercent:cartDiscountPct,tracking:trackingByProduct.get(item.id)||null}));
    const saleMoment=new Date();
    const sale={
      id:saleId,dateISO:workspaceDateISO(saleMoment,organizationSettings.timezone),businessDateISO:workspaceBusinessDateISO(saleMoment,organizationSettings,businessDay),date:formatWorkspaceDate(saleMoment,organizationSettings),
      time:workspaceTime(saleMoment,organizationSettings),sellerId:currentUser?.employeeId||currentUser?.id,sellerAccountId:currentUser?.id,sellerName:currentUser?.name,seller:currentUser?.name,
      storeId:currentStoreId,store:currentStore?.name,shiftId:activeShift?.id,paymentMethod:payment,saleTotal:total,total,subtotal,discountTotal,cartDiscountPercent:cartDiscountPct,
      cashTendered:payment==="split"?splitCashTenderedN:payment==="credit"?Number(creditPaid||0):payment==="cash"?Number(cashTendered||0):0,change:payment==="split"?splitChange:payment==="cash"?change:0,paymentBreakdown:redemption?{...(payment==="split"?{cash:splitCash,card:splitCardN,transfer:splitTransferN}:{[payment]:payable}),loyalty:redemption.amount}:payment==="split"?{cash:splitCash,card:splitCardN,transfer:splitTransferN}:payment==="credit"?{cash:Number(creditPaid||0),card:0,transfer:0}:null,
      ...(redemption?{loyaltyRedemption:redemption}:{}),
      customer,customerId:customerId||null,creditAmount:payment==="credit"?Math.max(0,remainingPayment(total,[Number(creditPaid||0)])):0,creditDueDate:payment==="credit"?creditDueDate:null,note,items:saleItems,
    };
    const committed=await commitSaleTransaction({
      sale,storeId:currentStoreId,productUpdates:trackedUpdates,
      activity:{type:"sale",title:"Savdo amalga oshirildi",description:`${formatPrice(total)} · ${payLabels[payment]}`}
    });
    saleBusyRef.current=false;
    if(!committed.success){if(restoreContextRef.current.draftKey===draftKey){setRecoveryPacket(readAttempt(window.localStorage,checkoutKey));setError(committed.message||"Savdoni saqlab bo‘lmadi")}setProcessing(false);return}
    let receiptConfirmedHere=false;
    await withAttemptLock(checkoutKey,()=>{
      const packet=readAttempt(window.localStorage,checkoutKey);
      if(packet?.clientReference===sale.id)receiptConfirmedHere=Boolean(finishCheckout({...committed.sale,clientReference:sale.id},checkoutKey,draftKey));
      else if(!packet&&restoreContextRef.current.draftKey===draftKey&&checkoutReferenceRef.current===sale.id){setCart([]);setRecoveryPacket(null);checkoutReferenceRef.current=null;reloadStore({silent:true})}
    });
    setProcessing(false);
    // Never print the application shell or an unconfirmed transaction.
    if(workspaceSettings.pos.autoPrintReceipt&&receiptConfirmedHere)printConfirmedReceipt(committed.sale);
  };
  const closeBusinessDay=async()=>{
    if(!storeDailySales.length||activeShift)return;
    const totals=storeDailySales.reduce((result,sale)=>{const part=saleNetPaymentBreakdown(sale);result.cash+=part.cash;result.card+=part.card;result.transfer+=part.transfer;return result},{cash:0,card:0,transfer:0});
    const dayMoment=new Date();
    const day={id:`DAY-${crypto.randomUUID().slice(0,8).toUpperCase()}`,storeId:currentStoreId,store:currentStore?.name,dateISO:workspaceDateISO(dayMoment,organizationSettings.timezone),businessDateISO:workspaceBusinessDateISO(dayMoment,organizationSettings,businessDay),date:formatWorkspaceDate(dayMoment,organizationSettings),total:storeDailySales.reduce((sum,sale)=>sum+saleNetRevenue(sale),0),cash:totals.cash,card:totals.card,transfer:totals.transfer,count:storeDailySales.length,sales:[...storeDailySales]};
    const committed=await commitBusinessDay({day,storeId:currentStoreId,storeName:currentStore?.name,activity:{type:"sale",title:"Kunlik savdo yakunlandi",description:`${day.count} ta tranzaksiya · ${formatPrice(day.total)}`}});
    if(!committed?.success){setError(committed?.message||"Biznes kunini yakunlab bo‘lmadi");return}
    setCloseDayModal(false);
  };
  const performReturn=async()=>{
    if(returnProcessing||returnLookupBusyRef.current)return;
    setReturnError("");
    if(!canReturn||!returnSale||!returnItem||returnQty<=0||!returnReason)return;
    const productId=returnItem.productId||returnItem.id;
    const result=applyReturnToSale(returnSale,productId,returnQty);
    if(!result.quantity)return;
    const allocation=getRefundAllocation(returnSale,result.amount,refundMethod);
    const cashAdjustment=getRefundCashAdjustment(returnSale,result.amount,refundMethod,activeShift?.id);
    if(cashAdjustment&&!activeShift){setReturnError("Naqd pul harakati talab qilinadi. Avval smenani oching.");return}
    const returnStoreId=returnSale.storeId||currentStoreId;
    if(String(returnStoreId)!==String(currentStoreId)){setReturnError("Qaytarish savdo amalga oshirilgan filialda bajarilishi kerak. Avval o‘sha filialga o‘ting.");return}
    let product;
    const intent=returnIntentRef.current;
    returnLookupBusyRef.current=true;setReturnProcessing(true);
    try{product=remoteCatalog?(await remoteCatalog.resolveProducts([productId])).products[0]:getStoreProduct(productId,returnStoreId)}
    catch(e){setReturnError(e?.message||'Qaytarish mahsulotini tekshirib bo‘lmadi');return;}
    finally{returnLookupBusyRef.current=false;setReturnProcessing(false)}
    if(intent!==returnIntentRef.current)return;
    if(!product){setReturnError("Mahsulot katalogda topilmadi. Qoldiqni tiklamasdan qaytarish bajarilmaydi.");return}
    let productUpdates=[];
    const attemptKey=refundAttemptKey(currentUser.organizationId,currentUser.id,returnStoreId,returnSale.id,productId);
    let returnId;try{returnId=await prepareRefundReference(window.localStorage,attemptKey,JSON.stringify([result.quantity,refundMethod,returnReason]));}catch(error){setReturnError(error.message);return;}
    const restored=restoreTrackedStock(product,returnStoreId,result.quantity,returnItem.tracking,Number(returnItem.returnedQty||0),{saleId:returnSale.id,returnId});
    if(!restored.success){await settleRefund(window.localStorage,attemptKey,returnId,{status:400});setReturnError(restored.message||"Qoldiqni qaytarib bo‘lmadi.");return}
    productUpdates=[restored.product];
    const now=new Date();
    const returnRecord={id:returnId,saleId:returnSale.id,storeId:returnSale.storeId||currentStoreId,shiftId:returnSale.shiftId||"",refundShiftId:activeShift?.id||"",productId,productName:returnItem.name,quantity:result.quantity,amount:result.amount,reason:returnReason,refundMethod,refundBreakdown:allocation,dateISO:workspaceDateISO(now,organizationSettings.timezone),businessDateISO:workspaceBusinessDateISO(now,organizationSettings,businessDay),date:formatWorkspaceDate(now,organizationSettings),time:workspaceTime(now,organizationSettings)};
    const cashMovement=cashAdjustment&&activeShift?{id:crypto.randomUUID(),type:cashAdjustment.type,amount:cashAdjustment.amount,reason:`Qaytarish: ${returnSale.id}`,time:workspaceTime(now,organizationSettings),source:"return-adjustment",saleId:returnSale.id}:null;
    setReturnProcessing(true);
    const committed=await commitReturnTransaction({saleId:returnSale.id,updatedSale:result.sale,productUpdates,stockStoreId:returnStoreId,returnRecord,cashMovement,activity:{type:"return",title:"Qaytarish qilindi",description:`${returnItem.name} · ${result.quantity} dona · ${formatPrice(result.amount)}`}});
    setReturnProcessing(false);
    if(!committed.success){await settleRefund(window.localStorage,attemptKey,returnId,committed);setReturnError(committed.message||"Qaytarishni saqlab bo‘lmadi.");return}
    await settleRefund(window.localStorage,attemptKey,returnId,null);
    setReturnSale(null);setReturnItem(null);setReturnReason("");setReturnQty(1);setRefundMethod("original");setReturnError("");
  };

  useEffect(()=>{
    const handler=(event)=>{
      const target=event.target;
      const isTyping=target instanceof HTMLElement && (target.matches("input, textarea, select") || target.isContentEditable);
      if(isTyping)return;
      if(event.key==="F2"){event.preventDefault();searchRef.current?.focus()}
      if(event.key==="F4"){event.preventDefault();checkoutRef.current?.focus()}
      if(event.key==="F6"&&holdCartEnabledRef.current){event.preventDefault();holdCartActionRef.current?.()}
      if(event.key==="Escape"){setHeldModal(false);setTodaySalesOpen(false);setDiscountItem(null);setCartDiscountModal(false);setSaleConfirmOpen(false);setReturnSale(null);setReturnError("")}
    };
    window.addEventListener("keydown",handler);return()=>window.removeEventListener("keydown",handler);
  },[]);

  return <div className="pos-page-pro">
    <div className="pos-topbar"><div><h1>{t("nav.sales")}</h1><p>{currentStore?.name} · {activeShift?<><span className="shift-dot"/> {t("pos.shiftOpen")}</>:<span className="shift-closed-label">{t("pos.shiftClosed")}</span>}</p></div><div className="pos-shortcuts"><span><kbd>F2</kbd> {t("pos.search")}</span><span><kbd>Enter</kbd> {t("pos.add")}</span><span><kbd>F4</kbd> {t("receipt.payment")}</span>{workspaceSettings.pos.holdCartEnabled&&<span><kbd>F6</kbd> {t("pos.hold")}</span>}</div></div>
    {!activeShift&&<div className="pos-shift-warning"><div><FiClock/><span><strong>{t("pos.shiftNotOpened")}</strong><small>{t("pos.shiftRequired")}</small></span></div><Link to="/shifts">{t("pos.openShift")}</Link></div>}
    {activeShift&&(longShift||closeWarning)&&<div className="pos-business-warning pro-alert warning"><FiClock/><span><strong>{longShift?"Smena belgilangan vaqtdan oshdi":"Ish kuni yopilishiga yaqin"}</strong><small>{longShift?`Smena ${maxShiftHours} soatlik limitdan oshdi. Yakunlashni tekshiring.`:`Yopilishgacha ${minutesUntilClose} daqiqa · ${businessClose}. Smenani vaqtida yakunlashni unutmang.`}</small></span><Link to="/shifts">{t("pos.goShift")}</Link></div>}
    {error&&<div className="pos-error" role="alert">{error}</div>}
    {recoveryPacket&&<div className="pro-alert warning" role="status"><strong>Tolov natijasi tekshirilmoqda</strong><p>Savat saqlangan. Natija aniqlanmaguncha yangi savdo boshlanmaydi.</p><button className="pro-btn secondary" disabled={processing} onClick={()=>recoverCheckout(false)}>{t("pos.verifyResult")}</button><button className="pro-btn primary" disabled={processing} onClick={()=>recoverCheckout(true)}>{t("pos.retrySale")}</button></div>}
    {reconciliationNotice&&<div className="pos-error" role="status">Savat yangilandi. {reconciliationNotice}</div>}
    <div className="pos-mobile-pane-tabs" role="tablist" aria-label="POS ko‘rinishi"><button type="button" role="tab" aria-selected={mobilePane==="catalog"} className={mobilePane==="catalog"?"active":""} onClick={()=>setMobilePane("catalog")}>{t("nav.products")}</button><button type="button" role="tab" aria-selected={mobilePane==="cart"} className={mobilePane==="cart"?"active":""} onClick={()=>setMobilePane("cart")}>{t("pos.cart")} <b>{cart.reduce((sum,item)=>sum+item.cartQty,0)}</b></button></div>
    <div className="pos-layout-pro" inert={recoveryPacket||processing?true:undefined}>
      <section className={`pos-catalog pro-card ${mobilePane==="catalog"?"mobile-pane-active":"mobile-pane-hidden"}`}>
        <div className="pos-search-row"><div className="pos-search"><FiSearch/><input ref={searchRef} value={search} onChange={event=>setSearch(event.target.value)} onKeyDown={handleSearchKey} placeholder={t("pos.searchPlaceholder")} aria-label={t("pos.searchProduct")}/></div><button type="button" className="pro-btn secondary pos-camera-scan" onClick={()=>setScannerOpen(true)}><FiCamera/> <span>{t("pos.scan")}</span></button></div>
        <div className="pos-categories"><button className={category==="all"?"active":""} onClick={()=>setCategory("all")}>{t("pos.all")}</button>{categories.map(item=><button key={item} className={category===item?"active":""} onClick={()=>setCategory(item)}>{item}</button>)}</div>
        {!search&&topProducts.length>0&&<div className="quick-products"><span>{t("pos.quick")}</span>{topProducts.map(product=><button key={product.id} onClick={()=>add(product)} disabled={blockNegative&&product.quantity<=0}>{product.name}</button>)}</div>}
        {(remoteCatalog?.pending||barcodePending>0)&&<p role="status">{t("pos.checkProducts")}</p>}{remoteCatalog?.error&&<p role="alert">{remoteCatalog.error}<button className="pro-btn secondary" onClick={()=>remoteSearch({search,category:category==="all"?"":category})}>{t("common.retry")}</button></p>}
        <div className="pos-product-grid">{products.length?products.map(product=><button className={`pos-product ${blockNegative&&product.quantity<=0?"disabled":""}`} key={product.id} onClick={()=>add(product)} disabled={blockNegative&&product.quantity<=0}><div className="pos-product-icon"><FiPackage/></div><span><strong>{product.name}</strong><small>{product.sku}{product.category?` · ${product.category}`:""}</small></span><div><b>{formatPrice(product.sellPrice||product.price)}</b><em className={product.quantity<=0?"out":product.quantity<=product.minStock?"low":""}>{product.quantity} {product.unit||"dona"}</em></div></button>):<div className="pro-empty"><FiPackage/><strong>{t("pos.productNotFound")}</strong><span>{t("pos.searchAgain")}</span></div>}</div>
        {(filteredProducts.length>products.length||remoteCatalog?.hasMore)&&<button type="button" className="pro-btn secondary pos-load-more" disabled={remoteCatalog?.pending} onClick={()=>{if(remoteCatalog?.hasMore&&products.length===filteredProducts.length)void remoteSearch({},true);setProductLimit(limit=>limit+40)}}>Yana {remoteCatalog?.hasMore?40:Math.min(40,filteredProducts.length-products.length)} ta mahsulot</button>}
        <button type="button" className="pos-mobile-cart-bar" onClick={()=>setMobilePane("cart")} disabled={!cart.length}><span><FiShoppingCart/><strong>{t("pos.cart")}</strong><small>{cart.reduce((sum,item)=>sum+item.cartQty,0)} dona · {cart.length} tur</small></span><b>{formatPrice(total)}</b></button>
      </section>
      <aside className={`pos-checkout pro-card ${mobilePane==="cart"?"mobile-pane-active":"mobile-pane-hidden"}`}>
        <div className="cart-head"><div><FiShoppingCart/><span><strong>{t("pos.cart")}</strong><small>{cart.reduce((sum,item)=>sum+item.cartQty,0)} dona · {cart.length} tur</small></span></div><div className="cart-head-actions">{workspaceSettings.pos.holdCartEnabled&&<button type="button" className={holdToolsOpen?"active":""} onClick={()=>setHoldToolsOpen((value)=>!value)} aria-label={t("pos.hold")} title={t("pos.hold")}><FiPause/>{held.length>0&&<b>{held.length}</b>}</button>}<button type="button" onClick={()=>setTodaySalesOpen(true)} aria-label="Bugungi savdolar" title="Bugungi savdolar"><FiClock/>{storeDailySales.length>0&&<b>{storeDailySales.length}</b>}</button><button disabled={!cart.length} onClick={clearCart} aria-label={t("pos.clearCart")} title={t("pos.clearCart")}><FiTrash2/></button></div></div>
        <div className="pos-checkout-scroll">
        <div className="cart-list" role="region" aria-label={t("pos.cartItems")} tabIndex={0}>{cart.length?promotions.lines.map(item=><div className="cart-item" key={item.id}><div className="cart-item-main"><strong>{item.name}</strong><small>{formatPrice(getFinalUnitPrice(item)*packFactor(item))}{item.promotionQuote?" · Aksiya":item.discountPercent?` · ${item.discountPercent}% chegirma`:""}</small>{productPackaging(item).length>0&&<PremiumSelect aria-label={`${item.name} qadoq`} value={item.packUnit||""} onChange={event=>choosePackaging(item.id,event.target.value)}><option value="">{item.unit||"dona"}</option>{productPackaging(item).map(pack=><option key={pack.unit} value={pack.unit}>{pack.unit} / {pack.factor} {item.unit||"dona"} / {formatPrice(pack.salePrice)}</option>)}</PremiumSelect>}</div><div className="qty-control"><button onClick={()=>qty(item.id,item.cartQty-packFactor(item))} aria-label={t("pos.decreaseQty")}><FiMinus/></button><span className="qty-value" aria-label={`${item.name} miqdori`}>{Number((item.cartQty/packFactor(item)).toFixed(3))}</span><button onClick={()=>qty(item.id,item.cartQty+packFactor(item))} disabled={blockNegative&&item.cartQty+packFactor(item)>item.quantity} aria-label={t("pos.increaseQty")}><FiPlus/></button></div><strong className="cart-line-total">{formatPrice(payableLine(item))}</strong>{canDiscount&&<button className="discount-icon" onClick={()=>{setDiscountItem(item);setDiscount(String(item.discountPercent||""))}} aria-label={t("pos.itemDiscount")}><FiPercent/></button>}</div>):<div className="cart-empty"><FiShoppingBag/><strong>{t("pos.emptyCart")}</strong><span>{t("pos.selectProduct")}</span></div>}</div>
        <div className="customer-row customer-selector-row"><div className="pos-customer-selector"><label><FiUser/><input value={customer} onChange={event=>{setCustomer(event.target.value);setCustomerId("");setCustomerPickerOpen(true)}} onFocus={()=>setCustomerPickerOpen(true)} onBlur={()=>setTimeout(()=>setCustomerPickerOpen(false),120)} onKeyDown={event=>{if(event.key==="Escape"){setCustomerPickerOpen(false);event.currentTarget.blur()}}} placeholder={t("pos.optionalCustomer")}/></label>{customerPickerOpen&&!customerId&&(customerOptions.length>0||customer.trim())&&<div className="pos-customer-results" onMouseDown={event=>event.preventDefault()}>{customerOptions.slice(0,6).map(c=><button type="button" key={c.id} onClick={()=>selectCustomer(c)}><span><strong>{c.name}</strong><small>{c.phone||"Telefon yo‘q"}</small></span></button>)}<button type="button" className="quick-customer-create" onClick={()=>{setQuickCustomer({name:customer.trim(),phone:""});setQuickCustomerError("");setQuickCustomerOpen(true)}}><FiPlus/> {t("pos.newCustomer")}</button></div>}</div><input value={note} onChange={event=>setNote(event.target.value)} placeholder={t("pos.optionalNote")}/></div>
        <div className="cart-summary"><div><span>{t("pos.subtotal")}</span><b>{formatPrice(subtotal)}</b></div>{itemDiscountTotal>0&&<div className="discount"><span>{t("pos.itemDiscount")}</span><b>-{formatPrice(itemDiscountTotal)}</b></div>}{promotionDiscount>0&&<div className="discount"><span>{t("receipt.promotion")}</span><b>-{formatPrice(promotionDiscount)}</b></div>}{cartDiscountAmount>0&&<div className="discount"><span>Savat chegirmasi ({cartDiscountPct}%)</span><b>-{formatPrice(cartDiscountAmount)}</b></div>}{canDiscount&&<button className="cart-discount-action" type="button" onClick={()=>{setCartDiscountInput(String(cartDiscountPct));setCartDiscountModal(true)}} disabled={!cart.length}><FiPercent/> {t("pos.cartDiscount")}</button>}<div className="grand"><span>{t("pos.total")}</span><strong>{formatPrice(total)}</strong></div></div>
        <div className="payment-section">{loyaltyEnabled&&<label className="pro-field"><span>{t("pos.bonusPoints")}</span><input type="number" min="0" step="1" disabled={processing} value={loyalty.points} onChange={e=>{loyalty.setPoints(e.target.value);setSaleConfirmOpen(false)}}/><small>{loyalty.quote?`Maksimum ${loyalty.quote.maxPoints} · To‘lanadi ${formatPrice(payable)}`:loyalty.error||"Bonus tekshirilmoqda"}</small></label>}<span className="section-label">{t("pos.paymentMethod")}</span><div className="payment-grid">{enabledPaymentTypes.map(type=><button key={type} ref={type==="cash"?checkoutRef:null} className={payment===type?"active":""} onClick={()=>setPayment(type)}>{type==="cash"?<FiDollarSign/>:type==="card"?<FiCreditCard/>:type==="transfer"?<FiRefreshCw/>:type==="credit"?<FiUser/>:<FiLayers/>}<span>{payLabels[type]}</span></button>)}</div>{payment==="credit"&&<div className="credit-sale-box"><label><span>{t("pos.customer")}</span><input value={customer} onChange={event=>{setCustomer(event.target.value);setCustomerId("");setCustomerPickerOpen(true)}} onFocus={()=>setCustomerPickerOpen(true)} onBlur={()=>setTimeout(()=>setCustomerPickerOpen(false),120)} onKeyDown={event=>{if(event.key==="Escape"){setCustomerPickerOpen(false);event.currentTarget.blur()}}} placeholder={t("pos.nameOrPhone")}/></label>{customerPickerOpen&&customerOptions.length>0&&<div className="credit-customer-results" onMouseDown={event=>event.preventDefault()}>{customerOptions.slice(0,6).map(c=><button type="button" key={c.id} className={customerId===c.id?"active":""} onClick={()=>selectCustomer(c)}><span><strong>{c.name}</strong><small>{c.phone||"Telefon yo‘q"}</small></span><b>{formatPrice(c.balance||0)}</b></button>)}</div>}<label><span>{t("pos.payNow")}</span><input inputMode="numeric" value={formatInputMoney(creditPaid)} onChange={e=>setCreditPaid(moneyDigits(e.target.value))} placeholder="0"/></label><label><span>{t("pos.dueDate")}</span><PremiumDateInput min={workspaceDateISO(new Date(),workspaceSettings.organization?.timezone||"Asia/Tashkent")} value={creditDueDate} onChange={e=>setCreditDueDate(e.target.value)}/></label>{creditDueDate&&!isAcceptableCreditDueDate(creditDueDate,workspaceDateISO(new Date(),workspaceSettings.organization?.timezone||"Asia/Tashkent"))&&<small className="split-error" role="alert">Nasiya muddati haqiqiy sana va bugundan oldin bo‘lmasligi kerak.</small>}<div className="credit-remainder"><span>{t("pos.creditSale")}</span><strong>{formatPrice(Math.max(0,total-Number(creditPaid||0)))}</strong></div></div>}{payment==="cash"&&<div className="cash-box"><label><span>{t("pos.customerTender")}</span><input inputMode="numeric" value={new Intl.NumberFormat("uz-UZ",{maximumFractionDigits:2}).format(Number(cashTendered))} onChange={event=>setCashTendered(moneyDigits(event.target.value))} placeholder={formatInputMoney(Math.round(payable))}/></label><div className={Number(cashTendered||0)<payable?"shortage":"change-ok"}><span>{Number(cashTendered||0)<payable?"Yetishmaydi":"Qaytim"}</span><strong>{formatPrice(Number(cashTendered||0)<payable?Math.max(0,payable-Number(cashTendered||0)):change)}</strong></div></div>}{payment==="split"&&<div className="split-box"><label><span>{t("payment.card")}</span><input inputMode="numeric" value={formatInputMoney(splitCard)} onChange={event=>setSplitCard(moneyDigits(event.target.value))}/></label><label><span>{t("payment.transfer")}</span><input inputMode="numeric" value={formatInputMoney(splitTransfer)} onChange={event=>setSplitTransfer(moneyDigits(event.target.value))}/></label><div><span>Naqd qismi</span><strong>{formatPrice(splitCash)}</strong></div>{splitCash>0&&<label><span>{t("payment.tendered")}</span><input inputMode="numeric" value={formatInputMoney(splitCashTendered)} onChange={event=>setSplitCashTendered(moneyDigits(event.target.value))} placeholder={formatInputMoney(Math.ceil(splitCash))}/></label>}{splitCash>0&&<div><span>{t("payment.change")}</span><strong>{formatPrice(splitChange)}</strong></div>}<div className="split-balance"><span>{t("pos.allocated")}</span><strong>{formatPrice(splitCash+splitCardN+splitTransferN)}</strong></div>{!splitValid&&<small className="split-error">{splitMethodCount<2?"Kamida 2 ta to‘lov usulini kiriting":splitCardN+splitTransferN>payable?"Karta + o‘tkazma jami summadan oshdi":"Naqd qism uchun mijoz bergan summani kiriting"}</small>}</div>}</div>
        {workspaceSettings.pos.holdCartEnabled&&holdToolsOpen&&<div className="hold-row compact-hold-row"><div className="hold-input"><FiPause/><input value={holdName} onChange={event=>setHoldName(event.target.value)} placeholder="Savat nomi (ixtiyoriy)"/></div><button onClick={holdCart} disabled={!cart.length}><FiPause/> {t("pos.hold")}</button><button onClick={()=>setHeldModal(true)}>{t("pos.savedCarts")} <b>{held.length}</b></button></div>}

        </div>
        <button className="checkout-primary" disabled={!draftReady||holdRestoring||cartStockIssue||!cart.length||!activeShift||processing||!loyalty.ready||(payment==="cash"&&Number(cashTendered||0)<payable)||(payment==="split"&&!splitValid)} onClick={()=>{if(!promotions.ready){promotions.refresh();setError("Aksiya hisobi yangilanmoqda.");return}workspaceSettings.pos.saleConfirmation?setSaleConfirmOpen(true):completeSale()}}>{processing?"Saqlanmoqda...":!draftReady?"Ma’lumotlar yuklanmoqda...":cartStockIssue?"Savat miqdorini tuzating":!activeShift?"Avval smenani oching":`Savdoni yakunlash · ${formatPrice(total)}`}</button>
      </aside>
    </div>

    <BarcodeScannerModal open={scannerOpen} onClose={()=>setScannerOpen(false)} title="Savdo uchun shtrix-kod" onDetected={(code)=>{const product=productByBarcode.get(String(code).trim());if(product){add(product);setSearch("");setScannerOpen(false)}else if(remoteCatalog){scanRemote(String(code).trim());setScannerOpen(false)}else{setSearch(String(code));setError(`Shtrix-kod ${code} bo‘yicha mahsulot topilmadi`);setScannerOpen(false);requestAnimationFrame(()=>searchRef.current?.focus())}}}/>
    <Modal open={todaySalesOpen} onClose={()=>setTodaySalesOpen(false)} title="Bugungi savdolar" subtitle={`${currentStore?.name||"Filial"} · ${storeDailySales.length} ta tranzaksiya`} size="lg">
      <TodaySales key={currentStoreId} storeId={currentStoreId} canReturn={canReturn} onReturn={sale=>{setTodaySalesOpen(false);setReturnSale(sale);setReturnItem(null);setReturnReason("");setReturnQty(1);setRefundMethod("original");setReturnError("")}}/>
    </Modal>
    <Modal open={closeDayModal} onClose={()=>setCloseDayModal(false)} title="Kunlik savdoni yakunlash" subtitle="Bugungi tranzaksiyalar Savdo tarixi bo‘limiga o‘tkaziladi." size="sm" footer={<><button className="pro-btn secondary" onClick={()=>setCloseDayModal(false)}>{t("common.cancel")}</button><button className="pro-btn primary" onClick={closeBusinessDay}>{t("pos.finish")}</button></>}><div className="day-close-summary"><div><span>{t("pos.transactions")}</span><strong>{storeDailySales.length}</strong></div><div><span>{t("finance.netSales")}</span><strong>{formatPrice(storeDailySales.reduce((sum,sale)=>sum+saleNetRevenue(sale),0))}</strong></div></div></Modal>

    <Modal open={quickCustomerOpen} onClose={()=>{setQuickCustomerOpen(false);setQuickCustomerError("")}} title={t("pos.newCustomer")} subtitle="Tezkor savdo uchun ism va telefon yetarli." size="sm" footer={<><button className="pro-btn secondary" onClick={()=>setQuickCustomerOpen(false)}>{t("common.cancel")}</button><button className="pro-btn primary" disabled={quickCustomerSaving} onClick={createQuickCustomer}>{quickCustomerSaving?"Saqlanmoqda...":"Saqlash va tanlash"}</button></>}><div className="pro-form-grid"><label className="pro-field full"><span>Ism *</span><input data-modal-autofocus value={quickCustomer.name} onChange={e=>setQuickCustomer({...quickCustomer,name:e.target.value})}/></label><label className="pro-field full"><span>Telefon *</span><input type="tel" inputMode="tel" value={quickCustomer.phone} onChange={e=>setQuickCustomer({...quickCustomer,phone:e.target.value})} placeholder="+998 90 123 45 67"/></label>{quickCustomerError&&<div className="pro-alert danger full">{quickCustomerError}</div>}</div></Modal>
    <Modal open={heldModal} onClose={()=>setHeldModal(false)} title="Ushlab turilgan savatlar" subtitle="Vaqtinchalik saqlangan savdolarni davom ettiring yoki o‘chiring." size="lg">{held.length?<div className="held-list-pro">{held.map(item=><div key={item.id}><div className="held-icon"><FiPause/></div><span><strong>{item.name}</strong><small>{new Date(item.createdAt).toLocaleTimeString("uz-UZ",{hour:"2-digit",minute:"2-digit"})} · {item.cart.length} tur · {item.cashier}</small></span><b>{formatPrice(item.total)}</b><button className="pro-btn primary" onClick={()=>restoreHold(item)}>{t("pos.continue")}</button><button className="pro-icon-btn held-delete" onClick={()=>requestDeleteHold(item)} aria-label="Ushlab turilgan savatni o‘chirish"><FiTrash2/></button></div>)}</div>:<div className="pro-empty"><FiPause/><strong>Ushlab turilgan savat yo‘q</strong><span>Savdo paytida savatni vaqtincha saqlab, keyin davom ettirishingiz mumkin.</span></div>}</Modal>
    <Modal open={!!discountItem} onClose={()=>setDiscountItem(null)} title={t("pos.itemDiscount")} subtitle={discountItem?.name} size="sm" footer={<><button className="pro-btn secondary" onClick={()=>setDiscountItem(null)}>{t("common.cancel")}</button><button className="pro-btn primary" onClick={applyDiscount}>{t("pos.apply")}</button></>}><label className="pro-field"><span>Chegirma (%) · mavjud limit {maxItemDiscountAllowed.toFixed(1)}%</span><input autoFocus type="number" min="0" max={maxItemDiscountAllowed} value={discount} onChange={event=>setDiscount(event.target.value)}/></label></Modal>
    <Modal open={cartDiscountModal} onClose={()=>setCartDiscountModal(false)} title={t("pos.cartDiscount")} subtitle="Chegirma barcha savat pozitsiyalariga teng qo‘llanadi." size="sm" footer={<><button className="pro-btn secondary" onClick={()=>setCartDiscountModal(false)}>{t("common.cancel")}</button><button className="pro-btn primary" onClick={applyCartDiscount}>{t("pos.apply")}</button></>}><label className="pro-field"><span>Chegirma (%) · mavjud limit {maxCartDiscountAllowed.toFixed(1)}%</span><input autoFocus type="number" min="0" max={maxCartDiscountAllowed} value={cartDiscountInput} onChange={event=>setCartDiscountInput(event.target.value)}/></label></Modal>
    <Modal open={saleConfirmOpen} onClose={()=>setSaleConfirmOpen(false)} title={t("pos.confirmSale")} subtitle={t("pos.confirmDetail")} size="sm" footer={<><button className="pro-btn secondary" onClick={()=>setSaleConfirmOpen(false)}>{t("pos.back")}</button><button className="pro-btn primary" disabled={processing||!promotions.ready||!loyalty.ready} onClick={()=>{setSaleConfirmOpen(false);completeSale()}}>Tasdiqlash · {formatPrice(total)}</button></>}><div className="sale-confirm-summary"><div><span>{t("nav.products")}</span><strong>{cart.reduce((sum,item)=>sum+Number(item.cartQty||0),0)} ta</strong></div><div><span>{t("receipt.payment")}</span><strong>{payLabels[payment]}</strong></div>{discountTotal>0&&<div><span>{t("receipt.discount")}</span><strong>−{formatPrice(discountTotal)}</strong></div>}<div className="grand"><span>{t("pos.total")}</span><strong>{formatPrice(total)}</strong></div>{redemption&&<><div><span>{t("payment.loyalty")}</span><strong>{formatPrice(redemption.amount)}</strong></div><div><span>{t("pos.moneyPayment")}</span><strong>{formatPrice(payable)}</strong></div></>}{payment==="split"&&<small>{t("payment.cash")} {formatPrice(splitCash)} · Karta {formatPrice(splitCardN)} · O‘tkazma {formatPrice(splitTransferN)}</small>}</div></Modal>
    <Modal open={!!receipt} onClose={()=>setReceipt(null)} title={t("pos.successful")} subtitle={`${receipt?.saleNumber||"Savdo"} · ${payLabels[receipt?.paymentMethod]||""}`} size="sm" footer={<><button className="pro-btn secondary" onClick={()=>setReceipt(null)}>{t("pos.newSale")}</button><button className="pro-btn primary" onClick={()=>receipt&&printConfirmedReceipt(receipt)}><FiPrinter/> {t("pos.printReceipt")}</button></>}>
 {receiptPrintError&&<div role="alert" className="pro-alert danger">{receiptPrintError}</div>}
 {receipt&&<iframe title={t("pos.confirmedReceipt")} sandbox="" style={{display:"block",width:"100%",height:"min(60vh,520px)",border:0,background:"#fff"}} srcDoc={receiptHtml(receipt,{...receiptOptionsFor(receipt),copies:1})}/>}
 <p style={{fontSize:11,color:"var(--muted)",marginTop:8}}>Chek 58/80 mm termal qog‘ozga moslangan. Fiskal chek faqat tegishli integratsiya orqali beriladi.</p>
</Modal>
    <Modal open={!!returnSale} onClose={()=>{setReturnSale(null);setReturnError("")}} title={t("inventory.return")} subtitle={`${returnSale?.saleNumber||"Savdo"} · mahsulot va miqdorni tanlang`} footer={<><button className="pro-btn secondary" onClick={()=>{setReturnSale(null);setReturnError("")}}>{t("common.cancel")}</button><button className="pro-btn danger" disabled={returnProcessing||!returnItem||!returnReason||returnQty<=0} onClick={performReturn}>{returnProcessing?"Saqlanmoqda...":"Qaytarishni tasdiqlash"}</button></>}><div className="return-items-pro">{returnSale?.items?.map(item=>{const available=Number(item.quantity||0)-Number(item.returnedQty||0);return <button key={item.id} disabled={available<=0} className={returnItem?.id===item.id?"active":""} onClick={()=>{setReturnItem(item);setReturnQty(1);setReturnError("")}}><span><strong>{item.name}</strong><small>{available} dona qaytarish mumkin</small></span><b>{formatPrice(item.finalPrice||item.price)}</b></button>})}</div>{returnItem&&<div className="pro-form-grid return-form"><label className="pro-field"><span>{t("pos.quantity")}</span><input data-modal-autofocus type="number" min="0.001" step="0.001" max={Math.max(0.001,Number(returnItem.quantity||0)-Number(returnItem.returnedQty||0))} value={returnQty} onChange={event=>{setReturnQty(Number(event.target.value));setReturnError("")}}/></label><label className="pro-field"><span>{t("pos.refundMethod")}</span><PremiumSelect value={refundMethod} onChange={event=>{setRefundMethod(event.target.value);setReturnError("")}}><option value="original">{t("pos.originalTender")}</option>{!Number(returnSale?.paymentBreakdown?.loyalty||returnSale?.payments?.find(p=>p.method==="loyalty")?.amount||0)&&<><option value="cash">{t("payment.cash")}</option><option value="card">{t("payment.card")}</option><option value="transfer">{t("payment.transfer")}</option></>}</PremiumSelect></label><label className="pro-field full"><span>Qaytarish sababi *</span><PremiumSelect value={returnReason} onChange={event=>{setReturnReason(event.target.value);setReturnError("")}}><option value="">Tanlang</option>{RETURN_REASONS.map(reason=><option key={reason}>{reason}</option>)}<option>Boshqa</option></PremiumSelect></label>{returnError&&<div className="pro-alert danger full">{returnError}</div>}</div>}</Modal>
  </div>;
}
export default Sales;
