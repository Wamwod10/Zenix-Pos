import {useEffect,useState} from 'react';
import {apiRequest} from '../../services/apiClient';
export const MOVEMENT_TYPES=Object.freeze({receive:'Kirim',add:'Qo‘shish',subtract:'Ayirish',sale:'Savdo',return:'Qaytarish',transfer_out:'Transfer chiqimi',transfer_in:'Transfer kirimi',transfer_cancel:'Transfer qaytimi',count:'Inventarizatsiya'});
export function useInventoryMovements({enabled,storeId,identity,query,type,revision}){
 const scope=JSON.stringify([storeId,identity,query.trim(),type,revision]),[cursor,setCursor]=useState({scope,page:1}),[retry,setRetry]=useState(0),[result,setResult]=useState(null);
 const page=cursor.scope===scope?cursor.page:1,limit=50,key=JSON.stringify([scope,page,retry]);
 useEffect(()=>{
  if(!enabled||!storeId)return;
  const controller=new AbortController();
  const timer=setTimeout(async()=>{try{
   const params=new URLSearchParams({storeId,q:query.trim(),type,limit:String(limit),offset:String((page-1)*limit)});
   const data=await apiRequest('/api/inventory/movements?'+params,{signal:controller.signal});
   if(controller.signal.aborted)return;
   if(!Array.isArray(data.movements)||!Number.isSafeInteger(data.total)||data.total<0)throw Error('Harakatlar javobi noto‘g‘ri');
   const last=Math.max(1,Math.ceil(data.total/limit));
   if(page>last){setCursor({scope,page:last});return}
   setResult({key,data});
  }catch(error){if(!controller.signal.aborted)setResult({key,error:error.message||'Harakatlar yuklanmadi'})}},180);
  return()=>{clearTimeout(timer);controller.abort()};
 },[enabled,key]);
 const current=enabled&&result?.key===key?result:null;
 return {rows:current?.data?.movements||[],total:current?.data?.total||0,page,totalPages:Math.max(1,Math.ceil((current?.data?.total||0)/limit)),loading:enabled&&!current,error:current?.error||'',setPage:page=>setCursor({scope,page}),reload:()=>setRetry(x=>x+1)};
}
