import {useLocale} from "../i18n/LocaleContext";
import { FiGrid, FiList } from "react-icons/fi";
import "./moduleViewSwitcher.scss";
export default function ModuleViewSwitcher({view,onChange,label}){const {t}=useLocale();return <div className="module-view-switch" role="group" aria-label={label}>{[["grid",t("common.cards"),FiGrid],["list",t("common.table"),FiList]].map(([value,title,Icon])=><button key={value} type="button" title={title} aria-label={title} aria-pressed={view===value} className={view===value?"active":""} onClick={()=>onChange(value)}><Icon/></button>)}</div>}

export function ModulePagination({page,totalPages,total,onChange}){const {t}=useLocale();return totalPages>1&&<div className="platform-pagination"><span>{t("common.page",{total,page,pages:totalPages})}</span><div><button className="pro-btn secondary" disabled={page===1} onClick={()=>onChange(page-1)}>{t("common.previous")}</button><button className="pro-btn secondary" disabled={page===totalPages} onClick={()=>onChange(page+1)}>{t("common.next")}</button></div></div>}
