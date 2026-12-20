import {useLocale} from "../../i18n/LocaleContext";
import { useMemo, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import {
  FiArchive, FiBookOpen, FiBriefcase, FiCreditCard, FiHelpCircle, FiPackage,
  FiSearch, FiSettings, FiShoppingCart, FiTruck, FiUsers, FiCheckCircle, FiCircle,
} from "react-icons/fi";
import { PageHeader } from "../../components/Ui";
import { useStore } from "../../context/StoreContext";
import "./helpCenter.scss";

const guideDefinitions = [
  { id:"start", icon:FiBookOpen, title:"help.guide.start.title", description:"help.guide.start.description", route:"/settings", tags:"boshlash onboarding sozlash", steps:["help.guide.start.step1","help.guide.start.step2","help.guide.start.step3","help.guide.start.step4"] },
  { id:"sale", icon:FiShoppingCart, title:"help.guide.sale.title", description:"help.guide.sale.description", route:"/sales", tags:"pos savdo barcode karta naqd split", steps:["help.guide.sale.step1","help.guide.sale.step2","help.guide.sale.step3","help.guide.sale.step4","help.guide.sale.step5"] },
  { id:"receive", icon:FiArchive, title:"help.guide.receive.title", description:"help.guide.receive.description", route:"/inventory", tags:"ombor kirim qabul tovar", steps:["help.guide.receive.step1","help.guide.receive.step2","help.guide.receive.step3","help.guide.receive.step4","help.guide.receive.step5"] },
  { id:"quick-receive", icon:FiPackage, title:"help.guide.quick-receive.title", description:"help.guide.quick-receive.description", route:"/inventory", tags:"tezkor bulk ko‘p mahsulot", steps:["help.guide.quick-receive.step1","help.guide.quick-receive.step2","help.guide.quick-receive.step3","help.guide.quick-receive.step4","help.guide.quick-receive.step5"] },
  { id:"products", icon:FiPackage, title:"help.guide.products.title", description:"help.guide.products.description", route:"/products", tags:"mahsulot katalog sku narx barcode", steps:["help.guide.products.step1","help.guide.products.step2","help.guide.products.step3"] },
  { id:"document-import", icon:FiArchive, title:"help.guide.document-import.title", description:"help.guide.document-import.description", route:"/inventory", tags:"pdf excel csv xlsx import hujjat nakladnoy", steps:["help.guide.document-import.step1","help.guide.document-import.step2","help.guide.document-import.step3","help.guide.document-import.step4","help.guide.document-import.step5"] },
  { id:"return", icon:FiShoppingCart, title:"help.guide.return.title", description:"help.guide.return.description", route:"/history", tags:"qaytarish refund return savdo tarix", steps:["help.guide.return.step1","help.guide.return.step2","help.guide.return.step3","help.guide.return.step4","help.guide.return.step5"] },
  { id:"transfer", icon:FiTruck, title:"help.guide.transfer.title", description:"help.guide.transfer.description", route:"/inventory", tags:"transfer filial ombor tasdiqlash", steps:["help.guide.transfer.step1","help.guide.transfer.step2","help.guide.transfer.step3","help.guide.transfer.step4"] },
  { id:"count", icon:FiArchive, title:"help.guide.count.title", description:"help.guide.count.description", route:"/inventory", tags:"inventarizatsiya sanash qoldiq revision", steps:["help.guide.count.step1","help.guide.count.step2","help.guide.count.step3","help.guide.count.step4"] },
  { id:"supplier", icon:FiTruck, title:"help.guide.supplier.title", description:"help.guide.supplier.description", route:"/suppliers", tags:"ta’minotchi qarz nakladnoy", steps:["help.guide.supplier.step1","help.guide.supplier.step2","help.guide.supplier.step3"] },
  { id:"shift", icon:FiBriefcase, title:"help.guide.shift.title", description:"help.guide.shift.description", route:"/shifts", tags:"smena kassa haqiqiy naqd", steps:["help.guide.shift.step1","help.guide.shift.step2","help.guide.shift.step3","help.guide.shift.step4"] },
  { id:"employees", icon:FiUsers, title:"help.guide.employees.title", description:"help.guide.employees.description", route:"/settings", tags:"xodim rol ruxsat", steps:["help.guide.employees.step1","help.guide.employees.step2","help.guide.employees.step3","help.guide.employees.step4"] },
  { id:"billing", icon:FiCreditCard, title:"help.guide.billing.title", description:"help.guide.billing.description", route:"/billing", tags:"tarif to‘lov litsenziya", steps:["help.guide.billing.step1","help.guide.billing.step2","help.guide.billing.step3","help.guide.billing.step4","help.guide.billing.step5"] },
  { id:"expenses", icon:FiCreditCard, title:"help.guide.expenses.title", description:"help.guide.expenses.description", route:"/expenses", tags:"xarajat kassa chiqim chek", steps:["help.guide.expenses.step1","help.guide.expenses.step2","help.guide.expenses.step3","help.guide.expenses.step4"] },
  { id:"analytics", icon:FiBookOpen, title:"help.guide.analytics.title", description:"help.guide.analytics.description", route:"/analytics", tags:"analitika hisobot foyda savdo dashboard", steps:["help.guide.analytics.step1","help.guide.analytics.step2","help.guide.analytics.step3","help.guide.analytics.step4"] },
  { id:"telegram", icon:FiHelpCircle, title:"help.guide.telegram.title", description:"help.guide.telegram.description", route:"/settings", tags:"telegram bot guruh ulash", steps:["help.guide.telegram.step1","help.guide.telegram.step2","help.guide.telegram.step3","help.guide.telegram.step4","help.guide.telegram.step5"] },
  { id:"settings", icon:FiSettings, title:"help.guide.settings.title", description:"help.guide.settings.description", route:"/settings", tags:"sozlamalar telegram chek interfeys", steps:["help.guide.settings.step1","help.guide.settings.step2","help.guide.settings.step3"] },
];

function HelpCenter(){
  const {t}=useLocale();
  const guides=useMemo(()=>guideDefinitions.map(g=>({...g,title:t(g.title),description:t(g.description),steps:g.steps.map(key=>t(key))})),[t]);
  const navigate=useNavigate();
  const location=useLocation();
  const {stores,employees,stockMovements,dailySales,salesHistory,telegramSettings,workspaceSettings}=useStore();
  const params=new URLSearchParams(location.search);
  const fromRoute=params.get("from")||"";
  const contextual=guides.find((guide)=>fromRoute&&guide.route===fromRoute);
  const [search,setSearch]=useState("");
  const [active,setActive]=useState(contextual?.id||"start");
  const filtered=useMemo(()=>{const q=search.trim().toLowerCase();return q?guides.filter(g=>`${g.title} ${g.description} ${g.tags} ${g.steps.join(" ")}`.toLowerCase().includes(q)):guides},[search,guides]);
  const selected=guides.find(g=>g.id===active)||filtered[0]||guides[0];
  const SelectedIcon=selected.icon;
  const anyTelegram=Object.values(telegramSettings?.connections||{}).some((item)=>item?.connected)||telegramSettings?.connected;
  const onboarding=[
    {id:"store",label:t("help.prepareStore"),done:stores.some((item)=>item.active!==false),path:"/settings"},
    {id:"employee",label:t("help.addEmployee"),done:employees.length>1,path:"/settings"},
    {id:"receive",label:t("help.firstReceive"),done:(stockMovements||[]).some((item)=>item.type==="receive"||item.type==="adjust"),path:"/inventory?receive=1"},
    {id:"sale",label:t("help.firstSale"),done:(dailySales?.length||0)>0||(salesHistory?.length||0)>0,path:"/sales"},
    {id:"receipt",label:t("help.checkReceipt"),done:Boolean(workspaceSettings?.receipt?.width&&workspaceSettings?.receipt?.footer),path:"/settings"},
    {id:"telegram",label:t("help.connectTelegram"),done:Boolean(anyTelegram),path:"/settings"},
  ];
  const onboardingDone=onboarding.filter((item)=>item.done).length;
  const showGuide=()=>navigate(`${selected.route}${selected.route.includes("?")?"&":"?"}guide=${encodeURIComponent(selected.id)}`);
  return <div className="pro-page help-center-page">
    <PageHeader title={t("help.title")} subtitle={t("help.subtitle")}/>
    <section className="help-hero pro-card"><div><span className="help-hero-icon"><FiHelpCircle/></span><div><h2>{t("help.question")}</h2><p>{t("help.searchHint")}</p></div></div><label className="help-search"><FiSearch/><input value={search} onChange={e=>setSearch(e.target.value)} placeholder={t("help.placeholder")}/></label></section>
    <section className="help-onboarding pro-card"><div className="help-onboarding-head"><span><strong>{t("help.checklist")}</strong><small>{t("help.progress",{done:onboardingDone,total:onboarding.length})}</small></span><div><i style={{width:`${Math.round(onboardingDone/onboarding.length*100)}%`}}/></div></div><div className="help-onboarding-list">{onboarding.map((item)=>{const Icon=item.done?FiCheckCircle:FiCircle;return <button type="button" key={item.id} className={item.done?"done":""} onClick={()=>navigate(item.path)}><Icon/><span>{item.label}</span></button>})}</div></section>
    <div className="help-layout">
      <aside className="help-nav pro-card">{filtered.length?filtered.map(g=>{const Icon=g.icon;return <button key={g.id} className={selected.id===g.id?"active":""} onClick={()=>setActive(g.id)}><span><Icon/></span><div><strong>{g.title}</strong><small>{g.description}</small></div></button>}):<div className="help-empty">{t("help.notFound")}</div>}</aside>
      <section className="help-guide pro-card"><div className="help-guide-head"><span><SelectedIcon/></span><div><h2>{selected.title}</h2><p>{selected.description}</p></div><div className="help-guide-actions"><button className="pro-btn secondary" onClick={()=>navigate(selected.route)}>{t("help.openModule")}</button><button className="pro-btn primary" onClick={showGuide}>{t("help.showGuide")}</button></div></div><div className="help-steps">{selected.steps.map((step,index)=><div key={step}><b>{index+1}</b><span><strong>{t("help.step",{count:index+1})}</strong><p>{step}</p></span></div>)}</div><div className="help-tip"><FiBookOpen/><span><strong>{t("help.tip")}</strong><p>{t("help.tipDetail")}</p></span></div></section>
    </div>
  </div>;
}
export default HelpCenter;
