import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "./index.css";
import "./styles/media/responsive.scss";
import "./styles/saas.scss";
import App from "./App.jsx";
import {loadLocale,DEFAULT_LOCALE} from "./i18n/index.js";
import {PersonalLocaleProvider} from "./i18n/PersonalLocaleProvider.jsx";
import { AuthProvider } from "./context/AuthContext.jsx";
import { StoreProvider } from "./context/StoreContext.jsx";
import { FeedbackProvider } from "./context/FeedbackContext.jsx";

const root=createRoot(document.getElementById("root"));
async function start(){
 try{await loadLocale(DEFAULT_LOCALE)}catch{
  root.render(<main role="alert" style={{padding:24}}><h1>ZENIX POS</h1><p>Til fayli yuklanmadi. Тил файли юкланмади. Не удалось загрузить язык.</p><button type="button" onClick={()=>void start()}>Qayta urinish · Қайта уриниш · Повторить</button></main>);return;
 }
 root.render(
  <StrictMode><AuthProvider><StoreProvider><PersonalLocaleProvider><FeedbackProvider><App /></FeedbackProvider></PersonalLocaleProvider></StoreProvider></AuthProvider></StrictMode>,
);
}
void start();

if (import.meta.env.PROD && "serviceWorker" in navigator) {
  window.addEventListener("load", async () => {
    try {
      const registration=await navigator.serviceWorker.register("/sw.js",{updateViaCache:"none"});
      registration.waiting?.postMessage({type:"SKIP_WAITING"});
      registration.addEventListener("updatefound",()=>{
        const worker=registration.installing;
        worker?.addEventListener("statechange",()=>{if(worker.state==="installed"&&navigator.serviceWorker.controller)worker.postMessage({type:"SKIP_WAITING"})});
      });
      registration.update().catch(()=>undefined);
    } catch {
      // PWA support is optional; navigation must keep working without it.
    }
  });
}
