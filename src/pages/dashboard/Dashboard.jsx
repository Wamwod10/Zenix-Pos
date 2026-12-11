import {useLocale} from "../../i18n/LocaleContext";
import {financialSalesEvents,projectInventoryScope,rankProductEvents} from "../../utils/reporting";
import { useEffect, useMemo, useState } from "react";
import {
  FiAlertTriangle, FiArrowRight, FiCreditCard, FiDollarSign, FiPackage, FiRefreshCw,
  FiShoppingBag, FiTrendingDown, FiTrendingUp, FiTruck, FiRotateCcw, FiActivity,
} from "react-icons/fi";
import { Area, AreaChart, CartesianGrid, Tooltip, XAxis, YAxis } from "recharts";
import { Link } from "react-router-dom";
import { useStore } from "../../context/StoreContext";
import { useAuth } from "../../context/AuthContext";
import { api } from "../../services/apiClient";
import {onboardingSteps,trialOverview,profitEvidenceComplete} from "./posGettingStarted";
import useBranchFilter from "../../utils/useBranchFilter";
import useScopedReport, {reportSales} from "../../utils/useScopedReport";
import { formatPrice } from "../../utils/formatPrice";
import { getSaleNetTotal, getSaleProfit, getNetSoldQty, getItemFinalPrice } from "../../utils/returns";
import { saleNetPaymentBreakdown, returnedAmountForSale } from "../../utils/reporting";
import { formatWorkspaceDate, workspaceDateISO } from "../../utils/workspaceDate";
import { supplierOpenDebt } from "../../utils/supplierLedger";
import { PageHeader, PremiumSelect, StatCard, StatusBadge , LoadingNotice } from "../../components/Ui";
import ResponsiveChart from "../../components/ResponsiveChart";
import {formatChartTick} from "../../utils/formatChartTick";
import "./dashboard.scss";

const dayKey=(value,timezone="Asia/Tashkent")=>{if(/^\d{4}-\d{2}-\d{2}$/.test(String(value||"")))return String(value);const d=value?new Date(value):new Date();if(Number.isNaN(d.getTime()))return "";return workspaceDateISO(d,timezone)};
const shiftDayKey=(key,delta)=>{const [year,month,day]=String(key||"").split("-").map(Number);if(!year||!month||!day)return "";const date=new Date(Date.UTC(year,month-1,day+delta,12));return date.toISOString().slice(0,10)};
const isBetween=(value,startKey,endKey,timezone)=>{const key=dayKey(value,timezone);return Boolean(key&&key>=startKey&&key<=endKey)};
const pct=(current,previous)=>Number(previous)!==0?((current-previous)/Math.abs(previous))*100:(Number(current)!==0?null:0);
const formatPct=(value)=>value==null?"Yangi":`${value>=0?"+":""}${Math.round(value)}%`;

function Dashboard(){
  const {t}=useLocale();
  const {catalogComplete,ensureCatalog,catalogError,inventoryState,suppliers,returns:bootstrapReturns,stores,currentStore,currentStoreId,effectiveWorkspaceSettings:workspaceSettings,organizations,hasPermission,dailySales,salesHistory,activeShift}=useStore();
  const {currentUser}=useAuth();
  const organization=organizations.find(row=>row.id===currentUser?.organizationId);
  const trial=trialOverview(organization);
  const [customerBalance,setCustomerBalance]=useState(null);
  useEffect(()=>{
    // The existing customers/stats endpoint is organization-wide; only owners
    // receive this aggregate in the dashboard. Never relabel it as branch-only.
    if(currentUser?.appRole!=='OWNER'||!hasPermission('moduleSales',currentUser.appRole)){
      setCustomerBalance(null);return;
    }
    const controller=new AbortController();setCustomerBalance(null);
    api.get('/api/customers/stats',{signal:controller.signal}).then(data=>{
      if(!controller.signal.aborted&&Number.isFinite(Number(data?.balance)))setCustomerBalance(Number(data.balance));
    }).catch(()=>{if(!controller.signal.aborted)setCustomerBalance(null)});
    return()=>controller.abort();
  },[currentUser?.id,currentUser?.organizationId,currentUser?.appRole,hasPermission]);
  const organizationSettings=workspaceSettings.organization||{};
  const [period,setPeriod]=useState("7");
  const [store,setStore]=useBranchFilter(currentStoreId);

  const activeStores=stores.filter(s=>s.active!==false);
  const defaultStoreId=activeStores[0]?.id||currentStoreId;
  const selectedStore=store==="all"?null:stores.find(item=>item.id===store);
  const belongsToStore=(record,storeId)=>{
    if(storeId==="all")return true;
    if(record?.storeId)return record.storeId===storeId;
    if(record?.store)return record.store===stores.find(item=>item.id===storeId)?.name;
    return storeId===defaultStoreId;
  };

  const range=useMemo(()=>{
    const endKey=workspaceDateISO(new Date(),organizationSettings.timezone);
    if(period==="all")return{startKey:"0000-01-01",endKey,previousStartKey:null,previousEndKey:null,days:14};
    const days=Math.max(1,Number(period));
    const startKey=shiftDayKey(endKey,-days+1);
    const previousEndKey=shiftDayKey(startKey,-1);
    const previousStartKey=shiftDayKey(previousEndKey,-days+1);
    return{startKey,endKey,previousStartKey,previousEndKey,days};
  },[period,organizationSettings.timezone]);
  const report=useScopedReport({storeId:store,from:period==='all'?'':range.previousStartKey,to:range.endKey},{allPages:true,revision:bootstrapReturns[0]?.id});
  const summary=useScopedReport({storeId:store,from:period==='all'?'':range.startKey,to:range.endKey,limit:1},{revision:bootstrapReturns[0]?.id});
  const {returns,expenses}=report;
  const saleRecords=useMemo(()=>reportSales(report),[report.sales,returns]);
  const allSales=useMemo(()=>financialSalesEvents(saleRecords,returns),[saleRecords,returns]);

  const sales=useMemo(()=>allSales.filter(s=>belongsToStore(s,store)&&(period==="all"||isBetween(s.dateISO||s.date,range.startKey,range.endKey,organizationSettings.timezone))),[allSales,store,period,range,stores,organizationSettings.timezone]);
  const previousSales=useMemo(()=>period==="all"?[]:allSales.filter(s=>belongsToStore(s,store)&&isBetween(s.dateISO||s.date,range.previousStartKey,range.previousEndKey,organizationSettings.timezone)),[allSales,store,period,range,stores,organizationSettings.timezone]);
  const filteredExpenses=useMemo(()=>expenses.filter(e=>belongsToStore(e,store)&&(period==="all"||isBetween(e.dateISO||e.date,range.startKey,range.endKey,organizationSettings.timezone))),[expenses,store,period,range,stores,organizationSettings.timezone]);
  const previousExpenses=useMemo(()=>period==="all"?[]:expenses.filter(e=>belongsToStore(e,store)&&isBetween(e.dateISO||e.date,range.previousStartKey,range.previousEndKey,organizationSettings.timezone)),[expenses,store,period,range,stores,organizationSettings.timezone]);

  const revenue=summary.aggregate?.netRevenue??sales.reduce((sum,s)=>sum+getSaleNetTotal(s),0);
  const previousRevenue=previousSales.reduce((sum,s)=>sum+getSaleNetTotal(s),0);
  const grossProfit=summary.aggregate?.grossProfit??sales.reduce((sum,s)=>sum+getSaleProfit(s),0);
  const previousGross=previousSales.reduce((sum,s)=>sum+getSaleProfit(s),0);
  const expenseTotal=summary.aggregate?.expenseTotal??filteredExpenses.reduce((sum,e)=>sum+Number(e.amount||0),0);
  const previousExpense=previousExpenses.reduce((sum,e)=>sum+Number(e.amount||0),0);
  const netProfit=grossProfit-expenseTotal;
  const profitTrusted=!report.loading&&!report.error&&!summary.loading&&!summary.error&&report.aggregate?.costEvidence?.complete!==false&&summary.aggregate?.costEvidence?.complete!==false&&profitEvidenceComplete(saleRecords,summary.aggregate?.saleCount);
  const previousNet=previousGross-previousExpense;
  const transactions=summary.aggregate?.saleCount??sales.filter(sale=>sale._financialType!=="refund").length;
  const previousTransactions=previousSales.filter(sale=>sale._financialType!=="refund").length;
  const average=transactions?revenue/transactions:0;
  const previousAverage=previousTransactions?previousRevenue/previousTransactions:0;
  const margin=revenue?grossProfit/revenue*100:0;

  const payment={cash:0,card:0,transfer:0};
  sales.forEach((sale)=>{
    const breakdown=saleNetPaymentBreakdown(sale);
    payment.cash+=Number(breakdown.cash||0);
    payment.card+=Number(breakdown.card||0);
    payment.transfer+=Number(breakdown.transfer||0);
  });

  const scopedInventory=useMemo(()=>projectInventoryScope(inventoryState,store),[inventoryState,store]);
  const activeInventory=scopedInventory.filter(p=>!p.archived);
  const inventoryValue=activeInventory.reduce((sum,p)=>sum+p.inventoryValue,0);
  const low=activeInventory.filter(p=>Number(p.quantity)>0&&Number(p.quantity)<=Number(p.minStock||5));
  const out=activeInventory.filter(p=>Number(p.quantity)<=0);
  const supplierDebt=suppliers.filter(s=>!s.archived).reduce((sum,s)=>sum+supplierOpenDebt(s),0);
  const scopedReturns=returns.filter(r=>belongsToStore(r,store)&&(period==="all"||isBetween(r.dateISO||r.date,range.startKey,range.endKey,organizationSettings.timezone)));
  const returnTotal=sales.reduce((sum,sale)=>sum+returnedAmountForSale(sale),0);
  const grossRevenue=revenue+returnTotal;
  const returnRate=grossRevenue?returnTotal/grossRevenue*100:0;

  const trend=useMemo(()=>{
    const days=period==="all"?14:Math.min(14,Number(period));
    const grouped=new Map();
    for(const sale of allSales){
      if(!belongsToStore(sale,store))continue;
      const key=dayKey(sale.dateISO||sale.date,organizationSettings.timezone);
      if(!key)continue;
      const row=grouped.get(key)||{sales:0,profit:0};
      row.sales+=getSaleNetTotal(sale);
      row.profit+=getSaleProfit(sale);
      grouped.set(key,row);
    }
    const rows=[];
    const todayKey=workspaceDateISO(new Date(),organizationSettings.timezone);
    for(let i=days-1;i>=0;i--){
      const key=shiftDayKey(todayKey,-i);
      const labelDate=new Date(`${key}T12:00:00Z`);
      const row=grouped.get(key)||{sales:0,profit:0};
      rows.push({date:formatWorkspaceDate(labelDate,organizationSettings,{short:true}),sales:row.sales,profit:row.profit});
    }
    return rows;
  },[allSales,period,store,stores,organizationSettings.timezone,organizationSettings.dateFormat]);

  const trendHasActivity=trend.some(row=>Number(row.sales)!==0||Number(row.profit)!==0);

  const topProducts=useMemo(()=>rankProductEvents(sales.map(sale=>({...sale,items:(sale.items||[]).map(item=>({...item,unit:item.unit||item.metadata?.unit||"dona"}))}))),[sales]);

  const expenseBreakdown=useMemo(()=>{
    const map=new Map();
    filteredExpenses.forEach(item=>{const key=item.category||"Boshqa";map.set(key,(map.get(key)||0)+Number(item.amount||0))});
    return [...map.entries()].map(([name,value])=>({name,value})).sort((a,b)=>b.value-a.value).slice(0,5);
  },[filteredExpenses]);

  const branchPerformance=useMemo(()=>activeStores.map(branch=>{
    const branchSales=allSales.filter(sale=>belongsToStore(sale,branch.id)&&(period==="all"||isBetween(sale.dateISO||sale.date,range.startKey,range.endKey,organizationSettings.timezone)));
    return {
      id:branch.id,name:branch.name,transactions:branchSales.filter(sale=>sale._financialType!=="refund").length,
      revenue:branchSales.reduce((sum,sale)=>sum+getSaleNetTotal(sale),0),
      profit:branchSales.reduce((sum,sale)=>sum+getSaleProfit(sale),0),
    };
  }).sort((a,b)=>b.revenue-a.revenue),[activeStores,allSales,period,range,stores,organizationSettings.timezone]);

  const sellerPerformance=useMemo(()=>{
    const map=new Map();
    sales.forEach(sale=>{const name=sale.sellerName||sale.seller||"Noma’lum";const current=map.get(name)||{name,revenue:0,transactions:0};current.revenue+=getSaleNetTotal(sale);current.transactions+=sale._financialType==="refund"?0:1;map.set(name,current)});
    return [...map.values()].sort((a,b)=>b.revenue-a.revenue).slice(0,4);
  },[sales]);

  const peakHour=useMemo(()=>{
    const hours={};sales.forEach(s=>{const hour=String(s.time||"").split(":")[0];if(hour)hours[hour]=(hours[hour]||0)+getSaleNetTotal(s)});
    const best=Object.entries(hours).sort((a,b)=>b[1]-a[1])[0];return best?`${best[0]}:00–${String(Number(best[0])+1).padStart(2,"0")}:00`:"—";
  },[sales]);

  const stockAlerts=[...out.map(p=>({...p,alert:"Tugagan",tone:"danger"})),...low.map(p=>({...p,alert:"Kam qoldiq",tone:"warning"}))].slice(0,6);
  if(summary.aggregate?.cashflow)Object.assign(payment,summary.aggregate.cashflow);
  const loyaltyNet=summary.aggregate?.loyaltyTender?.net;
  const paymentTotal=Math.max(1,payment.cash+payment.card+payment.transfer);
  const salesChange=pct(revenue,previousRevenue);
  const profitChange=pct(netProfit,previousNet);
  const avgChange=pct(average,previousAverage);
  const stockForecast=useMemo(()=>{
    const sold=new Map();
    sales.forEach(sale=>(sale.items||[]).forEach(item=>{const id=String(item.productId||item.id||"");if(!id)return;sold.set(id,(sold.get(id)||0)+Math.max(0,getNetSoldQty(item)))}));
    const days=Math.max(1,period==="all"?30:Number(period)||1);
    return activeInventory.map(product=>{const qty=sold.get(String(product.id))||0;const perDay=qty/days;return {...product,soldQty:qty,daysLeft:perDay>0?Number(product.quantity||0)/perDay:null}}).filter(product=>product.daysLeft!=null&&product.daysLeft<=7).sort((a,b)=>a.daysLeft-b.daysLeft).slice(0,3);
  },[sales,activeInventory,period]);
  const onboarding=onboardingSteps({organization,stores,products:inventoryState,catalogComplete,dailySales,salesHistory,salesVisible:hasPermission('moduleSales',currentUser?.appRole),reportViewed:period==='1'&&!summary.loading&&!summary.error&&Boolean(summary.aggregate),can:permission=>hasPermission(permission,currentUser?.appRole)});
  const showOnboarding=currentUser?.appRole==='OWNER'&&onboarding.some(step=>step.complete!==true);
  const pulse=useMemo(()=>{const items=[];if(!catalogComplete)items.push({tone:"neutral",title:"Qoldiq hali tekshirilmagan",text:"Qoldiq holatini alohida yuklang",path:"/inventory"});if(out.length)items.push({tone:"danger",title:`${out.length} ta mahsulot tugagan`,text:"Savdo yo‘qotmaslik uchun qoldiqni to‘ldiring",path:"/inventory"});if(stockForecast.length)items.push({tone:"warning",title:`${stockForecast.length} ta mahsulot tez tugashi mumkin`,text:`${stockForecast[0].name} · taxminan ${Math.max(1,Math.ceil(stockForecast[0].daysLeft))} kunlik qoldiq`,path:"/inventory"});if(returnRate>=5)items.push({tone:"warning",title:"Qaytarish darajasi yuqori",text:`Tanlangan davrda ${returnRate.toFixed(1)}%`,path:"/analytics"});if(salesChange!=null&&salesChange<=-20)items.push({tone:"info",title:"Savdo pasayishi kuzatildi",text:`Oldingi davrga nisbatan ${Math.abs(Math.round(salesChange))}% past`,path:"/analytics"});if(supplierDebt>0)items.push({tone:"neutral",title:"Ta’minotchi majburiyatlari",text:`Ochiq qarz ${formatPrice(supplierDebt)}`,path:"/suppliers"});return items.slice(0,4)},[catalogComplete,out,stockForecast,returnRate,salesChange,supplierDebt]);

  return <div className="pro-page dashboard-pro">
    {(report.error||summary.error)&&<div className="pro-alert danger" role="alert">{report.error||summary.error}</div>}
    {(report.loading||summary.loading)&&<LoadingNotice>{t("common.reportLoading")}</LoadingNotice>}
    <PageHeader
      title={t("nav.dashboard")}
      subtitle={`${selectedStore?.name||"Barcha filiallar"} · biznes holati va asosiy ko‘rsatkichlar`}
      actions={<div className="dashboard-filters"><PremiumSelect className="pro-select" value={period} onChange={e=>setPeriod(e.target.value)}><option value="1">{t("ui.today")}</option><option value="7">{t("common.sevenDays")}</option><option value="30">{t("common.thirtyDays")}</option><option value="all">{t("common.allPeriods")}</option></PremiumSelect><PremiumSelect className="pro-select" value={store} onChange={e=>setStore(e.target.value)}><option value="all">{t("common.allBranches")}</option>{activeStores.map(s=><option key={s.id} value={s.id}>{s.name}</option>)}</PremiumSelect></div>}
    />

    {trial&&<section className="pro-card dashboard-trial-banner" aria-label={t("report.trialStatus")}><div><strong>{trial.active?'Bepul sinov davom etmoqda':'Bepul sinov muddati tugagan'}</strong><p>{trial.active?`Sinov tugashiga ${trial.days} kun qoldi. Tanlangan tarif limitlari amal qiladi.`:'Ma’lumotlaringiz saqlanadi; yozish ruxsatini tiklash uchun tarif holatini tekshiring.'}</p></div>{hasPermission('moduleBilling',currentUser?.appRole)&&<Link className="pro-btn secondary" to="/billing">{t("report.viewPlan")} <FiArrowRight/></Link>}</section>}
    <div className="dashboard-kpis">
      <StatCard icon={FiTrendingUp} label={t("nav.sales")} value={formatPrice(revenue)} hint={`${transactions} ta tranzaksiya`} tone="blue" trend={period!=="all"?{label:formatPct(salesChange),tone:salesChange==null?"neutral":salesChange>=0?"up":"down"}:null}/>
      <StatCard icon={FiDollarSign} label={t("finance.calculatedResult")} value={profitTrusted?formatPrice(netProfit):"—"} hint={profitTrusted?`Xarajat: ${formatPrice(expenseTotal)} · Sof foyda emas`:"Tannarx yoki hisobot dalillari yetarli emas"} tone="green" trend={profitTrusted&&period!=="all"?{label:formatPct(profitChange),tone:profitChange==null?"neutral":profitChange>=0?"up":"down"}:null}/>
      <StatCard icon={FiShoppingBag} label={t("finance.averageCheck")} value={formatPrice(average)} hint={`${transactions} ta chek`} tone="purple" trend={period!=="all"?{label:formatPct(avgChange),tone:avgChange==null?"neutral":avgChange>=0?"up":"down"}:null}/>
      <StatCard icon={FiActivity} label="Yalpi marja" value={profitTrusted?`${margin.toFixed(1)}%`:"—"} hint={profitTrusted?formatPrice(grossProfit):"Tannarx dalillari yetarli emas"} tone="teal"/>
      <StatCard icon={FiPackage} label={t("report.inventoryValue")} value={catalogComplete?formatPrice(inventoryValue):"—"} hint={catalogComplete?`${low.length} kam · ${out.length} tugagan`:"Qoldiq hali yuklanmagan"} tone="orange"/>
      <StatCard icon={FiRotateCcw} label={t("history.refund")} value={formatPrice(returnTotal)} hint={`${scopedReturns.length} ta · ${returnRate.toFixed(1)}%`} tone="red"/>
    </div>

    {showOnboarding&&<section className="pro-card dashboard-onboarding" aria-label={t("report.initialSetup")}><div className="pro-card-head"><div><h2>{t("report.firstSteps")}</h2><p>${onboarding.filter(step=>step.complete===true).length} / 4 qadam bajarildi · faqat haqiqiy, yuklangan ma’lumot asosida</p></div></div><div className="dashboard-onboarding-grid">{onboarding.map(step=><div key={step.id} className={step.complete===true?'is-complete':''}><span className="dashboard-onboarding-mark" aria-hidden="true">{step.complete===true?'✓':'○'}</span><div><strong>{step.title}</strong><small>{step.complete===null?'Holatni tekshirish uchun ma’lumot yoki ruxsat kerak':step.complete===true?'Bajarilgan':step.detail}</small></div>{step.enabled&&(step.id==='report'?<button type="button" className="pro-btn secondary" onClick={()=>setPeriod('1')}>{t("report.today")} <FiArrowRight/></button>:<Link className="pro-btn secondary" to={step.path}>{t("report.open")} <FiArrowRight/></Link>)}</div>)}</div></section>}
    <section className="pro-card dashboard-quick-links" aria-label={t("report.dailyControl")}><div className="pro-card-head"><div><h2>{t("report.dailyControl")}</h2><p>{t("report.dailyHint")}</p></div></div><div className="dashboard-quick-grid">
     {hasPermission('moduleInventory',currentUser?.appRole)&&<Link to="/inventory?status=low"><FiPackage/><strong>{catalogComplete?`${low.length} ta kam qoldiq`:'Qoldiq tekshirilmoqda'}</strong><small>{t("report.lowProducts")}</small><FiArrowRight/></Link>}
     {hasPermission('moduleSales',currentUser?.appRole)&&<Link to="/customers?filter=debtors"><FiCreditCard/><strong>{currentUser?.appRole==='OWNER'&&customerBalance!==null?`Qarz balansi: ${formatPrice(customerBalance)}`:"Mijoz qarzlari"}</strong><small>{currentUser?.appRole==='OWNER'?"Barcha filiallar · qarzdorlar ro‘yxati":"Qarzdorlar ro‘yxati"}</small><FiArrowRight/></Link>}
     {hasPermission('moduleShifts',currentUser?.appRole)&&<Link to="/shifts"><FiActivity/><strong>{activeShift?.id?'Smena ochiq':'Smena ochilmagan'}</strong><small>{t("report.cashShifts")}</small><FiArrowRight/></Link>}
     {hasPermission('moduleHistory',currentUser?.appRole)&&<Link to={`/history?from=${range.startKey}&to=${range.endKey}`}><FiShoppingBag/><strong>{t("report.dailyHistory")}</strong><small>{t("report.periodSales")}</small><FiArrowRight/></Link>}
    </div></section>

    <section className="pro-card zenix-pulse"><div className="pro-card-head"><div><h2>Zenix Pulse</h2><p>{pulse.length?`${pulse.length} ta e’tibor talab qiladigan signal`:"Biznesning asosiy ko‘rsatkichlari me’yorda"}</p></div><StatusBadge tone={pulse.some(x=>x.tone==="danger")?"danger":pulse.length?"warning":"success"}>{pulse.length?"E’tibor kerak":"Hammasi joyida"}</StatusBadge></div>{pulse.length?<div className="pulse-grid">{pulse.map((item,index)=><Link to={item.path} className={`pulse-item ${item.tone}`} key={`${item.title}-${index}`}><span><strong>{item.title}</strong><small>{item.text}</small></span><FiArrowRight/></Link>)}</div>:<div className="dashboard-empty compact"><FiActivity/> {t("report.noCritical")}</div>}</section>

    <div className="dashboard-main-grid">
      <section className="pro-card dashboard-chart">
        <div className="pro-card-head"><div><h2>{t("report.salesTrend")}</h2><p>{period==="all"?"Barcha davr summalari · grafik oxirgi 14 kunni ko‘rsatadi.":profitTrusted?"Kunlik savdo va hisoblangan foyda o‘zgarishi.":"Kunlik savdo dinamikasi; tannarx to‘liq emas."}</p></div><div className="chart-legend"><span><i className="sales"/>{t("nav.sales")}</span>{profitTrusted&&<span><i className="profit"/>{t("report.calculatedProfit")}</span>}</div></div>
        <div className={`dashboard-chart-area ${!report.loading&&!report.error&&!trendHasActivity?"is-empty":""}`}>{!report.loading&&!report.error&&!trendHasActivity?<div className="dashboard-chart-empty" role="status"><FiTrendingUp aria-hidden="true"/><strong>{t("report.noTrend")}</strong><span>{t("report.trendHint")}</span>{hasPermission('moduleSales',currentUser?.appRole)&&<Link className="pro-btn primary" to="/sales">{t("report.firstSale")} <FiArrowRight/></Link>}</div>:<ResponsiveChart><AreaChart data={trend} margin={{left:2,right:4,top:10,bottom:0}}><defs><linearGradient id="salesFill" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="var(--primary)" stopOpacity=".18"/><stop offset="100%" stopColor="var(--primary)" stopOpacity="0"/></linearGradient><linearGradient id="profitFill" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#6c927b" stopOpacity=".12"/><stop offset="100%" stopColor="#6c927b" stopOpacity="0"/></linearGradient></defs><CartesianGrid vertical={false} stroke="var(--border)" strokeDasharray="2 7"/><XAxis dataKey="date" tickLine={false} axisLine={false} tick={{fill:"var(--muted)",fontSize:11}}/><YAxis tickFormatter={formatChartTick} tickLine={false} axisLine={false} width={48} tick={{fill:"var(--muted)",fontSize:10}}/><Tooltip formatter={v=>formatPrice(v)} contentStyle={{border:"1px solid var(--border)",borderRadius:14,background:"var(--card-bg)",boxShadow:"var(--shadow-soft)"}}/><Area type="monotone" dataKey="sales" stroke="var(--primary)" fill="url(#salesFill)" strokeWidth={2.3} dot={false}/>{profitTrusted&&<Area type="monotone" dataKey="profit" stroke="#6c927b" fill="url(#profitFill)" strokeWidth={1.8} dot={false}/>}</AreaChart></ResponsiveChart>}</div>
      </section>

      <section className="pro-card dashboard-payment"><div className="pro-card-head"><div><h2>{t("common.payments")}</h2><p>{t("report.moneyHint")}</p></div><FiCreditCard/></div>{[["Naqd",payment.cash,"cash"],["Karta",payment.card,"card"],["O‘tkazma",payment.transfer,"transfer"]].map(([label,value,tone])=><div className="pay-row" key={label}><div><span>{label}</span><strong>{formatPrice(value)}</strong></div><div className="pay-bar"><i className={tone} style={{width:`${Math.round(value/paymentTotal*100)}%`}}/></div><small>{Math.round(value/paymentTotal*100)}%</small></div>)}{loyaltyNet!==undefined&&<div className="payment-insight"><span>{t("report.netBonus")}</span><strong>{formatPrice(loyaltyNet)}</strong></div>}<div className="payment-insight"><span>{t("report.peakTime")}</span><strong>{peakHour}</strong></div></section>
    </div>

    <div className="dashboard-insight-grid">
      <section className="pro-card top-products-card"><div className="pro-card-head"><div><h2>{t("report.topProfitable")}</h2><p>{t("report.topProfitableHint")}</p></div><Link to="/analytics">{t("common.details")} <FiArrowRight/></Link></div>{topProducts.length?<div className="top-product-list">{topProducts.map((item,index)=><div key={item.id}><span className="rank">{String(index+1).padStart(2,"0")}</span><span><strong>{item.name}</strong><small>{item.qty} {item.unit}{profitTrusted?` · hisoblangan foyda ${formatPrice(item.profit)}`:" · tannarxni tekshiring"}</small></span><b>{formatPrice(item.revenue)}</b></div>)}</div>:<div className="dashboard-empty"><FiShoppingBag/> {t("report.noBranchSales")}</div>}</section>

      <section className="pro-card dashboard-alerts"><div className="pro-card-head"><div><h2>{t("report.stockAlerts")}</h2><p>{t("report.stockAttention")}</p></div><Link to="/inventory">{t("nav.inventory")} <FiArrowRight/></Link></div>{!catalogComplete?<div className="dashboard-empty" role="status"><FiPackage/> {catalogError||"Qoldiq hali yuklanmagan."}<button className="pro-btn secondary" onClick={()=>{void ensureCatalog().catch(()=>{})}}>{t("report.loadStock")}</button></div>:stockAlerts.length?<div className="alert-list">{stockAlerts.map(p=><div key={p.id}><span className={`alert-icon ${p.tone}`}><FiAlertTriangle/></span><span><strong>{p.name}</strong><small>{p.sku} · {p.quantity} {p.unit||"dona"}</small></span><StatusBadge tone={p.tone}>{p.alert}</StatusBadge></div>)}</div>:<div className="dashboard-empty"><FiPackage/> {t("report.noStockIssues")}</div>}</section>
    </div>

    <div className="dashboard-analysis-grid">
      <section className="pro-card breakdown-card"><div className="pro-card-head"><div><h2>{t("report.expenseStructure")}</h2><p>{t("report.expenseHint")}</p></div><strong>{formatPrice(expenseTotal)}</strong></div>{expenseBreakdown.length?<div className="breakdown-list">{expenseBreakdown.map(item=><div key={item.name}><div><span>{item.name}</span><b>{formatPrice(item.value)}</b></div><div className="breakdown-bar"><i style={{width:`${expenseTotal?Math.max(4,Math.round(item.value/expenseTotal*100)):0}%`}}/></div><small>{expenseTotal?Math.round(item.value/expenseTotal*100):0}%</small></div>)}</div>:<div className="dashboard-empty compact"><FiCreditCard/> {t("report.noExpenses")}</div>}</section>
      <section className="pro-card branch-performance-card"><div className="pro-card-head"><div><h2>{t("report.branches")}</h2><p>{t("report.branchesHint")}</p></div><StatusBadge tone="neutral">{activeStores.length} filial</StatusBadge></div><div className="branch-performance-list">{branchPerformance.map(branch=><button key={branch.id} className={branch.id===store?"active":""} onClick={()=>setStore(branch.id)}><span><strong>{branch.name}</strong><small>{branch.transactions} ta savdo{profitTrusted?` · hisoblangan foyda ${formatPrice(branch.profit)}`:""}</small></span><b>{formatPrice(branch.revenue)}</b></button>)}</div></section>
      <section className="pro-card seller-performance-card"><div className="pro-card-head"><div><h2>{t("report.sellers")}</h2><p>{t("report.sellersHint")}</p></div><Link to="/seller-analytics">{t("common.details")} <FiArrowRight/></Link></div>{sellerPerformance.length?<div className="seller-performance-list">{sellerPerformance.map((seller,index)=><div key={seller.name}><span className="rank">{index+1}</span><span><strong>{seller.name}</strong><small>{seller.transactions} ta tranzaksiya</small></span><b>{formatPrice(seller.revenue)}</b></div>)}</div>:<div className="dashboard-empty compact"><FiShoppingBag/> {t("report.noSellerStats")}</div>}</section>
    </div>

    <section className="pro-card dashboard-health"><div className="pro-card-head"><div><h2>{t("report.businessHealth")}</h2><p>{t("report.ownerHint")}</p></div><FiRefreshCw/></div><div className="health-grid"><div><span>{t("report.supplierDebt")}</span><strong>{formatPrice(supplierDebt)}</strong><small><FiTruck/> {suppliers.filter(s=>!s.archived).length} ta ta’minotchi</small></div><div><span>{t("report.calculatedGross")}</span><strong>{profitTrusted?formatPrice(grossProfit):"—"}</strong><small>{profitTrusted?`${margin.toFixed(1)}% hisoblangan marja`:"Tannarx dalillari yetarli emas"}</small></div><div><span>{t("report.refundRate")}</span><strong>{returnRate.toFixed(1)}%</strong><small>{scopedReturns.length} ta qaytarish</small></div><div><span>{t("report.stockIssue")}</span><strong>{catalogComplete?low.length+out.length:"—"}</strong><small>{catalogComplete?`${out.length} ta tugagan`:"Qoldiq tekshirilmagan"}</small></div></div></section>
  </div>;
}
export default Dashboard;
