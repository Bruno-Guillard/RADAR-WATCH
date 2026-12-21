/* Private data is protected by Supabase RLS. Only a public publishable key is bundled. */
const RadarCloud = (() => {
  'use strict';
  const base = 'https://busesheskvlgpuewlskj.supabase.co';
  const key = 'sb_publishable_H1S2zvSN61JJ1nzl8-jOww_8JuynSJP';
  const storageKey = 'radar-watch-session-v1';
  let session = null, refreshing = null;
  class AuthError extends Error {}
  const stored = () => {
    try { const s = JSON.parse(localStorage.getItem(storageKey)); return s && s.access_token && s.refresh_token ? s : null; }
    catch { return null; }
  };
  function save(next) {
    session = next;
    try { if (next) localStorage.setItem(storageKey, JSON.stringify(next)); else localStorage.removeItem(storageKey); } catch {}
  }
  function parseSession(data, previous) {
    if (!data.access_token || !data.refresh_token) throw new AuthError('Réponse de connexion invalide.');
    return {access_token:data.access_token,refresh_token:data.refresh_token,expires_at:Date.now()+Math.max(1,Number(data.expires_in)||3600)*1000,user:data.user||previous?.user||null};
  }
  async function fetchJSON(path,options={},token=null) {
    const headers=new Headers(options.headers||{});
    headers.set('apikey',key);
    if(token) headers.set('Authorization','Bearer '+token);
    if(options.body) headers.set('Content-Type','application/json');
    const controller=new AbortController(), timeout=setTimeout(()=>controller.abort(),30000);
    try {
      const response=await fetch(base+path,{...options,headers,cache:'no-store',signal:controller.signal});
      const data=response.status===204?null:await response.json().catch(()=>null);
      if(!response.ok) {
        let msg=data?.message||data?.msg||data?.error_description||('Erreur HTTP '+response.status);
        const err=new Error(msg); err.status=response.status; throw err;
      }
      return data;
    } catch (error) {
      if(error.name==='AbortError') throw new Error('Délai de connexion dépassé.');
      if(error instanceof TypeError) throw new Error('Impossible de joindre Supabase. Vérifie ta connexion.');
      throw error;
    } finally {clearTimeout(timeout);}
  }
  async function signIn(email,password) {
    try {
      const data=await fetchJSON('/auth/v1/token?grant_type=password',{method:'POST',body:JSON.stringify({email,password})});
      save(parseSession(data)); return await getUser();
    } catch(error) {
      if(error.status===400||error.status===401) throw new AuthError('Identifiants incorrects ou compte non autorisé.');
      throw error;
    }
  }
  async function refresh() {
    if(refreshing) return refreshing;
    if(!session?.refresh_token) throw new AuthError('Session expirée. Reconnecte-toi.');
    refreshing=(async()=>{
      try{
        const data=await fetchJSON('/auth/v1/token?grant_type=refresh_token',{method:'POST',body:JSON.stringify({refresh_token:session.refresh_token})});
        save(parseSession(data,session));return session;
      }catch(error){
        if(error.status===400||error.status===401||error.status===403){save(null);throw new AuthError('Session expirée. Reconnecte-toi.');}
        throw error;
      }
    })();
    try{return await refreshing;}finally{refreshing=null;}
  }
  async function authed(path,options={}) {
    if(!session) throw new AuthError('Connecte-toi pour accéder au catalogue.');
    if(session.expires_at-Date.now()<45000) await refresh();
    try{return await fetchJSON(path,options,session.access_token);}
    catch(error){
      if(error.status!==401)throw error;
      await refresh();
      try{return await fetchJSON(path,options,session.access_token);}
      catch(second){if(second.status===401){save(null);throw new AuthError('Session expirée. Reconnecte-toi.');}throw second;}
    }
  }
  async function getUser() {
    const user=await authed('/auth/v1/user');
    if(!user?.id)throw new AuthError('Compte non reconnu.');
    save({...session,user});return user;
  }
  async function restore() {
    session=stored();if(!session)return null;
    return getUser();
  }
  async function signOut(){
    try{if(session?.access_token)await fetchJSON('/auth/v1/logout?scope=local',{method:'POST'},session.access_token);}catch{}
    finally{save(null);}
  }
  async function readAll(table,columns='*',extra={}) {
    const result=[];
    for(let offset=0;;offset+=500) {
      const q=new URLSearchParams({select:columns,order:'id.asc',limit:'500',offset:String(offset),...extra});
      const data=await authed('/rest/v1/'+table+'?'+q);
      if(!Array.isArray(data))throw new Error('Réponse de catalogue invalide.');
      result.push(...data);if(data.length<500)return result;
    }
  }
  const loadListings=()=>readAll('radar_watch_listings');
  const loadChoices=()=>readAll('radar_watch_choices','*',{order:'listing_id.asc'});
  const loadReviews=()=>readAll('radar_watch_reviews');
  const loadDossiers=()=>readAll('radar_watch_dossiers','*',{order:'item_key.asc'});
  async function saveDossier(itemKey,values,existing){
    const owner_id=session?.user?.id;if(!owner_id)throw new AuthError('Session expirée.');
    const body=existing?{...values,updated_at:new Date().toISOString()}:{...values,owner_id,item_key:itemKey};
    const q=existing?new URLSearchParams({item_key:'eq.'+itemKey,owner_id:'eq.'+owner_id,select:'*'}):new URLSearchParams({select:'*'});
    const data=await authed('/rest/v1/radar_watch_dossiers?'+q,{method:existing?'PATCH':'POST',headers:{Prefer:'return=representation'},body:JSON.stringify(body)});
    if(!Array.isArray(data)||data.length!==1)throw new Error('La fiche n’a pas été enregistrée.');return data[0];
  }
  async function createReview(values){
    const user_id=session?.user?.id;if(!user_id)throw new AuthError('Session expirée.');
    const data=await authed('/rest/v1/radar_watch_reviews?select=*',{method:'POST',headers:{Prefer:'return=representation'},body:JSON.stringify({...values,owner_id:user_id})});
    if(!Array.isArray(data)||data.length!==1)throw new Error('La demande n’a pas été enregistrée.');return data[0];
  }
  async function archiveReview(id,value){
    const q=new URLSearchParams({id:'eq.'+id,select:'*'});
    const data=await authed('/rest/v1/radar_watch_reviews?'+q,{method:'PATCH',headers:{Prefer:'return=representation'},body:JSON.stringify({archived:value})});
    if(!Array.isArray(data)||data.length!==1)throw new Error('Le dossier n’a pas été modifié.');return data[0];
  }
  const loadHistory=id=>readAll('radar_watch_price_history','price_eur,observed_at',{listing_id:'eq.'+id,order:'observed_at.desc,id.desc'});
  async function patchChoices(ids,fields) {
    if(!ids.length)return [];
    const user_id=session?.user?.id;
    if(!user_id)throw new AuthError('Session expirée.');
    const result=[];
    for(let i=0;i<ids.length;i+=75) {
      const batch=ids.slice(i,i+75);
      await authed('/rest/v1/radar_watch_choices?on_conflict=listing_id,user_id',{
        method:'POST',headers:{Prefer:'resolution=ignore-duplicates,return=minimal'},
        body:JSON.stringify(batch.map(listing_id=>({listing_id,user_id,choice:'neutral'})))
      });
      const q=new URLSearchParams({listing_id:'in.('+batch.join(',')+')',user_id:'eq.'+user_id,select:'*'});
      const rows=await authed('/rest/v1/radar_watch_choices?'+q,{
        method:'PATCH',headers:{Prefer:'return=representation'},body:JSON.stringify({...fields,updated_at:new Date().toISOString()})
      });
      if(!Array.isArray(rows)||rows.length!==batch.length)throw new Error('Certains choix n’ont pas pu être enregistrés.');
      result.push(...rows);
    }
    return result;
  }
  return {AuthError,restore,signIn,signOut,loadListings,loadChoices,loadHistory,patchChoices,loadReviews,createReview,archiveReview,loadDossiers,saveDossier};
})();
