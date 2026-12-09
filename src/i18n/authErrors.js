import {translate,DEFAULT_LOCALE} from './index.js';
const codes={INVALID_CREDENTIALS:'auth.invalidCredentials',ACCOUNT_SUSPENDED:'auth.suspended',LOGIN_RATE_LIMITED:'auth.rateLimited',REGISTRATION_RATE_LIMITED:'auth.rateLimited',USERNAME_EXISTS:'register.usernameTaken',PHONE_EXISTS:'register.phoneTaken',TRIAL_ALREADY_USED:'register.trialUsed',OTP_INVALID:'register.otpInvalid',OTP_REQUIRED:'register.otpRequired',OTP_RATE_LIMITED:'register.otpRate',OTP_UNAVAILABLE:'register.otpUnavailable',SMS_UNAVAILABLE:'register.smsUnavailable',RATE_LIMITED:'auth.rateLimited'};
export function localizedAuthError(locale,error,fallback){
 if(codes[error?.code])return translate(locale,codes[error.code]);
 if(locale===DEFAULT_LOCALE&&error?.message)return error.message;
 return translate(locale,codes[error?.code]||fallback);
}
