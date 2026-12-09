import {translate,DEFAULT_LOCALE} from '../i18n/index.js';
// Keep new credential validation aligned with the server's bcrypt byte boundary.
// Do not apply this to old passwords entered for login or confirmation.
export function newPasswordError(value,min=8,locale=DEFAULT_LOCALE){
 const password=String(value??'');
 if(password.length<min)return translate(locale,'auth.passwordMin',{min});
 if(new TextEncoder().encode(password).length>72)return translate(locale,'auth.passwordBytes');
 return '';
}
