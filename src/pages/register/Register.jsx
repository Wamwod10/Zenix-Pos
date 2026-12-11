import {useLocale} from "../../i18n/LocaleContext";
import {localizedAuthError} from "../../i18n/authErrors";
import {newPasswordError} from '../../utils/passwordPolicy';
import SubscriptionPlans from '../../components/SubscriptionPlans';
import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { FiBarChart2, FiBriefcase, FiCheckCircle, FiEye, FiEyeOff, FiLock, FiPhone, FiShield, FiShoppingCart, FiUser } from "react-icons/fi";
import { useAuth } from "../../context/AuthContext";
import { formatUzPhone } from "../../utils/phone";
import { api } from "../../services/apiClient";
import { registrationFieldErrors } from "../../utils/registrationErrors";
import { canRegisterTrial, otpPhone, otpRemaining, trialRequiresOtp } from "../../utils/registrationOtp";
import "../login/login.scss";
import "./registerOtp.scss";


function Register(){
  const {t,locale}=useLocale();
  const otpMessage=error=>localizedAuthError(locale,error,"register.otpFailed");
  const { register, isLoginTaken } = useAuth();
  const navigate = useNavigate();
  const [form,setForm]=useState({businessName:"",ownerName:"",phone:"+998 ",login:"",password:"",startOption:"TRIAL",planCode:"BUSINESS"});
  const [errors,setErrors]=useState({});
  const [submitting,setSubmitting]=useState(false);
  const [showPassword,setShowPassword]=useState(false);
  const [challenge,setChallenge]=useState(null);
  const [proof,setProof]=useState(null);
  const [code,setCode]=useState("");
  const [otpError,setOtpError]=useState("");
  const [otpBusy,setOtpBusy]=useState(false);
  const [now,setNow]=useState(Date.now());
  const [policy,setPolicy]=useState(null);
  const [previewInterval,setPreviewInterval]=useState('MONTHLY');
  const [policyError,setPolicyError]=useState(false);
  const [serverOffset,setServerOffset]=useState(0);
  const loadPolicy=async()=>{
    setPolicyError(false);
    try{const value=await api.get('/api/auth/registration-config');
      if(typeof value?.phoneVerificationRequired!=='boolean'||!Array.isArray(value.plans)||value.plans.length!==3)throw new Error('Invalid registration policy');
      setServerOffset(Number.isFinite(Date.parse(value.serverTime))?Date.parse(value.serverTime)-Date.now():0);setPolicy(value);
    }catch{setPolicy(null);setPolicyError(true)}
  };
  useEffect(()=>{loadPolicy()},[]);
  const requiresOtp=trialRequiresOtp(policy,now+serverOffset);
  const phoneRef=useRef(form.phone);
  useEffect(()=>{if(!challenge&&!proof&&!policy?.temporaryUntil)return;const timer=setInterval(()=>setNow(Date.now()),1000);return()=>clearInterval(timer)},[challenge,proof,policy]);
  const verified=canRegisterTrial(proof,form.phone,now);
  const cooldown=otpRemaining(challenge?.resendAt,now);
  const expired=Boolean(challenge)&&otpRemaining(challenge.expiresAt,now)===0;
  const sendOtp=async()=>{
    const phone=otpPhone(form.phone);
    if(!phone){setOtpError(t("register.phoneRequired"));return}
    if(otpBusy||cooldown)return;
    setOtpBusy(true);setOtpError("");setProof(null);
    try{const result=await api.post("/api/auth/otp/request",{phone});if(otpPhone(phoneRef.current)===phone){setChallenge({...result,phone});setCode("");setNow(Date.now())}}
    catch(error){if(otpPhone(phoneRef.current)===phone)setOtpError(otpMessage(error))}
    finally{setOtpBusy(false)}
  };
  const verifyOtp=async()=>{
    if(otpBusy||!challenge||expired||!/^\d{6}$/.test(code))return;
    const phone=otpPhone(form.phone);setOtpBusy(true);setOtpError("");
    try{const result=await api.post("/api/auth/otp/verify",{challengeId:challenge.challengeId,phone,code});if(otpPhone(phoneRef.current)===phone){setProof({...result,phone});setCode("");setNow(Date.now())}}
    catch(error){if(otpPhone(phoneRef.current)===phone)setOtpError(otpMessage(error))}
    finally{setOtpBusy(false)}
  };
  const strength=useMemo(()=>{const p=form.password;let score=0;if(p.length>=8)score++;if(/[A-ZА-Я]/.test(p))score++;if(/\d/.test(p))score++;if(/[^\w\s]/.test(p))score++;return score},[form.password]);
  const set=(key,value)=>{if(key==="phone"){phoneRef.current=value;if(otpPhone(value)!==otpPhone(form.phone)){setChallenge(null);setProof(null);setCode("");setOtpError("")}}setForm(prev=>({...prev,[key]:value}));setErrors(prev=>({...prev,[key]:"",form:""}))};
  const validate=()=>{
    const next={};
    if(form.businessName.trim().length<2)next.businessName=t("register.businessRequired");
    if(form.ownerName.trim().length<2)next.ownerName=t("register.ownerRequired");
    if(form.phone.replace(/\D/g,"").length!==12)next.phone=t("register.phoneRequired");
    if(form.login.trim().length<3)next.login=t("register.loginMin");
    else if(isLoginTaken(form.login))next.login=t("register.loginTaken");
    const passwordError=newPasswordError(form.password,8,locale);if(passwordError)next.password=passwordError;
    setErrors(next);return Object.keys(next).length===0;
  };
  const submit=async(e)=>{e.preventDefault();if(submitting||!validate())return;if(form.startOption==="TRIAL"&&(!policy||(requiresOtp&&!canRegisterTrial(proof,form.phone)))){setOtpError(t("register.trialOtp"));return}setSubmitting(true);const result=await register({...form,registrationToken:form.startOption==="TRIAL"&&requiresOtp?proof?.registrationToken:undefined});if(!result.success){if(result.code==='OTP_REQUIRED')loadPolicy();setErrors(registrationFieldErrors(result,locale));setSubmitting(false);return}navigate(form.startOption==="TRIAL"?"/":"/activation")};
  return <main className="auth-page register-auth">
    <section className="auth-showcase">
      <div className="auth-brand"><span className="auth-brand-mark"><img src="/zenix-logo.png" alt="" width="42" height="42" aria-hidden="true"/></span><span>ZENIX POS</span></div>
      <div className="auth-showcase-copy"><span className="auth-kicker">{t("register.trial")}</span><h1>{t("register.tryPeriod")}</h1><p>{t("register.showcase")}</p></div>
      <div className="auth-feature-list"><div><FiShoppingCart/><span><strong>{t("group.sales")}</strong><small>{t("register.fastPayments")}</small></span></div><div><FiBarChart2/><span><strong>{t("group.management")}</strong><small>{t("register.management")}</small></span></div><div><FiShield/><span><strong>{t("register.control")}</strong><small>{t("register.permissions")}</small></span></div></div>
    </section>
    <section className="auth-form-side"><div className="auth-card auth-register-card">
      <div className="auth-mobile-brand"><span className="auth-brand-mark"><img src="/zenix-logo.png" alt="" width="42" height="42" aria-hidden="true"/></span><strong>ZENIX POS</strong></div>
      <div className="auth-title"><span>{t("register.brand")}</span><h2>{t("register.try")}</h2><p>{t("register.intro")}</p></div>
      {errors.form&&<div className="auth-error" role="alert">{errors.form}</div>}
      <form onSubmit={submit} noValidate>
        <div className="auth-register-grid">
          <label className="auth-field full"><span>{t("register.businessName")}</span><div className={`auth-input ${errors.businessName?"invalid":""}`}><FiBriefcase/><input autoFocus value={form.businessName} onChange={e=>set("businessName",e.target.value)} placeholder={t("register.businessExample")}/></div>{errors.businessName&&<small className="auth-field-error">{errors.businessName}</small>}</label>
          <label className="auth-field"><span>{t("register.ownerName")}</span><div className={`auth-input ${errors.ownerName?"invalid":""}`}><FiUser/><input value={form.ownerName} onChange={e=>set("ownerName",e.target.value)} placeholder={t("register.fullName")}/></div>{errors.ownerName&&<small className="auth-field-error">{errors.ownerName}</small>}</label>
          <label className="auth-field"><span>{t("common.phone")}</span><div className={`auth-input ${errors.phone?"invalid":""}`}><FiPhone/><input type="tel" value={form.phone} onChange={e=>set("phone",formatUzPhone(e.target.value))} placeholder="+998 90 123 45 67"/></div>{errors.phone&&<small className="auth-field-error">{errors.phone}</small>}</label>
          <label className="auth-field"><span>{t("auth.username")}</span><div className={`auth-input ${errors.login?"invalid":""}`}><FiUser/><input value={form.login} onBlur={()=>{if(form.login&&isLoginTaken(form.login))setErrors(p=>({...p,login:t("register.usernameTaken")}))}} onChange={e=>set("login",e.target.value)} placeholder={t("auth.username")} autoComplete="username"/></div>{errors.login&&<small className="auth-field-error">{errors.login}</small>}</label>
          <label className="auth-field"><span>{t("auth.password")}</span><div className={`auth-input ${errors.password?"invalid":""}`}><FiLock/><input type={showPassword?"text":"password"} value={form.password} onChange={e=>set("password",e.target.value)} placeholder={t("register.minEight")} autoComplete="new-password"/><button className="auth-eye" type="button" aria-label={showPassword?t("auth.hidePassword"):t("auth.showPassword")} onClick={()=>setShowPassword(v=>!v)}>{showPassword?<FiEyeOff/>:<FiEye/>}</button></div>{errors.password&&<small className="auth-field-error">{errors.password}</small>}<div className="password-strength" aria-label={t("register.passwordStrength")}><i className={strength>=1?"on":""}/><i className={strength>=2?"on":""}/><i className={strength>=3?"on":""}/><i className={strength>=4?"on":""}/><span>{strength<=1?t("register.weak"):strength===2?t("register.good"):strength===3?t("register.strong"):t("register.veryStrong")}</span></div></label>
        </div>
        <fieldset className="registration-options"><legend>{form.startOption==='PAID'?t("register.paidPlan"):t("register.trialPlan")}</legend><div className="registration-pricing-interval" role="group" aria-label={t("register.prices")}><span>{t("register.afterTrial")}</span><button type="button" className={previewInterval==='MONTHLY'?'active':''} onClick={()=>setPreviewInterval('MONTHLY')} aria-pressed={previewInterval==='MONTHLY'}>{t("billing.monthly")}</button><button type="button" className={previewInterval==='ANNUAL'?'active':''} onClick={()=>setPreviewInterval('ANNUAL')} aria-pressed={previewInterval==='ANNUAL'}>{t("billing.annual")}</button></div><SubscriptionPlans plans={policy?.plans} value={form.planCode} onChange={value=>set('planCode',value)} interval={previewInterval} registration={form.startOption==='TRIAL'}/><p className="subscription-trial-terms">{form.startOption==='TRIAL'?t("register.trialTerms"):t("register.paidTerms")}</p><small>{t("register.previewTerms")}</small></fieldset>
        {<label className="auth-field"><span><input type="checkbox" checked={form.startOption==='PAID'} onChange={e=>set('startOption',e.target.checked?'PAID':'TRIAL')}/>{t("register.skipTrial")}</span><small>{t("register.paymentTerms")}</small></label>}
        {form.startOption==="TRIAL"&&policyError&&<div className="auth-error" role="alert">{t("register.policyFailed")} <button type="button" onClick={loadPolicy}>{t("common.retry")}</button></div>}
        {form.startOption==="TRIAL"&&requiresOtp&&policy&&<section className="registration-otp" aria-label={t("register.verifyPhone")}>
          {verified?<p className="auth-privacy" role="status"><FiCheckCircle/>{t("register.phoneVerified")}</p>:<>
            <button className="auth-submit" type="button" disabled={otpBusy||cooldown>0||!otpPhone(form.phone)} onClick={sendOtp}>{otpBusy?t("register.wait"):cooldown>0?t("register.resendIn",{seconds:cooldown}):challenge?t("register.resend"):t("register.send")}</button>
            {challenge&&<><label className="auth-field"><span>{t("register.smsCode")}</span><div className="auth-input"><FiLock/><input aria-label={t("register.smsCode")} inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={code} onChange={e=>setCode(e.target.value.replace(/\D/g,"").slice(0,6))}/></div></label><small role="status">{expired?t("register.expired"):t("register.validFor",{seconds:otpRemaining(challenge.expiresAt,now)})}</small><button className="auth-submit" type="button" disabled={otpBusy||expired||code.length!==6} onClick={verifyOtp}>{t("register.confirmCode")}</button></>}
          </>}
          {proof&&!verified&&<small className="auth-field-error" role="status">{t("register.proofExpired")}</small>}
          {otpError&&<div className="auth-error" role="alert">{otpError}</div>}
        </section>}
        <button className="auth-submit" disabled={submitting||otpBusy||(form.startOption==="TRIAL"&&(!policy||(requiresOtp&&!verified)))} type="submit">{submitting?t("register.preparing"):form.startOption==='TRIAL'?t("register.try"):t("register.pay")}</button>
      </form>
      <div className="auth-privacy"><FiCheckCircle/>{t("register.privacy")}</div>
      <div className="auth-switch">{t("register.hasAccount")} <Link to="/login">{t("auth.enter")}</Link></div>
    </div></section>
  </main>;
}
export default Register;
