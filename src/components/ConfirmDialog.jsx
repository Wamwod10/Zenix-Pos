import {useLocale} from "../i18n/LocaleContext";
import { useEffect, useState } from "react";
import { FiAlertTriangle } from "react-icons/fi";
import Modal from "./Modal";

export default function ConfirmDialog({
  open,
  onClose,
  onConfirm,
  title,
  message,
  confirmLabel,
  cancelLabel,
  tone = "danger",
  busy = false,
  confirmationText = "",
  confirmationLabel = "",
}) {
  const {t}=useLocale();
  const [confirmValue, setConfirmValue] = useState("");
  useEffect(() => { if (open) setConfirmValue(""); }, [open, confirmationText]);
  const requiresText = Boolean(confirmationText);
  const confirmationMatches = !requiresText || confirmValue === confirmationText;
  return <Modal
    open={open}
    onClose={() => !busy && onClose?.()}
    title={title??t("feedback.continueQuestion")}
    subtitle={message??t("feedback.importantChange")}
    size="sm"
    closeOnBackdrop={!busy}
    footer={<>
      <button type="button" className="pro-btn secondary" disabled={busy} onClick={onClose}>{cancelLabel??t("common.cancel")}</button>
      <button type="button" className={`pro-btn ${tone === "danger" ? "danger" : "primary"}`} disabled={busy || !confirmationMatches} onClick={onConfirm}>{busy ? t("feedback.working") : (confirmLabel??t("common.confirm"))}</button>
    </>}
  >
    <div className={`confirm-dialog-summary ${tone}`}><FiAlertTriangle /><span>{tone === "danger" ? t("feedback.danger") : t("feedback.proceed")}</span></div>
    {requiresText && <label className="pro-field full confirm-dialog-verify"><span>{confirmationLabel || t("feedback.typeToConfirm",{text:confirmationText})}</span><input value={confirmValue} onChange={(event) => setConfirmValue(event.target.value)} autoComplete="off" spellCheck="false" /></label>}
  </Modal>;
}
