import {DEFAULT_LOCALE} from '../i18n/index.js';
import {localizedAuthError} from '../i18n/authErrors.js';
export function registrationFieldErrors(error,locale=DEFAULT_LOCALE){
  const field={USERNAME_EXISTS:'login',PHONE_EXISTS:'phone',TRIAL_ALREADY_USED:'phone'}[error?.code]||'form';
  return {[field]:localizedAuthError(locale,error,'register.failed')};
}
