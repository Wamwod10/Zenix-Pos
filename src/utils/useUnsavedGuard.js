import {useLocale} from "../i18n/LocaleContext";
import { useCallback, useEffect, useRef } from "react";
import { useFeedback } from "../context/FeedbackContext";

export default function useUnsavedGuard(dirty, suppliedMessage) {
  const {t}=useLocale();
  const message=suppliedMessage??t("feedback.unsavedDetail");
  const { confirm, registerUnsaved } = useFeedback();
  const guardId = useRef(`unsaved-${crypto.randomUUID()}`);

  useEffect(() => {
    if (dirty) registerUnsaved(guardId.current, { message });
    else registerUnsaved(guardId.current, null);
    return () => registerUnsaved(guardId.current, null);
  }, [dirty, message, registerUnsaved]);

  useEffect(() => {
    if (!dirty) return undefined;
    const beforeUnload = (event) => {
      event.preventDefault();
      event.returnValue = message;
      return message;
    };
    window.addEventListener("beforeunload", beforeUnload);
    return () => window.removeEventListener("beforeunload", beforeUnload);
  }, [dirty, message]);

  return useCallback(async (action) => {
    if (!dirty) {
      action?.();
      return true;
    }
    const accepted = await confirm({
      title: t("feedback.unsaved"),
      message,
      confirmLabel: t("feedback.discard"),
      cancelLabel: t("common.continue"),
      tone: "danger",
    });
    if (accepted) action?.();
    return accepted;
  }, [dirty, message, confirm,t]);
}
