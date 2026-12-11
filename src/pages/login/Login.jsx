import {useLocale} from "../../i18n/LocaleContext";
import {localizedAuthError} from "../../i18n/authErrors";
import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { FiBarChart2, FiBox, FiEye, FiEyeOff, FiLock, FiShield, FiShoppingCart, FiUser } from "react-icons/fi";
import { useAuth } from "../../context/AuthContext";
import { ROLES } from "../../config/roles";
import "./login.scss";

function Login() {
  const {t,locale}=useLocale();
  const navigate = useNavigate();
  const { login,currentUser } = useAuth();
  useEffect(()=>{
    if(!currentUser)return;
    const destination=currentUser.forcePasswordChange?'/change-password':currentUser.appRole===ROLES.PLATFORM_ADMIN?'/platform':[ROLES.CASHIER,ROLES.SALES].includes(currentUser.appRole)?'/sales':currentUser.appRole===ROLES.WAREHOUSE?'/inventory':'/';
    navigate(destination,{replace:true});
  },[currentUser,navigate]);
  const [formData, setFormData] = useState({ username:"", password:"" });
  const [error, setError] = useState("");
  const [loggingIn, setLoggingIn] = useState(false);
  const [showPassword, setShowPassword] = useState(false);

  const handleSubmit = async (event) => {
    event.preventDefault();
    if (loggingIn) return;
    if (!formData.username.trim() || !formData.password) { setError(t("auth.credentialsRequired")); return; }
    setLoggingIn(true); setError("");
    const result = await login(formData.username, formData.password);
    if (!result.success) { setError(localizedAuthError(locale,result,"auth.failed")); setLoggingIn(false); return; }
    if (result.user.forcePasswordChange) navigate("/change-password");
    else if (result.user.appRole === ROLES.PLATFORM_ADMIN) navigate("/platform");
    else if ([ROLES.CASHIER, ROLES.SALES].includes(result.user.appRole)) navigate("/sales");
    else if (result.user.appRole === ROLES.WAREHOUSE) navigate("/inventory");
    else navigate("/");
  };

  return <main className="auth-page">
    <section className="auth-showcase" aria-label={t("auth.capabilities")}>
      <div className="auth-brand"><span className="auth-brand-mark"><img src="/zenix-logo.png" alt="" width="42" height="42" aria-hidden="true"/></span><span>ZENIX POS</span></div>
      <div className="auth-showcase-copy"><span className="auth-kicker">{t("auth.platform")}</span><h1>{t("auth.headline")}</h1><p>{t("auth.description")}</p></div>
      <div className="auth-feature-grid"><div><FiShoppingCart/><span><strong>{t("auth.fastPos")}</strong><small>{t("auth.fastPosDetail")}</small></span></div><div><FiBox/><span><strong>{t("auth.stockControl")}</strong><small>{t("auth.stockDetail")}</small></span></div><div><FiBarChart2/><span><strong>{t("nav.analytics")}</strong><small>{t("auth.profitDetail")}</small></span></div><div><FiShield/><span><strong>{t("auth.roles")}</strong><small>{t("auth.rolesDetail")}</small></span></div></div>
      <div className="auth-trust">{t("auth.trust")}</div>
    </section>
    <section className="auth-form-side">
      <div className="auth-card">
        <div className="auth-mobile-brand"><span className="auth-brand-mark"><img src="/zenix-logo.png" alt="" width="42" height="42" aria-hidden="true"/></span><strong>ZENIX POS</strong></div>
        <div className="auth-title"><span>{t("auth.welcome")}</span><h2>{t("auth.signIn")}</h2><p>{t("auth.signInDetail")}</p></div>
        {error && <div className="auth-error" role="alert">{error}</div>}
        <form onSubmit={handleSubmit} noValidate>
          <label className="auth-field"><span>{t("auth.username")}</span><div className="auth-input"><FiUser/><input autoFocus type="text" placeholder={t("auth.usernameExample")} disabled={loggingIn} value={formData.username} onChange={(e)=>setFormData({...formData,username:e.target.value})} autoComplete="username"/></div></label>
          <label className="auth-field"><span>{t("auth.password")}</span><div className="auth-input"><FiLock/><input type={showPassword?"text":"password"} placeholder={t("auth.yourPassword")} disabled={loggingIn} value={formData.password} onChange={(e)=>setFormData({...formData,password:e.target.value})} autoComplete="current-password"/><button type="button" className="auth-eye" onClick={()=>setShowPassword(v=>!v)} aria-label={showPassword?t("auth.hidePassword"):t("auth.showPassword")}>{showPassword?<FiEyeOff/>:<FiEye/>}</button></div></label>
          <button className="auth-submit" disabled={loggingIn} type="submit">{loggingIn ? t("auth.signingIn") : t("auth.enter")}</button>
        </form>
        <div className="auth-switch">{t("auth.newCustomer")} <Link to="/register">{t("auth.createBusiness")}</Link></div>
      </div>
    </section>
  </main>;
}
export default Login;
