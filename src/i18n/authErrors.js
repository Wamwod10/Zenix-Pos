import {translate,DEFAULT_LOCALE} from './index.js';
const codes={INVALID_CREDENTIALS:'auth.invalidCredentials',ACCOUNT_SUSPENDED:'auth.suspended',LOGIN_RATE_LIMITED:'auth.rateLimited',RATE_LIMITED:'auth.rateLimited'};
export function localizedAuthError(locale,error,fallback){
 if(locale===DEFAULT_LOCALE&&error?.message)return error.message;
 return translate(locale,codes[error?.code]||fallback);
}
