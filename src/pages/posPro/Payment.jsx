import {useLocale} from "../../i18n/LocaleContext";
import {useEffect,useState} from 'react';
import Modal from '../../components/Modal';
import {PremiumDateInput} from '../../components/Ui';
import {useLoyaltyQuote} from './useLoyaltyQuote';
import {paymentPlan,formatProMoney} from './model';
export const paymentLabels={cash:'Naqd',card:'Karta',transfer:'O‘tkazma',split:'Aralash',credit:'Nasiya'};
export default function Payment({method,total,customerId,creditAllowed,todayISO,busy,error,onClose,onConfirm,loyaltyEnabled=false,storeId}){
 const {t,locale}=useLocale();
 const formatPrice=value=>formatProMoney(value,locale);
 const [tendered,setTendered]=useState(''),[card,setCard]=useState(''),[transfer,setTransfer]=useState(''),[dueDate,setDueDate]=useState(''),[externalConfirmed,setConfirmed]=useState(false),[reviewed,setReviewed]=useState(false);
 // If server-side catalog reconciliation changes the total, prior payment acknowledgement is stale.
 useEffect(()=>{setReviewed(false);setConfirmed(false)},[total,method,customerId,todayISO]);
 const loyalty=useLoyaltyQuote({enabled:loyaltyEnabled&&!!customerId&&method!=='credit',storeId,customerId,total});
 const payable=loyalty.redemption?loyalty.quote.remaining:total;
 useEffect(()=>{setReviewed(false);setConfirmed(false)},[loyalty.redemption?.points,payable,loyalty.points]);
 const input={method,total:payable,loyaltyRedemption:loyalty.redemption,tendered,card:method==='split'?card:0,transfer:method==='split'?transfer:0,dueDate,externalConfirmed,customerId,creditAllowed,todayISO};
 let plan,validation='';try{plan=paymentPlan(input)}catch(e){validation=e.code?t(e.code):locale==="uz-Latn"?e.message:t("payment.failed")}
 const edit=setter=>event=>{if(busy)return;setter(event.target.value);setConfirmed(false);setReviewed(false)};
 const changeTendered=next=>{if(busy)return;setTendered(next);setConfirmed(false);setReviewed(false)};
 const cashNeeded=method==='split'?Math.max(0,payable-Number(card||0)-Number(transfer||0)):method==='cash'?payable:0;
 const external=method==='card'||method==='transfer'||method==='split'&&(Number(card)>0||Number(transfer)>0);
 return <Modal open onClose={()=>!busy&&onClose()} title={t("payment.title",{method:t("payment."+method)})} subtitle={t("payment.review")} closeOnBackdrop={false} footer={<><button className="pro-btn secondary" disabled={busy} onClick={onClose}>{t("payment.back")}</button><button className="pro-btn primary" disabled={busy||!plan||!reviewed||!loyalty.ready} onClick={()=>onConfirm(input)}>{busy?t("payment.wait"):t("payment.finish")}</button></>}>
  <div className="pp-payment"><div className="pp-payment-total" role="group" aria-label={t("payment.summary")}><span>{t("payment.receiptTotal")}</span><strong>{formatPrice(total)}</strong><small>{method==='cash'?t("payment.enterCash"):method==='split'?t("payment.checkSplit"):method==='credit'?t("payment.checkCredit"):t("payment.confirmExternal")}</small></div>
  {loyaltyEnabled&&customerId&&method!=='credit'&&<label className="pp-field">{t("payment.points")}<input type="number" min="0" step="1" value={loyalty.points} disabled={busy} onChange={edit(loyalty.setPoints)}/><small>{loyalty.quote?t("payment.pointsMax",{points:loyalty.quote.maxPoints,amount:formatPrice(payable)}):loyalty.error||t("payment.pointsCheck")}</small></label>}
  {method==='split'&&<div className="pp-payment-fields"><label>{t("payment.card")}<input aria-label={t("payment.cardAmount")} disabled={busy} type="number" min="0" step="0.01" value={card} onChange={edit(setCard)}/></label><label>{t("payment.transfer")}<input aria-label={t("payment.transferAmount")} disabled={busy} type="number" min="0" step="0.01" value={transfer} onChange={edit(setTransfer)}/></label><p>{t("payment.cashPart")} <b>{formatPrice(cashNeeded)}</b></p></div>}
  {['cash','split','credit'].includes(method)&&<><label className="pp-field">{method==='credit'?t("payment.initialCash"):t("payment.tendered")}<input aria-label={t("payment.tendered")} disabled={busy} type="number" inputMode="decimal" min="0" step="0.01" autoFocus={method==='cash'} value={tendered} onChange={edit(setTendered)}/></label><div className="pp-quick-money"><button type="button" disabled={busy} onClick={()=>changeTendered(String(cashNeeded))}>{t("payment.exact")}</button>{[10000,50000,100000].map(n=><button key={n} type="button" disabled={busy} onClick={()=>changeTendered(String(Number(tendered||0)+n))}>+{formatPrice(n)}</button>)}<button type="button" disabled={busy} onClick={()=>changeTendered('')}>{t("common.clear")}</button></div>{method!=='credit'&&<p className="pp-change">{t("payment.change")} <strong>{formatPrice(plan?.change||0)}</strong></p>}</>}
  {method==='credit'&&<label className="pp-field">{t("payment.due")}<PremiumDateInput aria-label={t("payment.due")} disabled={busy} min={todayISO||""} value={dueDate} onChange={edit(setDueDate)}/></label>}
  {external&&<label className="pp-confirm"><input type="checkbox" disabled={busy} checked={externalConfirmed} onChange={e=>{setConfirmed(e.target.checked);setReviewed(false)}}/> {t("payment.externalAck")}</label>}
  {validation&&<p className="pp-warning" role="status">{validation}</p>}{error&&<p className="pp-error" role="alert">{locale==="uz-Latn"?error:t("payment.failed")}</p>}
  <label className="pp-confirm"><input type="checkbox" checked={reviewed} disabled={!plan||busy||!loyalty.ready} onChange={e=>setReviewed(e.target.checked)}/> {t("payment.reviewAck")}</label></div>
 </Modal>;
}
