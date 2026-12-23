import {translate,DEFAULT_LOCALE} from '../../i18n/index.js';
import {safeCsvCell} from '../../utils/safeCsvCell.js';
export const customerSegmentOptions=[
 ['all','Barcha mijozlar'],['debtors','Qarzdorlar'],['overdue','Muddati o‘tgan qarzlar'],
 ['vip','VIP'],['regular','Oddiy mijozlar'],['wholesale','Ulgurji mijozlar'],
 ['tier-standard','Loyalty — Standard'],['tier-silver','Loyalty — Silver'],['tier-gold','Loyalty — Gold'],['tier-vip','Loyalty — VIP'],
 ['loyalty-points','Bonus balli mavjud'],['new-30','Yangi mijozlar (30 kun)'],['never-purchased','Hali xarid qilmagan'],['lapsed-30','30+ kun xarid qilmagan'],['lapsed-60','60+ kun xarid qilmagan'],['lapsed-90','90+ kun xarid qilmagan'],['active','Faol'],['inactive','Nofaol']
];
const segmentKeys={all:'crm.segmentAll',debtors:'crm.segmentDebtors',overdue:'crm.segmentOverdue',vip:'common.vip',regular:'crm.segmentRegular',wholesale:'crm.segmentWholesale','tier-standard':'crm.segmentStandard','tier-silver':'crm.segmentSilver','tier-gold':'crm.segmentGold','tier-vip':'crm.segmentVip','loyalty-points':'crm.segmentPoints','new-30':'crm.segmentNew','never-purchased':'crm.segmentNever','lapsed-30':'crm.segmentLapsed30','lapsed-60':'crm.segmentLapsed60','lapsed-90':'crm.segmentLapsed90',active:'common.active',inactive:'crm.inactive'};
export const localizedCustomerSegments=(locale=DEFAULT_LOCALE)=>customerSegmentOptions.map(([id])=>[id,translate(locale,segmentKeys[id])]);
export const normalizeCustomerSegment=value=>customerSegmentOptions.some(([id])=>id===value)?value:'all';
export function customerExportCsv(items=[],locale=DEFAULT_LOCALE){
 const headers=['crm.csvName','common.phone','crm.csvEmail','crm.typeShort','crm.level','pos.bonusPoints','crm.csvDebt','crm.totalPurchase','crm.csvTags'].map(key=>translate(locale,key));
 const rows=[headers,...items.map(c=>[c.name,c.phone,c.email,c.customerType,c.loyaltyTier||'STANDARD',c.loyaltyPoints??0,c.balance,c.totalPurchases,(c.tags||[]).join(', ')])];
 return '\uFEFF'+rows.map(row=>row.map(safeCsvCell).join(',')).join('\r\n');
}
