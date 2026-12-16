import {useLocale} from "../../i18n/LocaleContext";
import { useEffect, useMemo, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import {
  FiArchive, FiBox, FiDownload, FiEdit2, FiGrid, FiList, FiPackage, FiPlus,
  FiRotateCcw, FiSearch, FiZap, FiEye, FiImage, FiTrash2,
} from "react-icons/fi";
import { useAuth } from "../../context/AuthContext";
import { useStore } from "../../context/StoreContext";
import { useFeedback } from "../../context/FeedbackContext";
import { ROLES } from "../../config/roles";
import { formatPrice } from "../../utils/formatPrice";
import { isBarcodeDuplicate } from "../../utils/barcode";
import {prepareReceiptIdentities} from "../../utils/productIdentity";
import { ColumnPicker, EmptyState, FilePicker, PageHeader, StatCard, StatusBadge, PremiumSelect, PremiumCheckbox } from "../../components/Ui";
import Modal from "../../components/Modal";
import ProductAdvancedSettings from "../../components/ProductAdvancedSettings";
import { normalizePackaging, validateProductOptions } from "../../utils/productOptions";
import useUnsavedGuard from "../../utils/useUnsavedGuard";
import usePersistentColumns from "../../utils/usePersistentColumns";
import { buildFieldChanges } from "../../utils/auditChanges";
import { deleteLocalFile, readLocalFile, saveLocalFile } from "../../services/fileStore";
import "./product.scss";
import {productCatalogPdf} from "../../utils/productPdf";

const productAuditFields = [
  {key:"name",label:"Nomi"},{key:"sku",label:"SKU"},{key:"barcode",label:"Shtrix-kod"},
  {key:"category",label:"Kategoriya"},{key:"unit",label:"Birlik"},{key:"minStock",label:"Minimal qoldiq"},
  {key:"sellPrice",label:"Sotuv narxi"},{key:"wholesalePrice",label:"Ulgurji narx"},{key:"brand",label:"Brend"},
  {key:"variant",label:"Variant"},{key:"size",label:"O‘lcham"},{key:"color",label:"Rang"},
  {key:"weight",label:"Og‘irlik"},{key:"warranty",label:"Kafolat"},{key:"imageName",label:"Rasm"},
];

const emptyForm = {
  name:"", sku:"", barcode:"", category:"", unit:"dona", minStock:"5",
  sellPrice:"", wholesalePrice:"", brand:"", variant:"", size:"",
  color:"", weight:"", warranty:"",
  imageKey:"", imageName:"", packaging:[], manufacturedDate:"", expiryDate:"", volume:"", model:"", trackingMode:"none", lotTracking:false,
};

function ProductThumb({ product, className="" }){
  const [src,setSrc]=useState("");
  useEffect(()=>{
    let active=true;
    let objectUrl="";
    if(!product?.imageKey){setSrc("");return()=>{};}
    readLocalFile(product.imageKey).then((file)=>{
      if(!active||!file)return;
      objectUrl=URL.createObjectURL(file);
      setSrc(objectUrl);
    }).catch(()=>setSrc(""));
    return()=>{active=false;if(objectUrl)URL.revokeObjectURL(objectUrl)};
  },[product?.imageKey]);
  return <span className={`product-thumb ${src?"has-image":""} ${className}`.trim()}>{src?<img src={src} alt=""/>:<FiPackage/>}</span>;
}

function Products(){
  const {t}=useLocale();
  const { confirm, undo, notify } = useFeedback();
  const { currentUser } = useAuth();
  const {
    inventory, generateBarcode, saveProduct, setProductArchived, deleteProduct, patchProducts, uiPreferences, setUiPreferences, effectiveWorkspaceSettings:workspaceSettings,
    hasPermission, addActivityLog, stores, currentStoreId, getStoreStock, stockMovements,
  } = useStore();
  const location=useLocation();
  const navigate=useNavigate();
  const formBaselineRef=useRef(JSON.stringify(emptyForm));
  const [isMobileProductView,setIsMobileProductView]=useState(()=>typeof window!=="undefined"&&typeof window.matchMedia==="function"&&window.matchMedia("(max-width:700px)").matches);
  const [mobileProductView,setMobileProductView]=useState("grid");
  useEffect(()=>{
    if(typeof window==="undefined"||typeof window.matchMedia!=="function")return;
    const media=window.matchMedia("(max-width:700px)");
    const update=()=>setIsMobileProductView(media.matches);
    update();
    media.addEventListener?.("change",update);
    return()=>media.removeEventListener?.("change",update);
  },[]);
  const productView=isMobileProductView?mobileProductView:(uiPreferences.productView||"list");


  const [search,setSearch]=useState("");
  const [status,setStatus]=useState("active");
  const [productPage,setProductPage]=useState(1);
  const productsPerPage=48;
  const [modal,setModal]=useState(false);
  const [editing,setEditing]=useState(null);
  const [form,setForm]=useState(emptyForm);
  const [errors,setErrors]=useState({});
  const [saving,setSaving]=useState(false);
  const [imageFile,setImageFile]=useState(null);
  const [imageRemoved,setImageRemoved]=useState(false);
  const [imagePreview,setImagePreview]=useState("");

  const [scanOpen,setScanOpen]=useState(false);
  const [scanCode,setScanCode]=useState("");
  const [scanResult,setScanResult]=useState(null);
  const [detailProduct,setDetailProduct]=useState(null);
  const [selectedIds,setSelectedIds]=useState([]);

  const canEdit=hasPermission("productWrite",currentUser?.appRole);
  const canPermanentDelete=hasPermission("settingsWrite",currentUser?.appRole);
  const canReceive=hasPermission("inventoryAdjust",currentUser?.appRole);
  const branchLocked=[ROLES.CASHIER,ROLES.SALES,ROLES.WAREHOUSE].includes(currentUser?.appRole);
  const stockVisibleStores=stores.filter((store)=>store.active!==false&&(!branchLocked||store.id===currentStoreId));
  const hasAnyStock=(productId)=>stores.some((store)=>getStoreStock(productId,store.id)>0);
  const formDirty=Boolean(modal)&&(JSON.stringify(form)!==formBaselineRef.current||Boolean(imageFile)||imageRemoved);
  const guardFormClose=useUnsavedGuard(formDirty);
  const closeForm=()=>guardFormClose(()=>setModal(false));

  const openCreate=(prefill={})=>{
    if(!canEdit)return;
    const nextForm={...emptyForm,minStock:String(workspaceSettings.inventory.defaultLowStock??5),...prefill};
    setEditing(null);
    setForm(nextForm);
    setImageFile(null);setImageRemoved(false);setImagePreview("");
    formBaselineRef.current=JSON.stringify(nextForm);
    setErrors({});
    setModal(true);
  };
  const openEdit=(product)=>{
    if(!canEdit)return;
    const nextForm={
      ...emptyForm, ...product.metadata, ...product,
      name:product.name||"", sku:product.sku||"", barcode:String(product.barcode??""),
      category:product.category||"", unit:product.unit||"dona", minStock:String(product.minStock??5),
      sellPrice:String(product.sellPrice??product.price??0), wholesalePrice:String(product.wholesalePrice??0),
      brand:product.brand||"", variant:product.variant||"", size:product.size||"", color:product.color||"",
      weight:product.weight||"", warranty:product.warranty||"", imageKey:product.imageKey||"", imageName:product.imageName||"",
    };
    setEditing(product);
    setForm(nextForm);
    setImageFile(null);setImageRemoved(false);setImagePreview("");
    formBaselineRef.current=JSON.stringify(nextForm);
    setErrors({});
    setModal(true);
  };

  useEffect(()=>{
    let active=true;
    let objectUrl="";
    if(!modal||imageRemoved){setImagePreview("");return()=>{};}
    if(imageFile){
      objectUrl=URL.createObjectURL(imageFile);
      setImagePreview(objectUrl);
      return()=>{if(objectUrl)URL.revokeObjectURL(objectUrl)};
    }
    if(!form.imageKey){setImagePreview("");return()=>{};}
    readLocalFile(form.imageKey).then((file)=>{
      if(!active||!file)return;
      objectUrl=URL.createObjectURL(file);
      setImagePreview(objectUrl);
    }).catch(()=>setImagePreview(""));
    return()=>{active=false;if(objectUrl)URL.revokeObjectURL(objectUrl)};
  },[modal,form.imageKey,imageFile,imageRemoved]);

  useEffect(()=>{
    if(new URLSearchParams(location.search).get("new")==="1"&&canEdit)openCreate();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  },[location.search]);

  const filtered=useMemo(()=>inventory.filter((product)=>(status==="archived"?product.archived:!product.archived)
    && `${product.name} ${product.sku} ${product.barcode} ${product.category} ${product.brand}`.toLowerCase().includes(search.toLowerCase())),[inventory,status,search]);
  const hasCatalogProducts=inventory.some(product=>!product.archived);
  const productTotalPages=Math.max(1,Math.ceil(filtered.length/productsPerPage));
  const visiblePageProducts=useMemo(()=>filtered.slice((productPage-1)*productsPerPage,productPage*productsPerPage),[filtered,productPage]);
  useEffect(()=>setProductPage(1),[search,status]);
  useEffect(()=>{if(productPage>productTotalPages)setProductPage(productTotalPages)},[productPage,productTotalPages]);
  const categories=useMemo(()=>[...new Set(inventory.map((product)=>String(product.category||"").trim()).filter(Boolean))].sort((a,b)=>a.localeCompare(b,"uz")),[inventory]);
  const categoryCount=categories.length;
  const low=inventory.filter((product)=>!product.archived&&product.quantity>0&&product.quantity<=product.minStock).length;
  const out=inventory.filter((product)=>!product.archived&&product.quantity<=0).length;
  const productColumnDefs=[
    {id:"sku",label:"SKU / Shtrix-kod"},{id:"category",label:"Kategoriya"},{id:"price",label:"Sotuv narxi"},{id:"stock",label:"Qoldiq"},{id:"status",label:"Holat"},
  ];
  const productColumnsControl=usePersistentColumns("zenix_product_columns",productColumnDefs,{initialVisible:uiPreferences.productColumns||productColumnDefs.map((column)=>column.id)});
  const {visible:productColumns,toggle:toggleProductColumn,orderedVisibleDefinitions:orderedProductColumns,columnStyle:productColumnStyle}=productColumnsControl;
  const allVisibleSelected=visiblePageProducts.length>0&&visiblePageProducts.every((product)=>selectedIds.includes(product.id));
  const toggleSelectAll=()=>setSelectedIds(allVisibleSelected?selectedIds.filter((id)=>!visiblePageProducts.some((product)=>product.id===id)):[...new Set([...selectedIds,...visiblePageProducts.map((product)=>product.id)])]);
  const toggleSelected=(id)=>setSelectedIds((ids)=>ids.includes(id)?ids.filter((item)=>item!==id):[...ids,id]);
  const selectedIdSet=useMemo(()=>new Set(selectedIds),[selectedIds]);
  const selectedProducts=useMemo(()=>inventory.filter((product)=>selectedIdSet.has(product.id)),[inventory,selectedIdSet]);
  const bulkSetCategory=async(nextCategory)=>{
    if(!canEdit||!selectedProducts.length)return;
    const category=nextCategory==="__none__"?"":nextCategory;
    const before=selectedProducts.map((product)=>({id:product.id,category:product.category||""}));
    const ids=before.map((item)=>item.id);
    const result=await patchProducts(ids,{category});
    if(!result.success){notify({tone:"danger",title:"Kategoriya yangilanmadi",message:result.message});return}
    setSelectedIds([]);
    addActivityLog({type:"product",title:"Mahsulotlar kategoriyasi o‘zgartirildi",description:`${ids.length} ta mahsulot · ${category||"Kategoriyasiz"}`});
    undo({title:"Kategoriya yangilandi",message:`${ids.length} ta mahsulot · ${category||"Kategoriyasiz"}`,onUndo:async()=>{const restored=await patchProducts(ids,before.map(row=>({productId:row.id,patch:{category:row.category}})));if(!restored.success)notify({tone:"danger",title:"Kategoriya tiklanmadi",message:restored.message})}});
  };
  const bulkArchive=async()=>{
    if(!canEdit||!selectedProducts.length)return;
    const nextArchived=status!=="archived";
    if(nextArchived){
      const stocked=selectedProducts.filter((product)=>hasAnyStock(product.id));
      if(stocked.length){notify({tone:"warning",title:"Qoldig‘i bor mahsulot arxivlanmaydi",message:`${stocked[0].name}${stocked.length>1?` va yana ${stocked.length-1} ta mahsulot`:""}: avval filiallar bo‘yicha qoldiqni nolga tushiring.`});return}
    }
    const accepted=await confirm({title:nextArchived?"Tanlangan mahsulotlarni arxivlaysizmi?":"Tanlangan mahsulotlarni tiklaysizmi?",message:`${selectedProducts.length} ta mahsulot ${nextArchived?"savdo katalogidan yashiriladi":"yana katalogda ko‘rinadi"}.`,confirmLabel:nextArchived?"Arxivlash":"Tiklash",cancelLabel:"Bekor qilish",tone:nextArchived?"danger":"primary"});
    if(!accepted)return;
    const ids=selectedProducts.map((product)=>product.id);
    const before=selectedProducts.map((product)=>({id:product.id,archived:product.archived}));
    const result=await patchProducts(ids,{archived:nextArchived});
    if(!result.success){notify({tone:"danger",title:"Mahsulotlar yangilanmadi",message:result.message});return}
    setSelectedIds([]);
    addActivityLog({type:"product",title:nextArchived?"Mahsulotlar arxivlandi":"Mahsulotlar tiklandi",description:`${ids.length} ta mahsulot`});
    undo({title:nextArchived?"Mahsulotlar arxivlandi":"Mahsulotlar tiklandi",message:`${ids.length} ta mahsulot`,onUndo:async()=>{const restored=await patchProducts(ids,before.map(row=>({productId:row.id,patch:{archived:row.archived}})));if(!restored.success)notify({tone:"danger",title:"Mahsulotlar tiklanmadi",message:restored.message})}});
  };
  const lastReceiveByProduct=useMemo(()=>{
    const map=new Map();
    for(const item of stockMovements){
      if(!String(item.type||"").includes("Kirim"))continue;
      const key=String(item.productId||"");
      const current=map.get(key);
      const at=Date.parse(item.createdAt||item.dateISO||0)||0;
      if(!current||at>current.at)map.set(key,{item,at});
    }
    return map;
  },[stockMovements]);
  const productById=useMemo(()=>new Map(inventory.map((item)=>[String(item.id),item])),[inventory]);
  const productLastReceive=(productId)=>lastReceiveByProduct.get(String(productId))?.item||null;
  const productLastSale=(productId)=>{
    const product=productById.get(String(productId));
    if(!product?.lastSaleAt)return null;
    const soldAt=new Date(product.lastSaleAt);
    return {createdAt:product.lastSaleAt,dateISO:Number.isNaN(soldAt.getTime())?String(product.lastSaleAt).slice(0,10):soldAt.toISOString().slice(0,10)};
  };

  const validate=()=>{
    const nextErrors=validateProductOptions(form);
    const sku=form.sku.trim();
    const barcode=String(form.barcode??"").trim();
    if(form.name.trim().length<2)nextErrors.name="Mahsulot nomini kiriting";
    if(!sku&&editing)nextErrors.sku="SKU majburiy";
    if(sku&&inventory.some((product)=>product.id!==editing?.id&&String(product.sku||"").toLowerCase()===sku.toLowerCase()))nextErrors.sku="Bu SKU katalogda allaqachon mavjud";
    if(isBarcodeDuplicate(inventory,barcode,editing?.id))nextErrors.barcode="Bu shtrix-kod allaqachon mavjud";
    if(!Number.isFinite(Number(form.sellPrice))||Number(form.sellPrice)<0)nextErrors.sellPrice="Narx noto‘g‘ri";
    setErrors(nextErrors);
    return !Object.keys(nextErrors).length;
  };
  const generateProductBarcode=async()=>{
    const result=await generateBarcode();
    if(!result.success){setErrors((current)=>({...current,barcode:result.message}));return}
    const barcode=result.barcode;
    setErrors((current)=>({...current,barcode:""}));
    setForm((state)=>({...state,barcode,sku:!state.sku?.trim()||state.sku===`BC-${state.barcode}`?`BC-${barcode}`:state.sku}));
  };

  const save=async(addAnother=false)=>{
    if(saving||!validate())return;
    setSaving(true);
    let identity={sku:form.sku.trim(),barcode:String(form.barcode??"").trim()};
    if(!editing){try{[identity]=await prepareReceiptIdentities([{name:form.name,...identity}],inventory,generateBarcode)}catch(error){setSaving(false);setErrors(current=>({...current,form:error.message}));return}}
    let nextImageKey=form.imageKey||"";
    let nextImageName=form.imageName||"";
    try{
      if(imageRemoved&&form.imageKey){
        nextImageKey="";nextImageName="";
      }
      if(imageFile){
        nextImageKey=await saveLocalFile(imageFile,'product');
        nextImageName=imageFile.name||"Mahsulot rasmi";
      }
    }catch{
      setErrors((current)=>({...current,image:"Rasmni saqlab bo‘lmadi. Boshqa rasm tanlab ko‘ring."}));
      setSaving(false);
      return;
    }
    const payload={
      ...(editing?.metadata||{}), packaging:normalizePackaging(form.packaging||[]), manufacturedDate:form.manufacturedDate||"", expiryDate:form.expiryDate||"", volume:form.volume||"",model:form.model||"",trackingMode:form.trackingMode||"none",lotTracking:Boolean(form.lotTracking),
      name:form.name.trim(), sku:identity.sku, barcode:identity.barcode,
      category:String(form.category||"").trim(), unit:form.unit||"dona", minStock:Number(form.minStock||0),
      sellPrice:Number(form.sellPrice||0), wholesalePrice:Number(form.wholesalePrice||0), price:Number(form.sellPrice||0),
      brand:String(form.brand||"").trim(), variant:String(form.variant||"").trim(), size:String(form.size||"").trim(),
      color:String(form.color||"").trim(), weight:String(form.weight||"").trim(), warranty:String(form.warranty||"").trim(),
      imageKey:nextImageKey,imageName:nextImageName,archived:editing?.archived??false,
      ...(editing?{}:{quantity:0,stock:0,costPrice:0,stockByStore:{}}),
    };
    const changes=editing?buildFieldChanges(editing,payload,productAuditFields):[];
    const result=await saveProduct({id:editing?.id||null,payload:{...payload,costPrice:editing?.referenceCostPrice??editing?.costPrice??0}});
    if(!result.success){
      if(imageFile&&nextImageKey&&nextImageKey!==form.imageKey)deleteLocalFile(nextImageKey).catch(()=>{});
      setSaving(false);setErrors((current)=>({...current,form:result.message,code:result.code}));notify({tone:"danger",title:"Mahsulot saqlanmadi",message:result.message});return;
    }
    if(form.imageKey&&(imageRemoved||imageFile))deleteLocalFile(form.imageKey).catch(()=>{});
    addActivityLog({type:"product",title:editing?"Katalog yozuvi tahrirlandi":"Katalogga mahsulot qo‘shildi",description:payload.name,changes,metadata:{productId:result.product?.id||editing?.id||null}});
    setSaving(false);setImageFile(null);setImageRemoved(false);setImagePreview("");setModal(false);
    if(addAnother)openCreate();
  };

  const archive=async(product)=>{
    if(!canEdit)return;
    const nextArchived=!product.archived;
    if(nextArchived){
      if(hasAnyStock(product.id)){const locations=stores.filter(store=>getStoreStock(product.id,store.id)>0).map(store=>`${store.name}: ${getStoreStock(product.id,store.id)} ${product.unit||"dona"}`).join(" · ");notify({tone:"warning",title:"Mahsulotni arxivlab bo‘lmaydi",message:`Qoldiq mavjud — ${locations}. Avval qoldiqni transfer, sotuv yoki inventarizatsiya orqali nolga tushiring.`});return}
      const accepted=await confirm({title:"Mahsulotni arxivlaysizmi?",message:`${product.name} savdo katalogidan yashiriladi. Kerak bo‘lsa keyin qayta tiklash mumkin.`,confirmLabel:"Arxivlash",cancelLabel:"Bekor qilish",tone:"danger"});
      if(!accepted)return;
    }
    const result=await setProductArchived(product.id,nextArchived);
    if(!result.success){
      const locations=Array.isArray(result.details?.stockLocations)?result.details.stockLocations.filter((row)=>Number(row.quantity||0)!==0).map((row)=>`${row.storeName||"Filial"}: ${Number(row.quantity||0)} ${product.unit||"dona"}`).join(" · "):"";
      const message=result.code==="PRODUCT_HAS_STOCK"&&locations?`Qoldiq mavjud — ${locations}. Avval qoldiqni transfer, sotuv yoki inventarizatsiya orqali nolga tushiring.`:result.message;
      notify({tone:"danger",title:"Mahsulot holati o‘zgarmadi",message});return
    }
    addActivityLog({type:"product",title:nextArchived?"Mahsulot arxivlandi":"Mahsulot tiklandi",description:product.name,before:product.archived?"Arxivda":"Faol",after:nextArchived?"Arxivda":"Faol",changes:[{field:"archived",label:"Holat",before:product.archived?"Arxivda":"Faol",after:nextArchived?"Arxivda":"Faol"}]});
    if(nextArchived)undo({title:"Mahsulot arxivlandi",message:product.name,onUndo:async()=>{await setProductArchived(product.id,false);addActivityLog({type:"product",title:"Arxivlash bekor qilindi",description:product.name})}});
  };

  const permanentlyDelete=async(product)=>{
    if(!canPermanentDelete)return;
    const accepted=await confirm({title:"Mahsulotni butunlay o‘chirish",message:`${product.name} faqat tarixiy savdo, kirim, transfer yoki inventarizatsiyada ishlatilmagan bo‘lsa butunlay o‘chiriladi. Bu amalni ortga qaytarib bo‘lmaydi.`,confirmLabel:"Butunlay o‘chirish",cancelLabel:"Bekor qilish",tone:"danger",requireText:product.name,requireTextLabel:`Tasdiqlash uchun mahsulot nomini aynan yozing: ${product.name}`});
    if(!accepted)return;
    const result=await deleteProduct(product.id);
    if(!result.success){notify({tone:"danger",title:"Mahsulot o‘chirilmadi",message:result.message});return}
    if(detailProduct?.id===product.id)setDetailProduct(null);
    notify({tone:"success",title:"Mahsulot butunlay o‘chirildi",message:product.name});
  };

  const exportPdf=async()=>{
    try{const response=await fetch(`${import.meta.env.BASE_URL}fonts/NotoSans.ttf`);if(!response.ok)throw new Error("PDF font yuklanmadi");const fontBytes=new Uint8Array(await response.arrayBuffer());
    const pdf=productCatalogPdf(filtered,{fontBytes,storeName:stores.find(store=>store.id===currentStoreId)?.name||"",exportDate:new Date().toISOString().slice(0,10)});
    const url=URL.createObjectURL(pdf);
    const link=document.createElement("a");link.href=url;link.download="zenix-products.pdf";link.click();
    setTimeout(()=>URL.revokeObjectURL(url),1000);
    }catch(error){notify({tone:"error",title:"PDF eksport bajarilmadi",message:error.message})}
  };

  const lookupBarcode=()=>{
    const barcode=String(scanCode??"").trim();if(!barcode)return;
    const local=inventory.find((product)=>String(product.barcode||"")===barcode);
    if(local){if(canReceive){setScanOpen(false);setScanCode("");navigate(`/inventory?receive=1&product=${encodeURIComponent(local.id)}`);}else setScanResult({type:"local",product:local});return;}
    setScanResult({type:"new",product:{barcode,sku:`BC-${barcode}`}});
  };
  const createFromScan=()=>{
    const product=scanResult?.product||{};setScanOpen(false);setScanCode("");setScanResult(null);
    openCreate({barcode:String(product.barcode||""),sku:product.sku||`BC-${product.barcode||""}`,name:product.name||"",brand:product.brand||"",category:product.category||"",unit:product.unit||"dona",variant:product.variant||"",size:product.size||"",color:product.color||"",weight:product.weight||""});
  };

  return <div className="pro-page products-pro">
    <PageHeader title={t("nav.products")} subtitle={t("product.subtitle")} actions={<>
      <button className="pro-btn secondary" onClick={exportPdf}><FiDownload/> {t("common.pdfExport")}</button>
      {canEdit&&<><button className="pro-btn secondary" onClick={()=>setScanOpen(true)}><FiZap/> {t("stock.barcode")}</button><button className="pro-btn secondary" onClick={()=>openCreate()}><FiPlus/> {t("product.catalogEntry")}</button></>}
      {canReceive&&<button className="pro-btn primary" onClick={()=>navigate("/inventory?receive=1")}><FiPlus/> {t("product.stockReceive")}</button>}
    </>}/>

    <div className="product-onboarding-strip"><div><FiGrid/><span><strong>{t("product.newArrival")}</strong><small>{t("product.receiveDescription")}</small></span></div>{canReceive&&<button onClick={()=>navigate("/inventory?receive=1")}>{t("product.stockReceive")}</button>}</div>

    <div className="pro-stat-grid"><StatCard icon={FiPackage} label={t("product.active")} value={inventory.filter((product)=>!product.archived).length} hint={`${categoryCount} ta kategoriya`} tone="blue"/><StatCard icon={FiBox} label={t("product.stockPositions")} value={inventory.filter((product)=>!product.archived&&Number(product.quantity||0)>0).length} hint={t("product.currentBranch")} tone="green"/><StatCard icon={FiArchive} label={t("stock.low")} value={low} hint={t("product.belowMin")} tone="orange"/><StatCard icon={FiPackage} label={t("stock.out")} value={out} hint={t("product.zeroStock")} tone="red"/></div>

    <section className="pro-card"><div className="pro-toolbar product-toolbar"><div className="pro-search"><FiSearch/><input value={search} onChange={(event)=>setSearch(event.target.value)} placeholder={t("product.search")}/></div><div className="product-toolbar-actions"><div className="pro-tabs"><button className={status==="active"?"active":""} onClick={()=>{setStatus("active");setSelectedIds([])}}>Faol</button><button className={status==="archived"?"active":""} onClick={()=>{setStatus("archived");setSelectedIds([])}}>Arxiv</button></div>{productView==="list"&&<ColumnPicker columns={productColumnDefs} visible={productColumns} order={productColumnsControl.order} widths={productColumnsControl.widths} views={productColumnsControl.views} onToggle={toggleProductColumn} onMove={productColumnsControl.move} onWidth={productColumnsControl.setWidth} onReset={productColumnsControl.reset} onSaveView={productColumnsControl.saveView} onApplyView={productColumnsControl.applyView} onDeleteView={productColumnsControl.deleteView}/>}<div className="product-view-switch" aria-label={t("product.viewMode")}><button className={productView==="grid"?"active":""} onClick={()=>{if(isMobileProductView)setMobileProductView("grid");else setUiPreferences({productView:"grid"});setSelectedIds([])}} aria-label={t("common.cards")} aria-pressed={productView==="grid"} title={t("common.cards")}><FiGrid/></button><button className={productView==="list"?"active":""} onClick={()=>{if(isMobileProductView)setMobileProductView("list");else setUiPreferences({productView:"list"})}} aria-label={t("common.table")} aria-pressed={productView==="list"} title={t("common.table")}><FiList/></button></div></div></div>
      {productView==="list"&&selectedIds.length>0&&<div className="product-bulk-bar"><span><strong>{selectedIds.length}</strong> ta mahsulot tanlandi</span>{status!=="archived"&&<PremiumSelect className="bulk-category-select" value="" onChange={(event)=>event.target.value&&bulkSetCategory(event.target.value)}><option value="" disabled>{t("product.categoryChange")}</option><option value="__none__">{t("product.noCategory")}</option>{categories.map((category)=><option key={category} value={category}>{category}</option>)}</PremiumSelect>}<button className={`pro-btn ${status==="archived"?"secondary":"danger"}`} onClick={bulkArchive}>{status==="archived"?<><FiRotateCcw/> {t("common.restore")}</>:<><FiArchive/> {t("common.archiveAction")}</>}</button><button className="pro-btn ghost" onClick={()=>setSelectedIds([])}>{t("common.unselect")}</button></div>}
      {!filtered.length?<EmptyState icon={FiPackage} title={status==="archived"?"Arxiv bo‘sh":hasCatalogProducts?"Mahsulot topilmadi":"Birinchi mahsulotni kiriting"} message={status==="archived"?"Hozircha arxivlangan mahsulot yo‘q.":hasCatalogProducts?"Qidiruvni o‘zgartiring yoki katalogdagi mahsulotlarni ko‘ring.":canEdit?"Katalogga mahsulot nomi va sotuv narxini qo‘shing. Qoldiqni keyin Ombor → Kirim orqali kiritasiz.":"Mahsulot qo‘shish uchun mas’ul xodimga murojaat qiling."} action={status!=="archived"?(hasCatalogProducts?<button type="button" className="pro-btn secondary" onClick={()=>setSearch("")}>{t("common.clearSearch")}</button>:canEdit?<button type="button" className="pro-btn primary" onClick={()=>openCreate()}><FiPlus/> {t("product.first")}</button>:null):null}/>:productView==="list"?<div className="pro-table-wrap product-table-wrap mobile-card-wrap native-scroll-table"><table className="pro-table product-table mobile-card-table"><thead><tr><th className="product-select-col"><PremiumCheckbox checked={allVisibleSelected} onChange={toggleSelectAll} aria-label={t("product.selectAll")}/></th><th>{t("receipt.product")}</th>{orderedProductColumns.map((column)=><th key={column.id} style={productColumnStyle(column.id)}>{column.label}</th>)}{canEdit&&<th/>}</tr></thead><tbody>{visiblePageProducts.map((product)=>{const stockTone=product.quantity<=0?"danger":product.quantity<=product.minStock?"warning":"success";return <tr key={product.id} className={selectedIds.includes(product.id)?"selected":""}><td className="product-select-col" data-label={t("ui.select")}><PremiumCheckbox checked={selectedIds.includes(product.id)} onChange={()=>toggleSelected(product.id)} aria-label={`${product.name} mahsulotini tanlash`}/></td><td data-label={t("receipt.product")}><button className="product-table-name product-name-button" onClick={()=>setDetailProduct(product)}><ProductThumb product={product} className="product-soft-icon"/><span><strong>{product.name}</strong><small>{product.brand||"Katalog mahsuloti"}</small></span></button></td>{orderedProductColumns.map((column)=>{
          if(column.id==="sku")return <td key={column.id} style={productColumnStyle(column.id)} data-label={column.label}><strong>{product.sku||"—"}</strong><small className="mono-cell">{product.barcode||"Shtrix-kod yo‘q"}</small></td>;
          if(column.id==="category")return <td key={column.id} style={productColumnStyle(column.id)} data-label={column.label}>{product.category||"—"}</td>;
          if(column.id==="price")return <td key={column.id} style={productColumnStyle(column.id)} data-label={column.label}><strong>{formatPrice(product.sellPrice)}</strong></td>;
          if(column.id==="stock")return <td key={column.id} style={productColumnStyle(column.id)} data-label={column.label}><strong>{product.quantity} {product.unit||"dona"}</strong></td>;
          if(column.id==="status")return <td key={column.id} style={productColumnStyle(column.id)} data-label={column.label}><StatusBadge tone={stockTone}>{product.quantity<=0?"Tugagan":product.quantity<=product.minStock?"Kam qolgan":"Mavjud"}</StatusBadge></td>;
          return null;
        })}{canEdit&&<td data-label={t("stock.actions")}><div className="pro-row-actions product-row-actions">{canReceive&&<button className="pro-icon-btn" onClick={()=>navigate(`/inventory?receive=1&product=${encodeURIComponent(product.id)}`)} aria-label={t("product.receive")} title={t("product.receive")}><FiPlus/></button>}<button className="pro-icon-btn" onClick={()=>setDetailProduct(product)} aria-label={t("common.view")} title={t("common.view")}><FiEye/></button><button className="pro-icon-btn" onClick={()=>openEdit(product)} aria-label={t("common.edit")} title={t("common.edit")}><FiEdit2/></button><details className="product-row-extra"><summary aria-label={t("common.moreActions")} title={t("common.moreActions")}><span aria-hidden="true">···</span></summary><div className="product-row-extra-menu"><button type="button" onClick={()=>archive(product)}>{product.archived?<FiRotateCcw/>:<FiArchive/>}{product.archived?"Tiklash":"Arxivlash"}</button>{canPermanentDelete&&<button type="button" className="danger" onClick={()=>permanentlyDelete(product)}><FiTrash2/> {t("product.deletePermanent")}</button>}</div></details></div></td>}</tr>})}</tbody></table></div>:<div className="product-grid-pro view-grid">{visiblePageProducts.map((product)=>{const stockTone=product.quantity<=0?"danger":product.quantity<=product.minStock?"warning":"success";return <article className="product-card-pro" key={product.id}><div className="product-card-main" role="button" tabIndex="0" onClick={()=>setDetailProduct(product)} onKeyDown={(event)=>{if(event.key==="Enter"||event.key===" "){event.preventDefault();setDetailProduct(product)}}}><div className="product-title-row"><div><ProductThumb product={product} className="product-soft-icon"/><h3>{product.name}</h3><span>{product.sku}{product.barcode?` · ${product.barcode}`:""}</span></div><StatusBadge tone={stockTone}>{product.quantity<=0?"Tugagan":product.quantity<=product.minStock?"Kam qolgan":"Mavjud"}</StatusBadge></div><div className="product-meta"><span><small>{t("pos.category")}</small><b>{product.category||"—"}</b></span><span><small>{t("stock.sellingPrice")}</small><b>{formatPrice(product.sellPrice)}</b></span><span><small>{t("stock.balance")}</small><b>{product.quantity} {product.unit||"dona"}</b></span></div></div>{canEdit&&<div className="product-actions"><div className="product-actions-main">{canReceive&&<button onClick={()=>navigate(`/inventory?receive=1&product=${encodeURIComponent(product.id)}`)}><FiPlus/> {t("inventory.receive")}</button>}<button onClick={()=>openEdit(product)}><FiEdit2/> {t("common.edit")}</button></div><details className="product-card-extra"><summary>{t("common.moreActions")} <span aria-hidden="true">⌄</span></summary><div className="product-card-extra-actions"><button type="button" className="product-archive-action" onClick={()=>archive(product)}>{product.archived?<><FiRotateCcw/> {t("common.restore")}</>:<><FiArchive/> {t("common.archiveAction")}</>}</button>{canPermanentDelete&&<button type="button" className="product-archive-action danger" onClick={()=>permanentlyDelete(product)}><FiTrash2/> {t("product.deletePermanent")}</button>}</div></details></div>}</article>})}</div>}{filtered.length>productsPerPage&&<div className="platform-pagination"><span>{filtered.length} ta mahsulot · {productPage}/{productTotalPages} sahifa</span><div><button className="pro-btn secondary" disabled={productPage===1} onClick={()=>setProductPage(value=>Math.max(1,value-1))}>{t("common.previous")}</button><button className="pro-btn secondary" disabled={productPage===productTotalPages} onClick={()=>setProductPage(value=>Math.min(productTotalPages,value+1))}>{t("common.next")}</button></div></div>}</section>

    <Modal open={!!detailProduct} onClose={()=>setDetailProduct(null)} title={detailProduct?.name||"Mahsulot"} subtitle={t("product.catalogStock")} size="lg" footer={<><button className="pro-btn secondary" onClick={()=>setDetailProduct(null)}>{t("common.close")}</button>{canReceive&&detailProduct&&<button className="pro-btn primary" onClick={()=>{setDetailProduct(null);navigate(`/inventory?receive=1&product=${encodeURIComponent(detailProduct.id)}`)}}><FiPlus/> {t("product.stockReceive")}</button>}</>}>
      {detailProduct&&<div className="product-detail"><div className="product-detail-hero"><ProductThumb product={detailProduct} className="product-detail-image"/><div><strong>{detailProduct.name}</strong><span>{detailProduct.brand||detailProduct.category||"Katalog mahsuloti"}</span></div></div><div className="product-detail-summary"><span><small>SKU</small><strong>{detailProduct.sku||"—"}</strong></span><span><small>{t("stock.barcode")}</small><strong>{detailProduct.barcode||"—"}</strong></span><span><small>{t("stock.sellingPrice")}</small><strong>{formatPrice(detailProduct.sellPrice)}</strong></span><span><small>{t("product.totalStock")}</small><strong>{detailProduct.quantity} {detailProduct.unit||"dona"}</strong></span></div><div className="product-detail-section"><div className="receive-section-title"><strong>{t("product.branchStock")}</strong><span>{branchLocked?"Joriy filialdagi real qoldiq":"Har bir faol filialdagi real qoldiq"}</span></div><div className="product-store-stock">{stockVisibleStores.map((store)=><div key={store.id}><span><strong>{store.name}</strong><small>{store.id===currentStoreId?"Joriy filial":"Filial"}</small></span><b>{getStoreStock(detailProduct.id,store.id)} {detailProduct.unit||"dona"}</b></div>)}</div></div><div className="product-detail-timeline"><span><small>{t("product.lastReceive")}</small><strong>{productLastReceive(detailProduct.id)?.date||productLastReceive(detailProduct.id)?.dateISO||"Hali kirim bo‘lmagan"}</strong></span><span><small>{t("product.lastSale")}</small><strong>{productLastSale(detailProduct.id)?.date||productLastSale(detailProduct.id)?.dateISO||"Hali sotilmagan"}</strong></span></div></div>}
    </Modal>

    <Modal open={scanOpen} onClose={()=>{setScanOpen(false);setScanResult(null)}} title={t("product.quickBarcode")} subtitle={t("product.scanHint")} size="sm" footer={<><button className="pro-btn secondary" onClick={()=>setScanOpen(false)}>{t("common.close")}</button>{scanResult&&scanResult.type!=="local"&&<button className="pro-btn primary" onClick={createFromScan}>{t("product.create")}</button>}</>}>
      <div className="scan-add-box"><label className="pro-field"><span>{t("product.barcodeGtin")}</span><input autoFocus value={scanCode} onChange={(event)=>{setScanCode(event.target.value);setScanResult(null)}} onKeyDown={(event)=>event.key==="Enter"&&lookupBarcode()} placeholder={t("product.scanPlaceholder")} inputMode="numeric"/></label><button className="pro-btn secondary" onClick={lookupBarcode}>{t("pos.check")}</button></div>
      {scanResult&&<div className={`catalog-result ${scanResult.type}`}><FiPackage/><span><strong>{scanResult.type==="local"?scanResult.product.name:scanResult.type==="catalog"?scanResult.product.name:"Yangi shtrix-kod"}</strong><small>{scanResult.type==="local"?"Bu mahsulot joriy katalogda allaqachon bor.":scanResult.type==="catalog"?"Zenix POS katalogidan topildi. Narx va qoldiqni kiriting.":"Katalogda topilmadi. Shtrix-kod avtomatik to‘ldiriladi."}</small></span></div>}
    </Modal>

    <Modal open={modal} onClose={closeForm} title={editing?"Katalog yozuvini tahrirlash":"Katalogga mahsulot qo‘shish"} subtitle={t("product.formHint")} size="lg" footer={<><button className="pro-btn secondary" onClick={closeForm}>{t("common.cancel")}</button><button className="pro-btn secondary" disabled={saving} onClick={()=>save(true)}>{t("product.saveAdd")}</button><button className="pro-btn primary" disabled={saving} onClick={()=>save()}>{saving?"Saqlanmoqda...":"Saqlash"}</button></>}>
      <div className="pro-form-grid"><div className="product-media-field full"><div className="product-media-preview">{imagePreview?<img src={imagePreview} alt={t("product.image")}/>:<FiImage/>}</div><div className="product-media-picker"><strong>{t("product.image")}</strong><span>{t("product.imageHint")}</span><FilePicker file={imageFile} existingName={imageRemoved?"":form.imageName} accept="image/jpeg,image/png,image/webp" label={t("product.chooseImage")} hint={t("product.imageFormats")} onChange={(file)=>{if(file&&file.size>5*1024*1024){setErrors((current)=>({...current,image:"Rasm hajmi 5 MB dan oshmasin."}));return;}setErrors((current)=>({...current,image:""}));setImageFile(file);setImageRemoved(false)}} onClear={()=>{setImageFile(null);setImageRemoved(Boolean(form.imageKey));setImagePreview("")}}/>{errors.image&&<small className="field-error">{errors.image}</small>}</div></div><label className="pro-field full"><span>{t("product.nameRequired")}</span><input autoFocus value={form.name} onChange={(event)=>setForm({...form,name:event.target.value})}/>{errors.name&&<small className="field-error">{errors.name}</small>}</label><label className="pro-field"><span>SKU {editing?"*":"(avtomatik)"}</span><input value={form.sku} onChange={(event)=>setForm({...form,sku:event.target.value})}/>{errors.sku&&<small className="field-error">{errors.sku}</small>}</label><div className="pro-field"><span>{t("product.barcodeAuto")}</span><div className="field-action-row"><input value={form.barcode} onChange={(event)=>setForm({...form,barcode:event.target.value})}/><button type="button" className="pro-btn secondary" onClick={generateProductBarcode}>{t("common.create")}</button></div>{errors.barcode&&<small className="field-error">{errors.barcode}</small>}</div><label className="pro-field"><span>{t("pos.category")}</span><input value={form.category} onChange={(event)=>setForm({...form,category:event.target.value})}/></label><label className="pro-field"><span>{t("product.priceRequired")}</span><input type="number" min="0" value={form.sellPrice} onChange={(event)=>setForm({...form,sellPrice:event.target.value})}/>{errors.sellPrice&&<small className="field-error">{errors.sellPrice}</small>}</label><ProductAdvancedSettings value={form} onChange={setForm} errors={errors}>{canReceive&&<div className="full"><button type="button" className="pro-btn secondary" onClick={()=>guardFormClose(()=>{setModal(false);navigate("/inventory?receive=quick")})}>{t("product.bulkReceive")}</button></div>}</ProductAdvancedSettings>{errors.form&&<div className="field-error full" role="alert"><span>{errors.form}</span>{errors.code==='PRODUCT_LIMIT'&&(hasPermission('moduleBilling',currentUser?.appRole)?<button type="button" className="pro-btn secondary" onClick={()=>guardFormClose(()=>{setModal(false);navigate('/billing')})}>{t("product.upgrade")} <FiPlus/></button>:<small>{t("product.upgradeHint")}</small>)}</div>}</div>
    </Modal>
  </div>;
}

export default Products;
