import {useLocale} from "../i18n/LocaleContext";
import { FiArrowLeft, FiLock } from "react-icons/fi";
import { useNavigate } from "react-router-dom";

export default function Forbidden({ title, description }){
  const {t}=useLocale();
  const navigate=useNavigate();
  return <div className="permission-state"><div className="permission-state-icon"><FiLock/></div><span>{t("common.forbiddenStatus")}</span><h1>{title??t("common.forbidden")}</h1><p>{description??t("common.forbiddenDetail")}</p><button className="pro-btn secondary" onClick={()=>navigate(-1)}><FiArrowLeft/>{t("common.back")}</button></div>;
}
