import {useLocale} from "../i18n/LocaleContext";
import {FiCheck,FiShield} from 'react-icons/fi';
import {annualSaving,RESOURCE_LABELS} from '../utils/subscription';
import {formatPrice} from '../utils/formatPrice';
export default function SubscriptionPlans({plans=[],value,onChange,interval='MONTHLY',disabled=false,registration=false}){
  const {t,locale}=useLocale();
  const options=['START','BUSINESS','PREMIUM'].map(code=>plans.find(p=>p.code===code)||{code,label:{START:'Start',BUSINESS:'Business',PREMIUM:'Premium'}[code]});
  return <div className="pricing-grid subscription-plan-grid" role="radiogroup" aria-label={t("billing.selectPlan")}>{options.map(plan=><label key={plan.code} className={`pricing-card ${plan.code==='BUSINESS'?'featured':''} ${value===plan.code?'selected':''}`}>
    {plan.code==='BUSINESS'&&<span className="best-badge">{t("billing.recommended")}</span>}
    <div className="pricing-top"><span>{plan.label}</span><input type="radio" name="planCode" value={plan.code} checked={value===plan.code} onChange={()=>onChange(plan.code)} disabled={disabled||!plan.prices} aria-label={plan.label}/></div>
    {plan.prices?<><strong>{formatPrice(plan.prices[interval],'UZS',locale)}</strong><small>/{interval==='ANNUAL'?t("billing.year"):t("billing.month")}</small>
    {interval==='ANNUAL'&&<div className="saving-pill">{t("billing.saving",{amount:formatPrice(annualSaving(plan).amount,"UZS",locale),percent:annualSaving(plan).percent})}</div>}
    <ul>{Object.keys(RESOURCE_LABELS).map((key)=><li key={key}><FiCheck/> {t("resource."+key)}: {plan.limits[key]??t("billing.unlimited")}</li>)}<li><FiShield/> {plan.limits.aiRequests?t("billing.aiRequests",{count:plan.limits.aiRequests}):t("billing.noAI")}</li><li><FiCheck/>{t("billing.standardModules")}</li></ul></>:<small>{t("billing.loadingPlans")}</small>}
    {registration&&<p className="subscription-trial-note">{t("billing.trialNote")}</p>}
  </label>)}</div>;
}
