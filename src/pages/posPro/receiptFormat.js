import {translate,normalizeLocale} from '../../i18n/index.js';
import {formatProMoney} from './model.js';
import {lineAmount,sumMoney} from '../../utils/posMoney.js';
import {printReportDocument} from '../../utils/printReportDocument.js';
import {thermalLogoSource} from '../../utils/thermalLogo.js';

const escape=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const labels={cash:'payment.cash',card:'receipt.cardManual',transfer:'receipt.transferManual',split:'payment.split',credit:'payment.credit',loyalty:'payment.loyalty'};
const money=value=>Number.isFinite(Number(value))?Number(value):0;
const exists=value=>value!==null&&value!==undefined&&value!=='';
function paymentAmounts(sale){
 if(sale.paymentBreakdown&&typeof sale.paymentBreakdown==='object')return {...sale.paymentBreakdown,...(sale.loyaltyRedemption?{loyalty:sale.loyaltyRedemption.amount}:{})};
 if(Array.isArray(sale.payments))return sale.payments.reduce((total,row)=>{
  const method=String(row.method||'unknown');
  total[method]=sumMoney([total[method]||0,row.amount??0]);return total;
 },Object.create(null));
 const method=sale.paymentMethod||sale.metadata?.paymentMethod||'cash';
 return method==='credit'?{cash:money(sale.cashTendered??sale.metadata?.cashTendered)}:{[method]:money(sale.total??sale.saleTotal)};
}
function receiptDate(sale,timezone,dateFormat,timeFormat,t){
 const value=sale.createdAt||sale.created_at, date=value?new Date(value):null;
 if(date&&Number.isFinite(date.getTime())){
  const format=zone=>{
   const parts=Object.fromEntries(new Intl.DateTimeFormat('en-GB',{timeZone:zone,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).formatToParts(date).map(p=>[p.type,p.value]));
   const day=dateFormat==='YYYY-MM-DD'?`${parts.year}-${parts.month}-${parts.day}`:dateFormat==='MM/DD/YYYY'?`${parts.month}/${parts.day}/${parts.year}`:`${parts.day}.${parts.month}.${parts.year}`;
   const hour=Number(parts.hour);
   const time=timeFormat==='12'?`${String(hour%12||12).padStart(2,'0')}:${parts.minute} ${hour>=12?'PM':'AM'}`:`${parts.hour}:${parts.minute}`;
   return day+' '+time;
  };
  try{return format(timezone)}catch{return format('Asia/Tashkent')}
 }
 return [sale.date||sale.dateISO,sale.time].filter(Boolean).join(' ')||t('receipt.noDate');
}
function receiptRows(sale,t,formatPrice){
 return sale.items.map(item=>{
  const qty=item.quantity??item.qty??item.cartQty??0;
  const unit=item.unit||item.metadata?.unit||t('receipt.unit');
  const price=item.finalPrice??item.unitPrice??item.price??item.sellPrice??0;
  const paid=item.lineTotal??lineAmount(qty,price);
  const itemDiscount=Number(item.discountPercent||item.metadata?.itemDiscountPercent||0);
  const basketDiscount=Number(item.cartDiscountPercent??sale.cartDiscountPercent??item.metadata?.cartDiscountPercent??0);
  const discount=[item.promotionQuote||item.metadata?.promotion?t('receipt.promotion'):null,itemDiscount>0?t('receipt.itemDiscount',{percent:itemDiscount}):null,basketDiscount>0?t('receipt.cartDiscount',{percent:basketDiscount}):null].filter(Boolean).join(' · ');
  return `<tr class="item-name"><td colspan="2">${escape(item.name||t('receipt.product'))}</td></tr><tr class="item-detail"><td>${escape(qty)} ${escape(unit)} × ${escape(formatPrice(price))}${discount?`<br><span class="discount">${escape(discount)}</span>`:''}</td><td>${escape(formatPrice(paid))}</td></tr>`;
 }).join('');
}
export function workspaceReceiptOptions({organization={},receipt={}}={},extra={}){
 return {width:String(receipt.width||'80'),business:organization.businessName||extra.business||'ZENIX POS',
  showLogo:receipt.showLogo!==false,logoData:receipt.logoData,showCashier:receipt.showCashier!==false,showPaymentBreakdown:receipt.showPaymentBreakdown!==false,
  footer:receipt.footer??translate(normalizeLocale(extra.locale),'receipt.thanks'),phone:organization.phone,address:organization.address,
  showPhone:receipt.showPhone===true,showAddress:receipt.showAddress===true,dateFormat:organization.dateFormat,timeFormat:organization.timeFormat,
  timezone:organization.timezone||'Asia/Tashkent',copies:receipt.copies||1,template:receipt.template||'classic',...extra};
}

export function receiptHtml(sale,{width='80',business='ZENIX POS',branch='',cashier='',showLogo=true,logoData='',showCashier=true,showPaymentBreakdown=true,footer,locale='uz-Latn',timezone='Asia/Tashkent',dateFormat='DD.MM.YYYY',timeFormat='24',phone='',address='',showPhone=false,showAddress=false,template='classic',copies=1}={}){
 const language=normalizeLocale(locale),t=(key,params)=>translate(language,key,params),formatPrice=value=>formatProMoney(value,language);
 const paper=String(width);
 if(!['58','80'].includes(paper))throw Error(language==='uz-Latn'?'Unsupported receipt width':t('receipt.unsupportedWidth'));
 if(!sale||!Array.isArray(sale.items)||!sale.items.length)throw Error(t('receipt.incomplete'));
 const quantity=Math.max(1,Math.min(3,Math.floor(Number(copies)||1)));
 const chosenTemplate=['classic','compact','large'].includes(template)?template:'classic';
 const breakdown=paymentAmounts(sale), method=sale.paymentMethod||sale.metadata?.paymentMethod||'cash';
 const payments=showPaymentBreakdown
  ?Object.entries(breakdown).filter(([,n])=>money(n)>0).map(([name,n])=>`<p class="row"><span>${escape(labels[name]?t(labels[name]):name)}: </span><b>${escape(formatPrice(n))}</b></p>`).join('')
  :`<p class="row"><span>${escape(t("receipt.payment"))}: </span><b>${escape(labels[method]?t(labels[method]):method)}</b></p>`;
 const credit=money(sale.creditAmount),cash=money(breakdown.cash),tender=sale.cashTendered??sale.metadata?.cashTendered,change=sale.change??sale.metadata?.change;
 const customer=typeof sale.customer==='object'?sale.customer?.name:sale.customer;
 const total=sale.total??sale.saleTotal??0,discount=sale.discountTotal??sale.metadata?.frontendDiscountTotal??0,returned=money(sale.returnedTotal);
 const number=sale.saleNumber||sale.sale_number||sale.clientReference||sale.id||'—';
 const clerk=sale.sellerName||sale.seller||cashier;
 const due=sale.creditDueDate||sale.credit_due_date;
 const logo=showLogo?thermalLogoSource(logoData):'';
 const paperBody=`<main class="paper">
 <header><h1>${escape(business)}</h1>${showLogo?(logo?`<img class="receipt-logo" src="${logo}" alt="${escape(t("receipt.logo"))}">`:'<small class="brand">ZENIX POS</small>'):''}<p>${escape(sale.store||branch||t('receipt.branch'))}</p>${showPhone===true&&phone?`<p>${escape(t("receipt.phone",{phone}))}</p>`:''}${showAddress===true&&address?`<p>${escape(address)}</p>`:''}</header>
 <div class="rule"></div><p>${escape(t("receipt.number",{number}))}</p><p>${escape(receiptDate(sale,timezone,dateFormat,timeFormat,t))}</p>
 ${showCashier&&clerk?`<p>${escape(t("receipt.cashier",{name:clerk}))}</p>`:''}${customer?`<p>${escape(t("receipt.customer",{name:customer}))}</p>`:''}
 <div class="rule"></div><table aria-label="${escape(t("nav.products"))}"><tbody>${receiptRows(sale,t,formatPrice)}</tbody></table><div class="rule"></div>
 ${money(discount)>0?`<p class="row"><span>${escape(t("receipt.discount"))}</span><b>−${escape(formatPrice(discount))}</b></p>`:''}
 <p class="row grand"><span>${escape(t("receipt.total"))}</span><b>${escape(formatPrice(total))}</b></p>${returned>0?`<p class="row"><span>${escape(t("receipt.refunded"))}: </span><b>−${escape(formatPrice(returned))}</b></p><p class="row"><span>${escape(t("receipt.net"))}: </span><b>${escape(formatPrice(Math.max(0,money(total)-returned)))}</b></p>`:``}<div class="rule"></div>${payments}
 ${credit>0?`<p class="row"><span>${escape(t("payment.credit"))}: </span><b>${escape(formatPrice(credit))}</b></p>`:''}${credit>0&&due?`<p>${escape(t("payment.due"))}: ${escape(due)}</p>`:''}
 ${cash>0&&exists(tender)?`<p class="row"><span>${escape(t("receipt.tendered"))}: </span><b>${escape(formatPrice(tender))}</b></p>`:''}
 ${cash>0&&exists(change)?`<p class="row"><span>${escape(t("payment.change"))}: </span><b>${escape(formatPrice(change))}</b></p>`:''}
 <footer><p>${escape(footer??t("receipt.thanks"))}</p><small>${escape(t("receipt.nonFiscal"))}</small></footer></main>`;
 return `<!doctype html><html lang="${escape(language)}"><head><meta charset="utf-8"><title>${escape(t("receipt.title",{number}))}</title><style>
 @page{size:${paper}mm auto;margin:2mm}*{box-sizing:border-box}html,body{margin:0;padding:0;background:#fff;color:#000}
 body{font:12px/1.42 ui-monospace,SFMono-Regular,Consolas,"Courier New",monospace}
 .paper{width:${Number(paper)-4}mm;max-width:100%;margin:0 auto;padding:1mm 0 2mm;overflow-wrap:anywhere;break-after:page}
 .paper:last-child{break-after:auto}h1{font-size:17px;line-height:1.2;margin:0 0 3px;font-weight:700;overflow-wrap:anywhere}
 header,footer{text-align:center}header p{margin:3px 0}.brand{display:block;font-size:9px;letter-spacing:.07em}.receipt-logo{display:block;max-width:36mm;max-height:20mm;width:auto;height:auto;margin:3px auto}
 p{margin:5px 0;overflow-wrap:anywhere}.rule{border-top:1px dashed #111;margin:9px 0}
 table{width:100%;border-collapse:collapse;table-layout:fixed}td{padding:1px 0;vertical-align:top;overflow-wrap:anywhere}
 .item-detail td:last-child{text-align:right;width:39%}.item-name td{text-align:left;font-weight:650;padding-top:6px}
 .item-detail td{padding-bottom:6px}.discount{font-size:10px;color:#333}
 .row{display:flex;align-items:flex-start;justify-content:space-between;gap:6px}
 .row span{min-width:0;flex:1}.row b{max-width:57%;overflow-wrap:anywhere;text-align:right;font-weight:650}
 .grand{font-size:17px;font-weight:700;line-height:1.25}.grand b{font-size:18px}
 footer{margin-top:16px;font-size:11px}footer small{display:block;margin-top:7px;font-size:10px}
 @media print{.paper{max-width:none}body{-webkit-print-color-adjust:exact;print-color-adjust:exact}}
 .receipt-compact{font-size:11px;line-height:1.3}.receipt-compact .rule{margin:5px 0}.receipt-compact .item-name td{padding-top:3px}.receipt-compact .item-detail td{padding-bottom:3px}.receipt-compact footer{margin-top:10px}
 .receipt-large{font-family:Arial,sans-serif;font-size:14px;line-height:1.5}.receipt-large h1{font-size:19px}.receipt-large .grand,.receipt-large .grand b{font-size:20px}
 </style></head><body class="receipt-${chosenTemplate}">${Array.from({length:quantity},()=>paperBody).join('')}</body></html>`;
}
export function printReceipt(sale,options,onError){
 try{return printReportDocument(receiptHtml(sale,options),translate(normalizeLocale(options?.locale),'receipt.printTitle'),onError)}
 catch(error){onError?.(error)}
}
