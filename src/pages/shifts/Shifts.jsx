import {useLocale} from "../../i18n/LocaleContext";
import { useCallback, useEffect, useRef, useState } from "react";
import { FiArrowDownCircle, FiArrowUpCircle, FiBriefcase, FiClock, FiDollarSign, FiFileText, FiLock, FiPlus, FiSearch, FiTrendingUp } from "react-icons/fi";
import { useAuth } from "../../context/AuthContext";
import { useStore } from "../../context/StoreContext";
import { ROLES } from "../../config/roles";
import { formatPrice } from "../../utils/formatPrice";
import { saleNetPaymentBreakdown, saleNetRevenue } from "../../utils/reporting";
import { formatWorkspaceDate, workspaceDateISO, workspaceBusinessDateISO, workspaceTime } from "../../utils/workspaceDate";
import { PageHeader, StatCard, StatusBadge, PremiumSelect, ColumnPicker } from "../../components/Ui";
import Modal from "../../components/Modal";
import { useFeedback } from "../../context/FeedbackContext";
import useUnsavedGuard from "../../utils/useUnsavedGuard";
import usePersistentColumns from "../../utils/usePersistentColumns";
import { api } from "../../services/apiClient";
import {attemptKey,readAttempt} from "../../utils/checkoutAttempt";
import {shiftDurationMs,shiftDurationLabel} from "./shiftDuration.js";
import "./shifts.scss";

const CASH_DENOMINATIONS=[200000,100000,50000,20000,10000,5000,2000,1000];

function Shifts(){
  const {t}=useLocale();
  const {currentUser}=useAuth();
  const {confirm,notify}=useFeedback();
  const {activeShift,shiftHistory,dailySales,commitShiftOpen,commitShiftMovement,commitShiftClose,currentStore,currentStoreId,hasPermission,effectiveWorkspaceSettings:workspaceSettings}=useStore();
  const [openModal,setOpenModal]=useState(false);const [closeModal,setCloseModal]=useState(false);const [moveModal,setMoveModal]=useState(null);const [reportShift,setReportShift]=useState(null);
  const [openingCash,setOpeningCash]=useState("");const [actualCash,setActualCash]=useState("");const [moveAmount,setMoveAmount]=useState("");const [moveReason,setMoveReason]=useState("");const [differenceReason,setDifferenceReason]=useState("");
  const [useDenominations,setUseDenominations]=useState(false);const [denominationCounts,setDenominationCounts]=useState({});
  const [search,setSearch]=useState("");const [statusFilter,setStatusFilter]=useState("all");const [tick,setTick]=useState(Date.now());
  useEffect(()=>{setOpenModal(false);setCloseModal(false);setMoveModal(null);setReportShift(null);setOpeningCash("");setActualCash("");setMoveAmount("");setMoveReason("");setDifferenceReason("");setUseDenominations(false);setDenominationCounts({})},[currentStoreId]);
  const shiftColumnDefs=[{id:"opening",label:"Boshlang‘ich"},{id:"sales",label:"Savdo"},{id:"expected",label:"Kutilgan"},{id:"actual",label:"Haqiqiy"},{id:"difference",label:"Farq"},{id:"duration",label:"Davomiylik"}];
  const {visible:shiftColumns,toggle:toggleShiftColumn,show:showShiftColumn}=usePersistentColumns("zenix_shift_history_columns",shiftColumnDefs);
  const openDraftDirty=openModal&&openingCash!=="";
  const moveDraftDirty=Boolean(moveModal)&&(moveAmount!==""||Boolean(moveReason.trim()));
  const closeDraftDirty=closeModal&&(actualCash!==""||Boolean(differenceReason.trim())||useDenominations||Object.values(denominationCounts).some((value)=>Number(value||0)>0));
  const guardOpenClose=useUnsavedGuard(openDraftDirty,"Smena ochish uchun kiritilgan boshlang‘ich naqd saqlanmagan.");
  const guardMoveClose=useUnsavedGuard(moveDraftDirty,"Kassa harakati uchun kiritilgan summa yoki izoh saqlanmagan.");
  const guardReconClose=useUnsavedGuard(closeDraftDirty,"Smena yopish uchun kiritilgan kassa sanog‘i saqlanmagan.");
  const canRecon=hasPermission("shiftRecon",currentUser?.appRole);
  const isCashier=currentUser?.appRole===ROLES.CASHIER;
  const currentIdentityIds=[currentUser?.employeeId,currentUser?.id].filter(Boolean).map(String);
  const ownsShift=(shift)=>{
    const identity=shift?.cashierId||shift?.cashierAccountId;
    return identity?currentIdentityIds.includes(String(identity)):shift?.cashierName===currentUser?.name;
  };
  const canControlShift=Boolean(activeShift&&(canRecon||ownsShift(activeShift)));
  const shiftSales=activeShift ? dailySales.filter((sale)=>sale.shiftId===activeShift.id) : [];
  const salesTotal=shiftSales.reduce((sum,sale)=>sum+saleNetRevenue(sale),0);
  const paymentMix=shiftSales.reduce((totals,sale)=>{const mix=saleNetPaymentBreakdown(sale);return {cash:totals.cash+mix.cash,card:totals.card+mix.card,transfer:totals.transfer+mix.transfer}}, {cash:0,card:0,transfer:0});
  const [cashSummary,setCashSummary]=useState(null);
  const [summaryLoading,setSummaryLoading]=useState(false);
  const [summaryError,setSummaryError]=useState("");
  const [closing,setClosing]=useState(false);
  const [movementSubmitting,setMovementSubmitting]=useState(false);
  const movementSubmittingRef=useRef(false);
  const [pendingCashMovement,setPendingCashMovement]=useState(false);
  const movementJournalKey=attemptKey(currentUser?.organizationId,currentStoreId,currentUser?.id,'shift-movement');
  // Restore the exact unresolved write after refresh/network loss. Its id is
  // retained in the journal; editing the intent must never create a new cash write.
  useEffect(()=>{
    const pending=readAttempt(window.localStorage,movementJournalKey);
    setPendingCashMovement(Boolean(pending));
    if(pending?.payload?.type&&(!activeShift?.id||pending.payload.shiftId===activeShift.id)){
      setMoveModal(pending.payload.type);
      setMoveAmount(String(pending.payload.amount));
      setMoveReason(String(pending.payload.reason||""));
    }
  },[movementJournalKey,activeShift?.id]);
  const summaryRequest=useRef(0);
  const refreshCashSummary=useCallback(async()=>{
    const request=++summaryRequest.current;
    if(!activeShift?.id){setCashSummary(null);setSummaryLoading(false);return null}
    setSummaryLoading(true);setSummaryError("");setCashSummary(null);
    try{
      const data=await api.get(`/api/shifts/${encodeURIComponent(activeShift.id)}/summary`);
      const summary=data.summary;
      if(summary?.shiftId!==activeShift.id||summary.status!=="open"||!Number.isFinite(summary.expectedCash))throw new Error("Joriy smena hisobini yangilab bo?lmadi.");
      if(request!==summaryRequest.current)return null;
      setCashSummary(summary);return summary;
    }catch(error){if(request===summaryRequest.current){setCashSummary(null);setSummaryError(error.message||"Kassa hisobini yuklab bo?lmadi.")}return null}
    finally{if(request===summaryRequest.current)setSummaryLoading(false)}
  },[activeShift?.id,currentStoreId]);
  useEffect(()=>{refreshCashSummary();return()=>{summaryRequest.current++}},[refreshCashSummary,activeShift]);
  const summaryReady=Boolean(activeShift?.id&&cashSummary?.shiftId===activeShift.id&&!summaryLoading&&!summaryError);
  const cashSales=summaryReady?cashSummary.cashSales:null;
  const cashIn=summaryReady?cashSummary.cashIn:null;
  const cashOut=summaryReady?cashSummary.cashOut:null;
  const expected=summaryReady?cashSummary.expectedCash:null;
  const cashLabel=value=>value===null?(summaryLoading?"Yuklanmoqda...":"Hisob mavjud emas"):formatPrice(value);
  const denominationTotal=CASH_DENOMINATIONS.reduce((sum,value)=>sum+value*Math.max(0,Number(denominationCounts[value]||0)),0);
  const countedCash=useDenominations?denominationTotal:Number(actualCash||0);
  const cashDifference=(actual,expectedCash)=>Math.round((actual-expectedCash)*100)/100;
  const diff=summaryReady?cashDifference(countedCash,expected):null;
  useEffect(()=>{if(!activeShift)return;setTick(Date.now());const timer=setInterval(()=>setTick(Date.now()),30000);return()=>clearInterval(timer)},[activeShift]);
  const duration=activeShift?shiftDurationMs(activeShift.openedAtISO,tick):null;
  const durationText=shiftDurationLabel(duration);
  const shiftOpenedLabel=activeShift?.openedAt||"Vaqt ma’lum emas";
  const maxShiftHours=Math.max(1,Number(workspaceSettings.businessDay?.maxShiftHours||12));
  const longShift=Boolean(activeShift&&duration!==null&&duration>=maxShiftHours*3600000);
  const businessClose=workspaceSettings.businessDay?.closeTime||"23:59";
  const warnBeforeClose=Math.max(0,Number(workspaceSettings.businessDay?.warnBeforeCloseMinutes||0));
  const localClock=workspaceTime(new Date(),workspaceSettings.organization).slice(0,5);
  const toMinutes=(value)=>{const [hours,minutes]=String(value||"00:00").split(":").map(Number);return Math.max(0,Math.min(1439,(hours||0)*60+(minutes||0)))};
  const minutesUntilClose=(toMinutes(businessClose)-toMinutes(localClock)+1440)%1440;
  const closeWarning=Boolean(activeShift&&warnBeforeClose>0&&minutesUntilClose<=warnBeforeClose);
  const closeOpenShiftModal=()=>guardOpenClose(()=>{setOpenModal(false);setOpeningCash("")});
  const closeMoveShiftModal=()=>guardMoveClose(()=>{setMoveModal(null);setMoveAmount("");setMoveReason("")});
  const closeReconciliationModal=()=>guardReconClose(()=>{setCloseModal(false);setActualCash("");setDifferenceReason("");setUseDenominations(false);setDenominationCounts({})});
  const openShift=async()=>{
    const amount=Math.max(0,Number(openingCash||0));const now=new Date();
    const shift={id:`SH-${crypto.randomUUID().slice(0,8).toUpperCase()}`,cashierId:currentUser?.employeeId||currentUser?.id,cashierAccountId:currentUser?.id,cashierName:currentUser?.name,storeName:currentStore?.name,storeId:currentStoreId,openingCash:amount,openedAt:workspaceTime(now,workspaceSettings.organization),openedAtISO:now.toISOString(),date:formatWorkspaceDate(now,workspaceSettings.organization),dateISO:workspaceDateISO(now,workspaceSettings.organization.timezone),businessDateISO:workspaceBusinessDateISO(now,workspaceSettings.organization,workspaceSettings.businessDay),status:"open",cashMovements:[]};
    const result=await commitShiftOpen({shift,activity:{type:"shift",title:"Smena ochildi",description:`Boshlang‘ich kassa ${formatPrice(amount)}`}});
    if(!result?.success){notify({tone:"danger",title:"Smena ochilmadi",message:result?.message||"Qayta urinib ko‘ring."});return}
    setOpenModal(false);setOpeningCash("");notify({tone:"success",title:"Smena ochildi",message:`Boshlang‘ich kassa · ${formatPrice(amount)}`});
  };
  const addMovement=async()=>{
    if(movementSubmittingRef.current||(!canControlShift&&!pendingCashMovement))return;
    const amount=Number(moveAmount||0);if(amount<=0||!moveReason.trim())return;
    movementSubmittingRef.current=true;setMovementSubmitting(true);
    const movementType=moveModal;const movement={type:movementType,amount,reason:moveReason,time:workspaceTime(new Date(),workspaceSettings.organization)};
    try {
      const result=await commitShiftMovement({movement,storeId:currentStoreId,activity:{type:"shift",title:movementType==="in"?"Kassa kirimi":"Kassa chiqimi",description:`${moveReason} · ${formatPrice(amount)}`}});
      if(!result?.success){
        setPendingCashMovement(Boolean(readAttempt(window.localStorage,movementJournalKey)));
        notify({tone:"danger",title:"Kassa harakati saqlanmadi",message:result?.state==='unknown'?"Oldingi kassa harakati natijasi noma’lum. Yangi harakat boshlamang; aynan shu urinishni qayta tekshiring.":result?.message||"Qayta urinib ko‘ring."});return;
      }
      setPendingCashMovement(false);
      await refreshCashSummary();setMoveModal(null);setMoveAmount("");setMoveReason("");
      notify({tone:"success",title:movementType==="in"?"Kassa kirimi saqlandi":"Kassa chiqimi saqlandi",message:formatPrice(amount)});
    }finally{movementSubmittingRef.current=false;setMovementSubmitting(false)}
  };
  const closeShift=async(summary)=>{
    if(!canControlShift)return;const actual=countedCash;const difference=cashDifference(actual,summary.expectedCash);if(Math.abs(difference)>0&&!differenceReason.trim())return;
    const now=new Date();const closed={...activeShift,closedAt:workspaceTime(now,workspaceSettings.organization),closedAtISO:now.toISOString(),closingCash:actual,expectedCash:summary.expectedCash,difference,totalSales:salesTotal,cashSales:summary.cashSales,cardSales:paymentMix.card,transferSales:paymentMix.transfer,cashIn:summary.cashIn,cashOut:summary.cashOut,duration:durationText,status:"closed",differenceReason,denominationCounts:useDenominations?denominationCounts:null};
    const result=await commitShiftClose({closedShift:closed,storeId:currentStoreId,activity:{type:"shift",title:"Smena yopildi",description:`Kassa farqi ${formatPrice(difference)}`}});
    if(!result?.success){await refreshCashSummary();notify({tone:"danger",title:"Smena yopilmadi",message:result?.message||"Qayta urinib ko‘ring."});return}
    setCloseModal(false);setActualCash("");setDifferenceReason("");setUseDenominations(false);setDenominationCounts({});notify({tone:"success",title:"Smena yopildi",message:`Farq · ${difference>0?"+":""}${formatPrice(difference)}`});
  };
  const requestCloseShift=async()=>{
    if(!activeShift||closing)return;
    setClosing(true);
    try{
      const summary=await refreshCashSummary();if(!summary)return;
      const difference=cashDifference(countedCash,summary.expectedCash);
      if(difference!==0&&!differenceReason.trim()){notify({tone:"danger",title:"Kassa hisobini tekshiring",message:"Yangilangan kassa farqi sababini yozing."});return}
      const accepted=await confirm({title:"Smenani yopasizmi?",message:`Kutilayotgan naqd ${formatPrice(summary.expectedCash)}, haqiqiy naqd ${formatPrice(countedCash)}. Farq ${difference>0?"+":""}${formatPrice(difference)}. Yopilgandan keyin smena moliyaviy tarixga yoziladi.`,confirmLabel:"Smenani yopish",cancelLabel:"Ortga",tone:"danger"});
      if(accepted)await closeShift(summary);
    }finally{setClosing(false)}
  };

  const filtered=shiftHistory.filter(s=>{const matchesStore=s.storeId?String(s.storeId)===String(currentStoreId):!s.storeName||s.storeName===currentStore?.name;return matchesStore&&(!isCashier||ownsShift(s))&&(statusFilter==="all"||s.status===statusFilter)&&`${s.cashierName} ${s.storeName||""} ${s.date}`.toLowerCase().includes(search.toLowerCase())});
  const latestStoreShift=shiftHistory.find((shift)=>shift.storeId?String(shift.storeId)===String(currentStoreId):!shift.storeName||shift.storeName===currentStore?.name);
  return <div className="pro-page shifts-pro"><PageHeader title={t("nav.shifts")} subtitle={t("shift.subtitle")} actions={activeShift?<StatusBadge tone="success">{t("pos.shiftOpen")}</StatusBadge>:<button className="pro-btn primary" onClick={()=>setOpenModal(true)}><FiPlus/> {t("shift.open")}</button>}/>
    {pendingCashMovement&&<div className="pro-alert warning" role="status"><span>{t("shift.unknownMovement")}</span><button className="pro-btn secondary" onClick={()=>{const old=readAttempt(window.localStorage,movementJournalKey);if(old?.payload){setMoveModal(old.payload.type);setMoveAmount(String(old.payload.amount));setMoveReason(String(old.payload.reason||''));}}}>{t("shift.checkPrevious")}</button></div>}
    <div className="pro-stat-grid"><StatCard icon={FiTrendingUp} label={t("finance.netSales")} value={formatPrice(salesTotal)} hint={`${shiftSales.length} ta tranzaksiya`} tone="green"/><StatCard icon={FiDollarSign} label={t("shift.expectedCash")} value={activeShift?cashLabel(expected):formatPrice(0)} hint={t("shift.afterRefunds")} tone="blue"/><StatCard icon={FiClock} label={t("shift.durationFull")} value={durationText} hint={activeShift?shiftOpenedLabel:"Smena yopiq"} tone="purple"/><StatCard icon={FiFileText} label={t("shift.cashDifference")} value={activeShift?"Yopishda aniqlanadi":formatPrice(latestStoreShift?.difference||0)} hint={t("shift.result")} tone="orange"/></div>
    {!activeShift?<section className="shift-closed-card pro-card"><div className="shift-lock"><FiLock/></div><div><h2>{t("shift.closedNow")}</h2><p>{t("shift.openHint")}</p></div><button className="pro-btn primary" onClick={()=>setOpenModal(true)}>{t("pos.openShift")}</button></section>:<section className="pro-card shift-live"><div className="shift-live-head"><div className="shift-live-identity"><div className="live-dot"/><span><small>{t("shift.current")}</small><strong>{activeShift.cashierName||"Kassir"} · {activeShift.storeName||currentStore?.name||"Filial"} · {activeShift.openedAt?`${activeShift.openedAt} da ochilgan`:"Ochilish vaqti ma’lum emas"}</strong></span></div>{canControlShift&&<div className="shift-actions"><button className="pro-btn secondary" disabled={pendingCashMovement||movementSubmitting} onClick={()=>setMoveModal("in")}><FiArrowDownCircle/> {t("shift.cashIn")}</button><button className="pro-btn secondary" disabled={pendingCashMovement||movementSubmitting} onClick={()=>setMoveModal("out")}><FiArrowUpCircle/> {t("shift.cashOut")}</button><button className="pro-btn danger" onClick={()=>{setCloseModal(true);refreshCashSummary()}}>{t("shift.close")}</button></div>}{!canControlShift&&<StatusBadge tone="neutral">{t("shift.readOnly")}</StatusBadge>}</div>{(longShift||closeWarning)&&<div className="pro-alert warning shift-business-warning"><FiClock/><span><strong>{longShift?"Smena juda uzoq davom etmoqda":"Biznes kuni yopilish vaqti keldi"}</strong><small>{longShift?`Belgilangan limit: ${maxShiftHours} soat. Smenani tekshirib, yakunlash tavsiya etiladi.`:`Yopilishgacha ${minutesUntilClose} daqiqa qoldi · ${businessClose}. Ochiq smenani yakunlashni unutmang.`}</small></span></div>}<div className="shift-metrics"><div><span>{t("shift.openingCash")}</span><strong>{formatPrice(activeShift.openingCash)}</strong></div><div><span>{t("shift.cashSales")}</span><strong>{cashLabel(cashSales)}</strong></div><div><span>{t("shift.cardTransfer")}</span><strong>{formatPrice(paymentMix.card+paymentMix.transfer)}</strong></div><div><span>{t("shift.cashIn")}</span><strong className="positive">+{cashLabel(cashIn)}</strong></div><div><span>{t("shift.cashOut")}</span><strong className="negative">-{cashLabel(cashOut)}</strong></div><div className="expected"><span>{t("shift.expectedCash")}</span><strong>{cashLabel(expected)}</strong></div></div>{(activeShift.cashMovements||[]).length>0&&<div className="movement-list"><h3>{t("shift.movements")}</h3>{activeShift.cashMovements.slice(-5).reverse().map(m=><div key={m.id}><span className={m.type}>{m.type==="in"?<FiArrowDownCircle/>:<FiArrowUpCircle/>}<b>{m.reason}</b><small>{m.time}</small></span><strong>{m.type==="in"?"+":"-"}{formatPrice(m.amount)}</strong></div>)}</div>}</section>}
    {activeShift&&summaryError&&<div className="pro-alert warning"><span>{summaryError}</span><button className="pro-btn secondary" onClick={refreshCashSummary}>{t("common.reload")}</button></div>}
    <section className="pro-card shift-history-card"><div className="pro-card-head"><div><h2>{t("shift.history")}</h2><p>{isCashier?"Faqat o‘zingizning smenalaringiz.":"Kassirlar va filiallar bo‘yicha smena yakuni tarixi."}</p></div></div><div className="pro-toolbar"><div className="pro-search"><FiSearch/><input value={search} onChange={e=>setSearch(e.target.value)} placeholder={t("shift.search")}/></div><PremiumSelect className="pro-select" value={statusFilter} onChange={e=>setStatusFilter(e.target.value)}><option value="all">{t("stock.allStates")}</option><option value="closed">{t("shift.closed")}</option></PremiumSelect><ColumnPicker columns={shiftColumnDefs} visible={shiftColumns} onToggle={toggleShiftColumn}/></div><div className="pro-table-wrap mobile-card-wrap native-scroll-table"><table className="pro-table mobile-card-table"><thead><tr><th>{t("shift.dateCashier")}</th>{showShiftColumn("opening")&&<th>{t("shift.opening")}</th>}{showShiftColumn("sales")&&<th>{t("nav.sales")}</th>}{showShiftColumn("expected")&&<th>{t("shift.expected")}</th>}{showShiftColumn("actual")&&<th>{t("shift.actual")}</th>}{showShiftColumn("difference")&&<th>{t("stock.difference")}</th>}{showShiftColumn("duration")&&<th>{t("shift.duration")}</th>}<th/></tr></thead><tbody>{filtered.length?filtered.map(s=><tr key={s.id}><td data-label={t("shift.dateCashier")}><strong>{s.date}</strong><small>{s.cashierName} · {s.storeName||"Asosiy filial"}</small></td>{showShiftColumn("opening")&&<td data-label={t("shift.opening")}>{formatPrice(s.openingCash)}</td>}{showShiftColumn("sales")&&<td data-label={t("nav.sales")}>{formatPrice(s.totalSales)}</td>}{showShiftColumn("expected")&&<td data-label={t("shift.expected")}>{formatPrice(s.expectedCash??s.closingCash)}</td>}{showShiftColumn("actual")&&<td data-label={t("shift.actual")}>{formatPrice(s.closingCash)}</td>}{showShiftColumn("difference")&&<td data-label={t("stock.difference")}><StatusBadge tone={Number(s.difference||0)===0?"success":Math.abs(Number(s.difference||0))<50000?"warning":"danger"}>{formatPrice(s.difference||0)}</StatusBadge></td>}{showShiftColumn("duration")&&<td data-label={t("shift.duration")}>{s.duration||"—"}</td>}<td data-label={t("stock.action")}><button className="pro-btn secondary" onClick={()=>setReportShift(s)}>{t("common.report")}</button></td></tr>):<tr><td colSpan={shiftColumns.length+2}><div className="pro-empty"><FiBriefcase/><strong>{t("shift.emptyHistory")}</strong><span>{t("shift.emptyHint")}</span></div></td></tr>}</tbody></table></div></section>
    <Modal open={openModal} onClose={closeOpenShiftModal} title={t("shift.open")} subtitle={t("shift.openCashHint")} size="sm" footer={<><button className="pro-btn secondary" onClick={closeOpenShiftModal}>{t("common.cancel")}</button><button className="pro-btn primary" onClick={openShift}>{t("pos.openShift")}</button></>}><label className="pro-field"><span>{t("shift.openingCash")}</span><input data-modal-autofocus type="number" min="0" value={openingCash} onChange={e=>setOpeningCash(e.target.value)} placeholder="0"/></label></Modal>
    <Modal open={!!moveModal} onClose={closeMoveShiftModal} title={moveModal==="in"?"Kassa kirimi":"Kassa chiqimi"} subtitle={t("shift.movementHint")} size="sm" footer={<><button className="pro-btn secondary" onClick={closeMoveShiftModal}>{t("common.cancel")}</button><button className="pro-btn primary" disabled={movementSubmitting||!moveAmount||!moveReason.trim()} onClick={addMovement}>{movementSubmitting?"Tekshirilmoqda...":pendingCashMovement?"Oldingi urinishni tekshirish":"Saqlash"}</button></>}>{pendingCashMovement&&<div className="pro-alert warning" role="status">{t("shift.unknownRetry")}</div>}<div className="pro-form-grid"><label className="pro-field full"><span>Summa</span><input data-modal-autofocus type="number" min="0" disabled={movementSubmitting||pendingCashMovement} value={moveAmount} onChange={e=>setMoveAmount(e.target.value)}/></label><label className="pro-field full"><span>{t("shift.reasonNote")}</span><textarea disabled={movementSubmitting||pendingCashMovement} value={moveReason} onChange={e=>setMoveReason(e.target.value)} placeholder={t("shift.exampleReason")}/></label></div></Modal>
    <Modal open={closeModal} onClose={closeReconciliationModal} title={t("shift.close")} subtitle={t("shift.closeHint")} size="lg" footer={<><button className="pro-btn secondary" onClick={closeReconciliationModal}>{t("pos.back")}</button><button className="pro-btn danger" disabled={!summaryReady||closing||(!useDenominations&&actualCash==="")||(diff!==0&&!differenceReason.trim())} onClick={requestCloseShift}>{t("shift.close")}</button></>}><div className="reconciliation"><div><span>{t("shift.expectedCash")}</span><strong>{cashLabel(expected)}</strong></div><button type="button" className={`denomination-toggle ${useDenominations?"active":""}`} onClick={()=>setUseDenominations(value=>!value)}><FiDollarSign/><span><strong>{t("shift.countNotes")}</strong><small>{useDenominations?`Hisoblangan: ${formatPrice(denominationTotal)}`:"Ixtiyoriy — kassir xatosini kamaytiradi"}</small></span><b>{useDenominations?"Yopish":"Ochish"}</b></button>{useDenominations&&<div className="denomination-grid">{CASH_DENOMINATIONS.map(value=><label key={value}><span>{formatPrice(value)}</span><input type="number" min="0" value={denominationCounts[value]||""} onChange={e=>setDenominationCounts(counts=>({...counts,[value]:Math.max(0,Number(e.target.value||0))}))} placeholder="0"/><small>{formatPrice(value*Math.max(0,Number(denominationCounts[value]||0)))}</small></label>)}</div>}<label className="pro-field"><span>{t("shift.actualCash")}</span><input data-modal-autofocus={!useDenominations} type="number" min="0" readOnly={useDenominations} value={useDenominations?denominationTotal:actualCash} onChange={e=>setActualCash(e.target.value)}/></label><div className={`recon-diff ${diff===0?"ok":diff>0?"plus":"minus"}`}><span>{t("stock.difference")}</span><strong>{diff>0?"+":""}{diff===null?"-":formatPrice(diff)}</strong></div>{diff!==null&&diff!==0&&<label className="pro-field"><span>{t("shift.differenceReason")}</span><textarea value={differenceReason} onChange={e=>setDifferenceReason(e.target.value)} placeholder={t("shift.writeReason")}/></label>}</div></Modal>
    <Modal open={!!reportShift} onClose={()=>setReportShift(null)} title={t("shift.report")} subtitle={reportShift?`${reportShift.id} · ${reportShift.cashierName}`:""}><div className="shift-report-grid">{reportShift&&[["Boshlang‘ich",reportShift.openingCash],["Savdo",reportShift.totalSales],["Kassa kirimi",reportShift.cashIn||0],["Kassa chiqimi",reportShift.cashOut||0],["Kutilgan",reportShift.expectedCash??reportShift.closingCash],["Haqiqiy",reportShift.closingCash],["Farq",reportShift.difference||0]].map(([l,v])=><div key={l}><span>{l}</span><strong>{formatPrice(v)}</strong></div>)}</div>{reportShift?.differenceReason&&<div className="pro-alert warning" style={{marginTop:12}}>Farq sababi: {reportShift.differenceReason}</div>}</Modal>
  </div>;
}
export default Shifts;
