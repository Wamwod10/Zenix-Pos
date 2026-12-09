import {useLocale} from "../../i18n/LocaleContext";
import {localizedAuthError} from "../../i18n/authErrors";
import {newPasswordError} from '../../utils/passwordPolicy';
import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { FiCheckCircle, FiEye, FiEyeOff, FiLock, FiShield } from "react-icons/fi";
import { useAuth } from "../../context/AuthContext";
import { ROLES } from "../../config/roles";
import "./login.scss";

const landingFor = (role) => {
  if ([ROLES.CASHIER, ROLES.SALES].includes(role)) return "/sales";
  if (role === ROLES.WAREHOUSE) return "/inventory";
  if (role === ROLES.PLATFORM_ADMIN) return "/platform";
  return "/";
};

export default function ChangePassword(){
  const {t,locale}=useLocale();
  const navigate=useNavigate();
  const {currentUser,changeCurrentPassword}=useAuth();
  const [form,setForm]=useState({current:"",next:"",confirm:""});
  const [show,setShow]=useState(false);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState("");

  const submit=async(event)=>{
    event.preventDefault();
    if(busy)return;
    const policyError=newPasswordError(form.next,8,locale);if(policyError){setError(policyError);return}
    if(form.next!==form.confirm){setError(t("auth.mismatch"));return;}
    if(form.next===form.current){setError(t("auth.mustDiffer"));return;}
    setBusy(true);setError("");
    const result=await changeCurrentPassword({currentPassword:form.current,newPassword:form.next});
    setBusy(false);
    if(!result.success){setError(localizedAuthError(locale,result,"auth.changeFailed"));return;}
    navigate(landingFor(currentUser?.appRole),{replace:true});
  };

  return <main className="auth-page password-change-page">
    <section className="auth-showcase password-showcase" aria-label={t("auth.securityLabel")}>
      <div className="auth-brand"><span className="auth-brand-mark"><img src="/zenix-logo.png" alt="" width="42" height="42" aria-hidden="true"/></span><span>ZENIX POS</span></div>
      <div className="auth-showcase-copy"><span className="auth-kicker">{t("auth.security")}</span><h1>{t("auth.replaceTemporary")}</h1><p>{t("auth.firstOnly")}</p></div>
      <div className="password-security-list"><span><FiShield/><b>{t("auth.accountYours")}</b></span><span><FiCheckCircle/><b>{t("auth.minimumEight")}</b></span><span><FiLock/><b>{t("auth.passwordPrivate")}</b></span></div>
    </section>
    <section className="auth-form-side">
      <div className="auth-card">
        <div className="auth-mobile-brand"><span className="auth-brand-mark"><img src="/zenix-logo.png" alt="" width="42" height="42" aria-hidden="true"/></span><strong>ZENIX POS</strong></div>
        <div className="auth-title"><span>{t("auth.firstLogin")}</span><h2>{t("auth.updatePassword")}</h2><p>{t("auth.changeGreeting",{name:currentUser?.name||t("auth.employee")})}</p></div>
        {error&&<div className="auth-error" role="alert">{error}</div>}
        <form onSubmit={submit}>
          <label className="auth-field"><span>{t("auth.temporaryPassword")}</span><div className="auth-input"><FiLock/><input autoFocus type={show?"text":"password"} value={form.current} onChange={(e)=>setForm(v=>({...v,current:e.target.value}))} autoComplete="current-password"/><button className="auth-eye" type="button" aria-label={show?t("auth.hidePassword"):t("auth.showPassword")} onClick={()=>setShow(v=>!v)}>{show?<FiEyeOff/>:<FiEye/>}</button></div></label>
          <label className="auth-field"><span>{t("auth.newPassword")}</span><div className="auth-input"><FiLock/><input type={show?"text":"password"} value={form.next} onChange={(e)=>setForm(v=>({...v,next:e.target.value}))} autoComplete="new-password"/></div></label>
          <label className="auth-field"><span>{t("auth.repeatNew")}</span><div className="auth-input"><FiLock/><input type={show?"text":"password"} value={form.confirm} onChange={(e)=>setForm(v=>({...v,confirm:e.target.value}))} autoComplete="new-password"/></div></label>
          <button className="auth-submit" disabled={busy||!form.current||!form.next||!form.confirm}>{busy?t("auth.saving"):t("auth.saveContinue")}</button>
        </form>
      </div>
    </section>
  </main>;
}
