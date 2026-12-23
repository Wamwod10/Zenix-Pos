import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { normalizeSessionUser, legacyRoleForAppRole, runForOrganizationUser, ROLES } from "../config/roles";
import { api, ApiError } from "../services/apiClient";
import { formatUzPhone, isValidUzPhone } from "../utils/phone";
import {DEFAULT_ROLE_PERMISSIONS} from '../config/uiDefaults';
import {AUTH_SYNC_KEY,notifyAuthChanged} from '../utils/authSync';
import {fetchSessionBootstrap} from '../utils/authSessionBootstrap';

const AuthContext=createContext(null);

const cleanUser=(user)=>{
  const normalized=normalizeSessionUser(user);
  if(!normalized)return null;
  return {
    ...normalized,
    forcePasswordChange:Boolean(user.forcePasswordChange??user.mustChangePassword),
  };
};
const apiMessage=(error,fallback)=>error instanceof ApiError&&error.message?error.message:fallback;

export const AuthProvider=({children})=>{
  const [currentUser,setCurrentUser]=useState(null);
  const [authLoading,setAuthLoading]=useState(true);
  const [workspaceAccounts,setWorkspaceAccounts]=useState([]);
  const [sessions,setSessions]=useState([]);
  const sessionRevision=useRef(0);
  const sessionReadRevision=useRef(0);
  const sessionIdentityRef=useRef(null);
  sessionIdentityRef.current=currentUser?`${currentUser.id}:${currentUser.sessionId||""}`:null;
  const [sessionRead,setSessionRead]=useState({identity:null,state:"idle",error:""});
  const sessionListStatus=useMemo(()=>sessionRead.identity===sessionIdentityRef.current?sessionRead:{state:"idle",error:""},[sessionRead,currentUser?.id,currentUser?.sessionId]);

  const refreshSessions=useCallback(async()=>{
    const identity=sessionIdentityRef.current,revision=++sessionReadRevision.current,authRevision=sessionRevision.current;
    if(!identity)return [];
    setSessionRead({identity,state:"loading",error:""});
    try{
      const data=await api.get("/api/users/me/sessions");
      if(sessionIdentityRef.current!==identity||sessionReadRevision.current!==revision||sessionRevision.current!==authRevision)return [];
      const items=(data.sessions||[]).map(item=>({...item,device:item.device||"Brauzer"}));
      setSessions(items);
      setSessionRead({identity,state:"ready",error:""});
      return items;
    }catch(error){
      if(sessionIdentityRef.current===identity&&sessionReadRevision.current===revision&&sessionRevision.current===authRevision){
        setSessions([]);
        setSessionRead({identity,state:"error",error:apiMessage(error,"Faol sessiyalarni yuklab bo‘lmadi")});
      }
      return [];
    }
  },[]);

  const refreshWorkspaceAccounts=useCallback(async()=>{
    const allowed=currentUser?.appRole===ROLES.OWNER||Boolean(currentUser?.permissionOverrides?.settingsWrite??currentUser?.rolePermissions?.[currentUser?.appRole]?.settingsWrite??DEFAULT_ROLE_PERMISSIONS[currentUser?.appRole]?.settingsWrite);
    if(!currentUser?.organizationId||!allowed){setWorkspaceAccounts([]);return []}
    try{
      const data=await api.get("/api/users");
      const users=(data.users||[]).map(cleanUser).filter(Boolean);
      setWorkspaceAccounts(users);
      return users;
    }catch(error){
      // Roles without settings access are intentionally unable to enumerate staff.
      if(error?.status!==403)setWorkspaceAccounts([]);
      return [];
    }
  },[currentUser]);

  useEffect(()=>{
    let cancelled=false;
    const revision=++sessionRevision.current;
    (async()=>{
      try{
        const data=await fetchSessionBootstrap((path,options)=>api.get(path,options));
        if(cancelled||revision!==sessionRevision.current)return;
        setCurrentUser(cleanUser(data.user));
      }catch(error){
        if(cancelled||revision!==sessionRevision.current)return;
        if(error?.status!==401&&error?.code!=="API_NOT_CONFIGURED")console.error("[auth] session restore failed",error);
        setCurrentUser(null);
      }finally{
        if(!cancelled&&revision===sessionRevision.current)setAuthLoading(false);
      }
    })();
    return()=>{cancelled=true};
  },[]);

  useEffect(()=>{
    let controller;
    const sync=async event=>{
      if(event.key!==AUTH_SYNC_KEY)return;
      controller?.abort();controller=new AbortController();
      const revision=++sessionRevision.current;
      setCurrentUser(null);setWorkspaceAccounts([]);setSessions([]);setAuthLoading(true);
      try{
        const data=await fetchSessionBootstrap((path,options)=>api.get(path,options),{signal:controller.signal});
        if(revision===sessionRevision.current)setCurrentUser(cleanUser(data.user));
      }catch{/* The shared session may have been logged out. */}
      finally{if(revision===sessionRevision.current)setAuthLoading(false)}
    };
    window.addEventListener('storage',sync);
    return()=>{sessionRevision.current+=1;controller?.abort();window.removeEventListener('storage',sync)};
  },[]);

  useEffect(()=>{
    if(!currentUser){setWorkspaceAccounts([]);setSessions([]);return}
    const started=runForOrganizationUser(currentUser,()=>{
      void refreshSessions();
      void refreshWorkspaceAccounts();
    });
    if(!started){setWorkspaceAccounts([]);setSessions([])}
  },[currentUser?.id,currentUser?.organizationId,currentUser?.appRole,refreshSessions,refreshWorkspaceAccounts]);

  const login=async(username,password)=>{
    try{
      const data=await api.post("/api/auth/login",{username:String(username||"").trim(),password});
      const user=cleanUser(data.user);
      sessionRevision.current+=1;setAuthLoading(false);notifyAuthChanged();
      setCurrentUser(user);
      return {success:true,user};
    }catch(error){return {success:false,code:error?.code,message:apiMessage(error,"Tizimga kirib bo‘lmadi")}}
  };

  const register=async(form)=>{
    try{
      const data=await api.post("/api/auth/register",{
        businessName:String(form?.businessName||"").trim(),
        ownerName:String(form?.ownerName||"").trim(),
        phone:formatUzPhone(form?.phone||""),
        username:String(form?.login||form?.username||"").trim(),
        password:String(form?.password||""),startOption:form?.startOption||"TRIAL",
        ...(form?.planCode?{planCode:form.planCode}:{}),
        ...((form?.startOption||"TRIAL")==="TRIAL"?{registrationToken:String(form?.registrationToken||"")} : {}),
      });
      const user=cleanUser(data.user);
      sessionRevision.current+=1;setAuthLoading(false);notifyAuthChanged();
      setCurrentUser(user);
      return {success:true,user};
    }catch(error){return {success:false,code:error?.code,message:apiMessage(error,"Ro‘yxatdan o‘tib bo‘lmadi")}}
  };

  // Availability is always enforced by PostgreSQL. This synchronous helper only
  // provides instant feedback for already-loaded staff accounts.
  const isLoginTaken=(login)=>{
    const normalized=String(login||"").trim().toLowerCase();
    if(!normalized)return false;
    return workspaceAccounts.some((item)=>String(item.username||"").toLowerCase()===normalized);
  };

  const createWorkspaceUser=async(payload)=>{
    try{
      const data=await api.post("/api/users",{
        name:String(payload?.name||"").trim(),
        username:String(payload?.username||"").trim(),
        phone:formatUzPhone(payload?.phone||""),
        password:String(payload?.password||""),
        appRole:payload?.appRole,
        storeId:payload?.storeId||null,
        permissionOverrides:payload?.permissionOverrides||{},
      });
      const user=cleanUser(data.user);
      setWorkspaceAccounts((items)=>[...items.filter((item)=>item.id!==user.id),user]);
      return {success:true,user};
    }catch(error){return {success:false,code:error?.code,message:apiMessage(error,"Xodim hisobini yaratib bo‘lmadi")}}
  };

  const resolveAccountId=(employeeId)=>workspaceAccounts.find((item)=>item.id===employeeId||item.accountId===employeeId)?.id||employeeId;

  const updateWorkspaceUser=async(employeeId,patch)=>{
    const id=resolveAccountId(employeeId);
    const body={};
    if(Object.prototype.hasOwnProperty.call(patch,"name"))body.name=patch.name;
    if(Object.prototype.hasOwnProperty.call(patch,"username"))body.username=patch.username;
    if(Object.prototype.hasOwnProperty.call(patch,"phone"))body.phone=formatUzPhone(patch.phone||"");
    if(Object.prototype.hasOwnProperty.call(patch,"appRole"))body.appRole=patch.appRole;
    if(Object.prototype.hasOwnProperty.call(patch,"storeId"))body.storeId=patch.storeId||null;
    if(Object.prototype.hasOwnProperty.call(patch,"active"))body.active=Boolean(patch.active);
    if(Object.prototype.hasOwnProperty.call(patch,"permissionOverrides"))body.permissionOverrides=patch.permissionOverrides||{};
    try{
      const data=await api.patch(`/api/users/${encodeURIComponent(id)}`,body);
      const user=cleanUser(data.user);
      setWorkspaceAccounts((items)=>items.map((item)=>item.id===user.id?user:item));
      if(user.id===currentUser?.id)setCurrentUser((previous)=>cleanUser({...previous,...user}));
      return {success:true,user};
    }catch(error){return {success:false,code:error?.code,message:apiMessage(error,"Xodim hisobini yangilab bo‘lmadi")}}
  };

  const resetWorkspaceUserPassword=async(employeeId,password)=>{
    const id=resolveAccountId(employeeId);
    try{
      await api.post(`/api/users/${encodeURIComponent(id)}/reset-password`,{password});
      return {success:true};
    }catch(error){return {success:false,code:error?.code,message:apiMessage(error,"Parolni yangilab bo‘lmadi")}}
  };

  const changeCurrentPassword=async({currentPassword,newPassword})=>{
    if(String(newPassword||"").length<8)return {success:false,message:"Yangi parol kamida 8 ta belgidan iborat bo‘lsin"};
    try{
      await api.post("/api/users/me/password",{currentPassword,newPassword});
      setCurrentUser((previous)=>previous?{...previous,forcePasswordChange:false}:previous);
      await refreshSessions();
      return {success:true};
    }catch(error){return {success:false,code:error?.code,message:apiMessage(error,"Parolni yangilab bo‘lmadi")}}
  };

  const getWorkspaceAccounts=(organizationId)=>workspaceAccounts.filter((item)=>!organizationId||item.organizationId===organizationId);
  const getEmployeeAccount=(employeeId,employee=null)=>workspaceAccounts.find((item)=>item.id===employeeId||item.accountId===employeeId||(employee?.login&&item.username===employee.login))||null;

  const upsertEmployeeAccount=async({employee,username,password})=>{
    if(!employee?.id||!currentUser?.organizationId)return {success:false,message:"Xodim yoki tashkilot topilmadi"};
    const existing=getEmployeeAccount(employee.id,employee);
    if(existing){
      const result=await updateWorkspaceUser(existing.id,{name:employee.name,username,appRole:employee.role,storeId:employee.storeId||null,active:employee.active!==false,...(isValidUzPhone(employee.phone)?{phone:employee.phone}:{})});
      if(result.success&&password)return resetWorkspaceUserPassword(existing.id,password);
      return result;
    }
    return createWorkspaceUser({name:employee.name,phone:employee.phone||"",username,password,appRole:employee.role,storeId:employee.storeId||null});
  };

  const syncEmployeeAccount=(employee)=>{
    const existing=getEmployeeAccount(employee?.id,employee);
    if(!existing)return;
    void updateWorkspaceUser(existing.id,{name:employee.name,appRole:employee.role,storeId:employee.storeId||null,active:employee.active!==false,...(isValidUzPhone(employee.phone)?{phone:employee.phone}:{})});
  };

  const updateCurrentProfile=async({name,phone})=>{
    const normalizedName=String(name||"").trim();
    const normalizedPhone=formatUzPhone(phone||"");
    if(!normalizedName)return {success:false,message:"Ism va familiyani kiriting"};
    if(!isValidUzPhone(normalizedPhone))return {success:false,message:"Telefon raqamini +998 XX XXX XX XX formatida to‘liq kiriting"};
    try{
      const data=await api.patch("/api/users/me/profile",{name:normalizedName,phone:normalizedPhone});
      const user=cleanUser({...currentUser,...data.user});
      setCurrentUser(user);
      setWorkspaceAccounts((items)=>items.map((item)=>item.id===user.id?user:item));
      return {success:true,user};
    }catch(error){return {success:false,code:error?.code,message:apiMessage(error,"Profilni saqlab bo‘lmadi")}}
  };

  const getActiveSessions=()=>sessions;
  const revokeSession=async(sessionId)=>{
    const identity=sessionIdentityRef.current,revision=sessionRevision.current;
    try{
      const data=await api.delete(`/api/users/me/sessions/${encodeURIComponent(sessionId)}`);
      if(sessionIdentityRef.current!==identity||sessionRevision.current!==revision)return {success:true};
      sessionReadRevision.current+=1;
      if(data.current){sessionRevision.current+=1;setCurrentUser(null);setSessions([]);notifyAuthChanged()}else await refreshSessions();
      return {success:true};
    }catch(error){return {success:false,code:error?.code,message:apiMessage(error,"Sessiyani yopib bo‘lmadi")}}
  };
  const revokeOtherSessions=async()=>{
    const identity=sessionIdentityRef.current,revision=sessionRevision.current;
    try{
      await api.delete("/api/users/me/sessions/others");
      if(sessionIdentityRef.current!==identity||sessionRevision.current!==revision)return {success:true};
      sessionReadRevision.current+=1;
      await refreshSessions();
      return {success:true};
    }catch(error){return {success:false,code:error?.code,message:apiMessage(error,"Boshqa sessiyalarni yopib bo‘lmadi")}}
  };

  const logout=async()=>{
    try{
      await api.post("/api/auth/logout",{});
      sessionRevision.current+=1;setAuthLoading(false);notifyAuthChanged();
      setCurrentUser(null);setWorkspaceAccounts([]);setSessions([]);
      return {success:true};
    }catch(error){
      return {success:false,code:error?.code,message:apiMessage(error,"Tizimdan chiqib bo‘lmadi")};
    }
  };

  const value=useMemo(()=>({
    currentUser,authLoading,login,register,isLoginTaken,createWorkspaceUser,updateWorkspaceUser,resetWorkspaceUserPassword,changeCurrentPassword,
    getWorkspaceAccounts,getEmployeeAccount,upsertEmployeeAccount,syncEmployeeAccount,updateCurrentProfile,getActiveSessions,revokeSession,revokeOtherSessions,
    refreshWorkspaceAccounts,refreshSessions,sessionListStatus,logout,
  }),[currentUser,authLoading,workspaceAccounts,sessions,refreshWorkspaceAccounts,refreshSessions,sessionListStatus]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
};

export const useAuth=()=>{
  const value=useContext(AuthContext);
  if(!value)throw new Error("useAuth must be used inside AuthProvider");
  return value;
};
