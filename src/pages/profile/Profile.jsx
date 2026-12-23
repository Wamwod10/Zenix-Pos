import {PERSONAL_LOCALE_ENABLED} from "../../i18n/PersonalLocaleProvider";
import {LOCALES,normalizeLocale} from "../../i18n/index";
import {ROLES} from "../../config/roles";
import {useLocale} from "../../i18n/LocaleContext";
import {localizedAuthError} from "../../i18n/authErrors";
import {newPasswordError} from '../../utils/passwordPolicy';
import { useEffect, useRef, useState } from "react";
import { FiClock, FiEdit2, FiKey, FiLock, FiLogOut, FiMonitor, FiPhone, FiShield, FiSmartphone, FiUser } from "react-icons/fi";
import { useAuth } from "../../context/AuthContext";
import { useStore } from "../../context/StoreContext";
import { formatUzPhone } from "../../utils/phone";
import { ROLE_LABELS } from "../../config/roles";
import { PageHeader, StatusBadge, PremiumSelect } from "../../components/Ui";
import Modal from "../../components/Modal";
import { useFeedback } from "../../context/FeedbackContext";
import useUnsavedGuard from "../../utils/useUnsavedGuard";
import "./profile.scss";


export default function Profile() {
  const {t,locale,pending:localePending,error:localeError}=useLocale();
  const roleLabel=role=>ROLE_LABELS[role]?t("role."+role):"—";
  const formatDateTime=value=>value&&Number.isFinite(Date.parse(value))?new Intl.DateTimeFormat(locale,{dateStyle:"medium",timeStyle:"short"}).format(new Date(value)):"—";
  const { currentUser, changeCurrentPassword, updateCurrentProfile, getActiveSessions, refreshSessions, sessionListStatus, revokeSession, revokeOtherSessions } = useAuth();
  const { currentStore, stores, workspaceReady, uiPreferences, setUiPreferences, uiPreferenceStatus, retryUiPreferences } = useStore();
  const { notify, confirm } = useFeedback();
  const [passwordOpen,setPasswordOpen]=useState(false);
  const [profileOpen,setProfileOpen]=useState(false);
  const [profileForm,setProfileForm]=useState({name:currentUser?.name||"",phone:currentUser?.phone||""});
  const [sessionBusy,setSessionBusy]=useState(false);
  const sessionBusyRef=useRef(false);
  const [passwords,setPasswords]=useState({current:"",next:"",confirm:""});
  const [busy,setBusy]=useState(false);
  const profileDirty=profileOpen&&(profileForm.name!==(currentUser?.name||"")||profileForm.phone!==(currentUser?.phone||""));
  const passwordDirty=passwordOpen&&!!(passwords.current||passwords.next||passwords.confirm);
  const guardProfileClose=useUnsavedGuard(profileDirty,t("profile.unsaved"));
  const guardPasswordClose=useUnsavedGuard(passwordDirty,t("profile.passwordUnsaved"));
  const closeProfileEditor=()=>guardProfileClose(()=>setProfileOpen(false));
  const openPasswordEditor=()=>{setPasswords({current:"",next:"",confirm:""});setPasswordOpen(true)};
  const closePasswordEditor=()=>{if(busy)return;guardPasswordClose(()=>{setPasswordOpen(false);setPasswords({current:"",next:"",confirm:""})})};
  const sessions=getActiveSessions();
  useEffect(()=>{void refreshSessions();const interval=window.setInterval(()=>{void refreshSessions()},60_000);return()=>window.clearInterval(interval)},[refreshSessions,currentUser?.id,currentUser?.sessionId]);
  const store=stores.find((item)=>item.id===currentUser?.storeId)||currentStore;
  const savePassword=async()=>{
    const policyError=newPasswordError(passwords.next,8,locale);if(policyError){notify({tone:'danger',title:t("auth.newPassword"),message:policyError});return}
    if(passwords.next!==passwords.confirm){notify({tone:"danger",title:t("auth.passwordMismatch"),message:t("profile.recheckPassword")});return}
    setBusy(true);const result=await changeCurrentPassword({currentPassword:passwords.current,newPassword:passwords.next});setBusy(false);
    if(!result.success){notify({tone:"danger",title:t("profile.passwordFailed"),message:localizedAuthError(locale,result,"profile.passwordFailed")});return}
    setPasswordOpen(false);setPasswords({current:"",next:"",confirm:""});notify({tone:"success",title:t("profile.passwordUpdated")});
  };
  const openProfileEdit=()=>{setProfileForm({name:currentUser?.name||"",phone:currentUser?.phone||""});setProfileOpen(true)};
  const saveProfile=async()=>{
    const result=await updateCurrentProfile(profileForm);
    if(!result.success){notify({tone:"danger",title:t("profile.saveFailed"),message:localizedAuthError(locale,result,"profile.saveFailed")});return}
    setProfileOpen(false);notify({tone:"success",title:t("profile.updated")});
  };
  const closeSessions=async(session)=>{
    if(sessionBusyRef.current||(session&&(session.current||session.id===currentUser?.sessionId)))return;
    sessionBusyRef.current=true;setSessionBusy(true);
    try{
      const accepted=await confirm({title:session?t("profile.signOutDevice"):t("profile.signOutOtherDevices"),message:session?t("profile.closeOne"):t("profile.closeOthers"),confirmLabel:t("profile.closeSession"),cancelLabel:t("common.cancel"),tone:"danger"});
      if(!accepted)return;
      const result=await (session?revokeSession(session.id):revokeOtherSessions());
      if(!result.success){notify({tone:"danger",title:t("profile.sessionFailed"),message:localizedAuthError(locale,result,"profile.sessionFailed")});return}
      notify({tone:"success",title:session?t("profile.sessionClosed"):t("profile.sessionsClosed")});
    }finally{sessionBusyRef.current=false;setSessionBusy(false)}
  };
  const closeOtherSessions=()=>closeSessions(null);
  const closeOneSession=session=>closeSessions(session);

  return <div className="pro-page profile-page">
    <PageHeader title={t("profile.title")} subtitle={t("profile.subtitle")}/>
    <section className="profile-hero pro-card">
      <div className="profile-avatar-large">{currentUser?.name?.charAt(0)||"U"}</div>
      <div className="profile-hero-copy"><h2>{currentUser?.name||t("profile.user")}</h2><p>{currentUser?.organizationName||"Zenix POS"}</p><div><StatusBadge tone="success">{roleLabel(currentUser?.appRole)}</StatusBadge><span>{store?.name||t("profile.mainBranch")}</span></div></div>
      <div className="profile-hero-actions"><button className="pro-btn secondary" onClick={openProfileEdit}><FiEdit2/> {t("profile.edit")}</button><button className="pro-btn secondary" onClick={openPasswordEditor}><FiKey/> {t("profile.changePassword")}</button></div>
    </section>
    {PERSONAL_LOCALE_ENABLED&&workspaceReady&&currentUser?.appRole!==ROLES.PLATFORM_ADMIN&&<section className="pro-card"><div className="pro-card-head"><div><h2>{t("common.language")}</h2><p>{t("locale.personalHint")}</p></div></div><label className="pro-field"><span>{t("common.language")}</span><PremiumSelect aria-label={t("common.language")} value={normalizeLocale(uiPreferences?.locale)} disabled={localePending} onChange={event=>{if(LOCALES.includes(event.target.value))setUiPreferences({locale:event.target.value})}}><option value="uz-Latn">{"O‘zbekcha (lotin)"}</option><option value="uz-Cyrl">{"Ўзбекча (кирилл)"}</option><option value="ru">{"Русский"}</option></PremiumSelect></label>{localeError&&<p role="alert">{t("locale.loadFailed")}</p>}{uiPreferenceStatus?.state==="saving"&&<p role="status">{t("auth.saving")}</p>}{uiPreferenceStatus?.state==="failed"&&<div role="alert">{t("locale.saveFailed")} <button type="button" className="pro-btn secondary" onClick={retryUiPreferences}>{t("common.retry")}</button></div>}</section>}
    <div className="profile-grid">
      <section className="pro-card"><div className="pro-card-head"><div><h2>{t("profile.account")}</h2><p>{t("profile.accountDetail")}</p></div></div><div className="profile-detail-list">
        <div><FiUser/><span><small>{t("auth.username")}</small><strong>{currentUser?.username||"—"}</strong></span></div>
        <div><FiPhone/><span><small>{t("common.phone")}</small><strong>{currentUser?.phone?formatUzPhone(currentUser.phone):t("profile.notEntered")}</strong></span></div>
        <div><FiShield/><span><small>{t("profile.role")}</small><strong>{roleLabel(currentUser?.appRole)}</strong></span></div>
        <div><FiClock/><span><small>{t("profile.lastLogin")}</small><strong>{formatDateTime(currentUser?.lastLoginAt||sessions[0]?.createdAt)}</strong></span></div>
      </div></section>
      <section className="pro-card"><div className="pro-card-head"><div><h2>{t("profile.devices")}</h2><p>{t("profile.devicesDetail")}</p></div><div className="profile-hero-actions"><button type="button" className="pro-btn secondary" disabled={sessionBusy||sessionListStatus?.state==="loading"} onClick={()=>refreshSessions()}>{t("common.refresh")}</button>{sessions.some(session=>!session.current&&session.id!==currentUser?.sessionId)&&<button className="pro-btn secondary" disabled={sessionBusy||sessionListStatus?.state!=="ready"} onClick={closeOtherSessions}>{t("profile.signOutOthers")}</button>}</div></div><div className="session-list">{sessionListStatus?.state==="error"?<p role="alert" className="pro-alert danger">{locale==="uz-Latn"?sessionListStatus.error:t("profile.sessionLoadFailed")}</p>:sessionListStatus?.state!=="ready"?<p role="status">{t("profile.loadingDevices")}</p>:sessions.length?sessions.map((session)=><div className="session-row" key={session.id}><span className="session-icon"><FiMonitor/></span><span><strong style={{overflowWrap:"anywhere"}}>{session.device||t("profile.browser")}</strong><small>{session.id===currentUser?.sessionId?t("profile.currentDevice"):t("profile.lastActivity",{time:formatDateTime(session.lastSeenAt)})}</small></span>{(session.current||session.id===currentUser?.sessionId)?<StatusBadge tone="success">{t("profile.now")}</StatusBadge>:<button className="pro-btn secondary" disabled={sessionBusy} onClick={()=>closeOneSession(session)}><FiLogOut/> {t("profile.signOut")}</button>}</div>):<div className="pro-empty"><strong>{t("profile.noDevices")}</strong></div>}</div></section>
    </div>
    <section className="pro-card profile-security-card"><div className="pro-card-head"><div><h2>{t("profile.security")}</h2><p>{t("profile.securityDetail")}</p></div></div><div className="profile-security-list"><div><span className="profile-security-icon"><FiLock/></span><span><strong>{t("auth.password")}</strong><small>{t("profile.passwordDetail")}</small></span><StatusBadge tone="success">{t("profile.configured")}</StatusBadge><button className="pro-btn secondary" onClick={openPasswordEditor}>{t("common.change")}</button></div><div><span className="profile-security-icon"><FiSmartphone/></span><span><strong>{t("profile.twoFactor")}</strong><small>{t("profile.twoFactorUnavailable")}</small></span><StatusBadge tone="neutral">{t("profile.unavailable")}</StatusBadge><span/></div><div><span className="profile-security-icon"><FiShield/></span><span><strong>{t("profile.devices")}</strong><small>{sessionListStatus?.state==="ready"?t("profile.devicesCount",{count:sessions.length}):t("profile.sessionsUnverified")} {t("profile.removeUnknown")}</small></span><StatusBadge tone={sessionListStatus?.state==="ready"?(sessions.length>1?"warning":"success"):"neutral"}>{sessionListStatus?.state==="ready"?t("common.count",{count:sessions.length}):t("common.unknown")}</StatusBadge><button className="pro-btn secondary" disabled={sessionBusy||sessionListStatus?.state!=="ready"||!sessions.some(session=>!session.current&&session.id!==currentUser?.sessionId)} onClick={closeOtherSessions}>{t("profile.signOutOthers")}</button></div></div></section>
    <Modal open={profileOpen} onClose={closeProfileEditor} title={t("profile.edit")} subtitle={t("profile.editDetail")} size="sm" footer={<><button className="pro-btn secondary" onClick={closeProfileEditor}>{t("common.cancel")}</button><button className="pro-btn primary" onClick={saveProfile}>{t("common.save")}</button></>}><div className="profile-password-fields"><label className="pro-field"><span>{t("profile.fullName")}</span><input data-modal-autofocus value={profileForm.name} onChange={(event)=>setProfileForm({...profileForm,name:event.target.value})}/></label><label className="pro-field"><span>{t("common.phone")}</span><input inputMode="tel" value={profileForm.phone} onChange={(event)=>setProfileForm({...profileForm,phone:formatUzPhone(event.target.value)})} placeholder="+998 90 123 45 67"/></label></div></Modal>
    <Modal open={passwordOpen} onClose={closePasswordEditor} title={t("profile.changePassword")} subtitle={t("profile.passwordMinimum")} size="sm" footer={<><button className="pro-btn secondary" disabled={busy} onClick={closePasswordEditor}>{t("common.cancel")}</button><button className="pro-btn primary" disabled={busy||passwords.next.length<8} onClick={savePassword}>{busy?t("auth.saving"):t("profile.savePassword")}</button></>}><div className="profile-password-fields"><label className="pro-field"><span>{t("profile.currentPassword")}</span><input data-modal-autofocus type="password" value={passwords.current} onChange={(event)=>setPasswords({...passwords,current:event.target.value})}/></label><label className="pro-field"><span>{t("auth.newPassword")}</span><input type="password" value={passwords.next} onChange={(event)=>setPasswords({...passwords,next:event.target.value})}/></label><label className="pro-field"><span>{t("auth.repeatNew")}</span><input type="password" value={passwords.confirm} onChange={(event)=>setPasswords({...passwords,confirm:event.target.value})}/></label></div></Modal>
  </div>;
}
