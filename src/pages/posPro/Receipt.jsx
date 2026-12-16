import {useLocale} from "../../i18n/LocaleContext";
import {useEffect,useState} from 'react';
import Modal from '../../components/Modal';
import {receiptHtml,printReceipt} from './receiptFormat';
export {receiptHtml,printReceipt} from './receiptFormat';
export default function Receipt({sale,onClose,options,onPrintError,autoPrintError=''}){
 const {t,locale}=useLocale();
 const [printError,setPrintError]=useState('');
 useEffect(()=>setPrintError(''),[sale?.id]);
 const reportPrintError=error=>{setPrintError(error?.message||'Printer oynasini ochib bo‘lmadi');onPrintError?.(error)};
 return <Modal open={Boolean(sale)} onClose={onClose} title={t("receipt.confirmed")} subtitle={t("receipt.saved")} footer={<><button className="pro-btn secondary" onClick={onClose}>{t("receipt.new")}</button><button className="pro-btn primary" onClick={()=>{setPrintError('');printReceipt(sale,{...options,locale},reportPrintError)}}>{t("receipt.print")}</button></>}>
  {(printError||autoPrintError)&&<p role="alert" className="pp-error">{locale==="uz-Latn"?(printError||autoPrintError):t("receipt.printFailed")}</p>}
  {sale&&<iframe className="pp-receipt-preview" title={t("receipt.preview")} sandbox="" srcDoc={receiptHtml(sale,{...options,locale,copies:1})}/>}
 </Modal>;
}
