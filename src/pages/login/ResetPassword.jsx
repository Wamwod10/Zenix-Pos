import {useLocale} from "../../i18n/LocaleContext";
import {localizedAuthError} from "../../i18n/authErrors";
import {newPasswordError} from '../../utils/passwordPolicy';
import {useState} from 'react';
import {Link} from 'react-router-dom';
import {api} from '../../services/apiClient';
import '../login/login.scss';

export default function ResetPassword(){
  const {t,locale}=useLocale();
  const [token,setToken]=useState('');
  const [password,setPassword]=useState('');
  const [confirmation,setConfirmation]=useState('');
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const [done,setDone]=useState(false);
  const submit=async event=>{
    event.preventDefault();if(busy)return;
    const policyError=newPasswordError(password,12,locale);if(policyError){setError(policyError);return}
    if(password!==confirmation){setError(t("auth.passwordMismatch"));return}
    setBusy(true);setError('');
    try{await api.post('/api/auth/reset-password',{token:token.trim(),password});setDone(true);setToken('');setPassword('');setConfirmation('')}
    catch(e){setError(localizedAuthError(locale,e,"auth.resetFailed"))}
    finally{setBusy(false)}
  };
  return <main className="auth-page auth-reset-page"><section className="auth-form-side"><div className="auth-card"><div className="auth-mobile-brand"><span className="auth-brand-mark"><img src="/zenix-logo.png" alt="" width="42" height="42" aria-hidden="true"/></span><strong>ZENIX POS</strong></div><div className="auth-title"><h2>{t("auth.reset")}</h2><p>{t("auth.resetDetail")}</p></div>{error&&<div className="auth-error" role="alert">{error}</div>}{done?<p role="status">{t("auth.updated")} <Link to="/login">{t("auth.signIn")}</Link></p>:<form onSubmit={submit}><label className="auth-field"><span>{t("auth.resetToken")}</span><div className="auth-input"><input value={token} onChange={e=>setToken(e.target.value)} autoComplete="off" required/></div></label><label className="auth-field"><span>{t("auth.newPassword")}</span><div className="auth-input"><input type="password" minLength={12} maxLength={128} value={password} onChange={e=>setPassword(e.target.value)} autoComplete="new-password" required/></div></label><label className="auth-field"><span>{t("auth.repeatPassword")}</span><div className="auth-input"><input type="password" value={confirmation} onChange={e=>setConfirmation(e.target.value)} autoComplete="new-password" required/></div></label><button className="auth-submit" disabled={busy}>{busy?t("auth.saving"):t("auth.setPassword")}</button></form>}<div className="auth-switch"><Link to="/login">{t("auth.loginPage")}</Link></div></div></section></main>;
}
