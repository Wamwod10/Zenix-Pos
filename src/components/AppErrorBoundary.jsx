import {LocaleContext} from "../i18n/LocaleContext";
import { Component } from "react";
import { FiAlertTriangle, FiHome, FiRefreshCw } from "react-icons/fi";

export default class AppErrorBoundary extends Component {
  static contextType=LocaleContext;
  constructor(props){
    super(props);
    this.state={hasError:false};
  }
  static getDerivedStateFromError(){ return {hasError:true}; }
  componentDidCatch(error,info){
    console.error("ZENIX POS UI error",error,info);
  }
  render(){
    if(!this.state.hasError)return this.props.children;
    const {t}=this.context;
    return <div className="app-crash-state"><div className="app-crash-card"><div className="app-crash-icon"><FiAlertTriangle/></div><h1>{t("common.crashTitle")}</h1><p>{t("common.crashDetail")}</p><div><button onClick={()=>window.location.reload()}><FiRefreshCw/> {t("common.reload")}</button><button onClick={()=>{window.location.href="/"}}><FiHome/> {t("nav.dashboard")}</button></div></div></div>;
  }
}
