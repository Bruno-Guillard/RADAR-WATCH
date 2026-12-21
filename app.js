(() => {
  'use strict';
  const $=id=>document.getElementById(id);
  const FAMILIES=[['Sportsmatic',150],['Lord Matic',170],['King Quartz',130],['7005',60],['7006',60],['QZ',80]];
  const budgets=Object.fromEntries(FAMILIES);
  const allowedPlatform=w=>['vinted','ebay','leboncoin'].includes(String(w.platform||'').toLowerCase().replace(/[^a-z]/g,''));
  const names={available:'Disponible',unverified:'À vérifier',sold:'Vendue',removed:'Supprimée'};
  const state={listings:[],choices:new Map(),tab:'catalogue',family:'',platform:'',sort:'recent',search:'',user:null,loading:false,working:new Set(),loaded:false,dialogId:null};
  let toastTimer,installPrompt=null,refreshVersion=0,authVersion=0;
  const euro=n=>new Intl.NumberFormat('fr-FR',{style:'currency',currency:'EUR',maximumFractionDigits:Number(n)%1===0?0:2}).format(Number(n));
  const date=v=>v?new Intl.DateTimeFormat('fr-FR',{dateStyle:'short',timeStyle:'short'}).format(new Date(v)):'Non renseignée';
  const shortDate=v=>v?new Intl.DateTimeFormat('fr-FR',{day:'numeric',month:'short'}).format(new Date(v)):'—';
  const plain=v=>String(v||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
  const choice=w=>state.choices.get(w.id)||{choice:'neutral',seen_at:null};
  const isNew=w=>!choice(w).seen_at;
  const isDrop=w=>w.previous_price_eur!==null&&w.previous_price_eur!==undefined&&Number(w.previous_price_eur)>Number(w.price_eur);
  const archived=w=>w.availability==='sold'||w.availability==='removed';
  const underBudget=w=>Number(w.price_eur)<(budgets[w.family]??Infinity);
  const inCatalogue=w=>!archived(w)&&choice(w).choice!=='excluded'&&underBudget(w);
  const safeURL=value=>{try{const u=new URL(String(value));return u.protocol==='https:'&&!u.username&&!u.password?u.href:null;}catch{return null;}};
  function el(tag,cls='',content='') {const n=document.createElement(tag);if(cls)n.className=cls;if(content!==null&&content!==undefined)n.textContent=content;return n;}
  function toast(message){$('toast').textContent=message;clearTimeout(toastTimer);toastTimer=setTimeout(()=>$('toast').textContent='',3500);}
  function setStatus(message,error=false){$('status').textContent=message;$('status').classList.toggle('error',error);}
  function errorMessage(error){return error?.message||'Une erreur est survenue.';}
  function handleError(error){if(error instanceof RadarCloud.AuthError){showSignedOut(errorMessage(error));}else{setStatus(errorMessage(error),true);toast(errorMessage(error));}}
  function showSignedOut(message=''){
    ++authVersion;++refreshVersion;
    document.dispatchEvent(new CustomEvent('radar:logout'));
    state.user=null;state.listings=[];state.choices.clear();state.working.clear();state.loaded=false;state.loading=false;state.dialogId=null;state.tab='catalogue';state.family='';state.platform='';state.search='';state.sort='recent';
    $('catalogue').hidden=true;$('top-actions').hidden=true;$('signin').hidden=false;
    for(const id of ['detail-dialog','help-dialog'])if($(id).open)$(id).close();
    $('login-error').hidden=!message;$('login-error').textContent=message;
    $('password').value='';$('login-button').disabled=false;
  }
  function showSignedIn(user){
    state.user=user;document.dispatchEvent(new CustomEvent('radar:login',{detail:user}));$('signin').hidden=true;$('catalogue').hidden=false;$('top-actions').hidden=false;
    $('search').value='';$('sort').value='recent';
    render();refresh();
  }
  async function refresh(){
    if(!state.user||state.loading)return;
    if(state.working.size){toast('Attends la fin de l’enregistrement des choix.');return;}
    const generation=++refreshVersion;
    state.loading=true;render();renderDetailButtons();$('refresh').disabled=true;$('refresh').textContent='↻ Chargement…';setStatus('Chargement du catalogue…');
    try{
      const [listings,choices]=await Promise.all([RadarCloud.loadListings(),RadarCloud.loadChoices()]);
      if(generation!==refreshVersion||!state.user)return;
      state.listings=listings.filter(allowedPlatform);state.choices=new Map(choices.map(c=>[c.listing_id,c]));state.loaded=true;
      setStatus('Catalogue synchronisé.');render();document.dispatchEvent(new CustomEvent('radar:refresh'));
    }catch(error){if(generation===refreshVersion)handleError(error);}
    finally{if(generation===refreshVersion){state.loading=false;$('refresh').disabled=false;$('refresh').textContent='↻ Actualiser';render();renderDetailButtons();}}
  }
  function matchesTab(w){
    const c=choice(w).choice;
    switch(state.tab){
      case 'favorite':return c==='favorite';
      case 'excluded':return c==='excluded';
      case 'archived':return archived(w)&&c!=='excluded';
      case 'new':return inCatalogue(w)&&isNew(w);
      case 'drop':return inCatalogue(w)&&isDrop(w);
      default:return inCatalogue(w);
    }
  }
  function visibleListings(){
    const q=plain(state.search.trim());
    const rows=state.listings.filter(w=>matchesTab(w)&&(!state.family||w.family===state.family)&&(!state.platform||w.platform===state.platform)&&(!q||plain([w.title,w.reference,w.family,w.platform,w.condition_note,w.defects,w.highlights].join(' ')).includes(q)));
    const discount=w=>isDrop(w)?Number(w.previous_price_eur)-Number(w.price_eur):0;
    rows.sort((a,b)=>{
      switch(state.sort){
        case 'priceAsc':return Number(a.price_eur)-Number(b.price_eur);
        case 'priceDesc':return Number(b.price_eur)-Number(a.price_eur);
        case 'drop':return discount(b)-discount(a)||new Date(b.first_seen_at)-new Date(a.first_seen_at);
        default:return new Date(b.first_seen_at)-new Date(a.first_seen_at);
      }
    });
    return rows;
  }
  function render(){
    if(!state.user)return;
    const eligible=state.listings.filter(inCatalogue);
    $('metric-live').textContent=eligible.filter(w=>w.availability==='available').length;
    $('metric-new').textContent=eligible.filter(isNew).length;
    $('metric-fav').textContent=state.listings.filter(w=>choice(w).choice==='favorite').length;
    $('metric-drop').textContent=eligible.filter(isDrop).length;
    const latest=state.listings.reduce((a,w)=>w.last_checked_at&&(!a||new Date(w.last_checked_at)>new Date(a))?w.last_checked_at:a,null);
    $('last-check').textContent=latest?'Dernière annonce vérifiée : '+date(latest):'Aucune annonce vérifiée.';
    $('tabs').querySelectorAll('button').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.tab===state.tab)));
    const fs=$('families'),familyScroll=fs.scrollLeft;fs.replaceChildren();
    for(const [family,limit] of [['',null],...FAMILIES]){
      const button=el('button','family');button.type='button';button.setAttribute('aria-pressed',String(state.family===family));button.append(el('strong','',family||'Toutes'));
      if(limit!==null)button.append(el('span','','< '+limit+' €'));
      button.addEventListener('click',()=>{state.family=family;render();});fs.append(button);
    }
    fs.scrollLeft=familyScroll;
    const platforms=[...new Set(state.listings.map(w=>w.platform).filter(Boolean))].sort((a,b)=>a.localeCompare(b,'fr'));
    if(state.platform&&!platforms.includes(state.platform))state.platform='';
    $('platform').replaceChildren(new Option('Toutes',''),...platforms.map(p=>new Option(p,p)));$('platform').value=state.platform;
    const rows=visibleListings();
    const availableText=rows.length===1?'1 annonce':rows.length+' annonces';
    $('result-count').textContent=state.loaded?availableText:(state.loading?'Chargement…':'');
    $('mark-all').hidden=!rows.some(isNew)||state.working.size>0||state.loading;
    $('listings').replaceChildren(...rows.map(renderCard));
    $('empty').hidden=!!rows.length||state.loading||(!state.loaded);
    if(!$('empty').hidden){
      let title='Aucune annonce dans cette sélection',description='Essaie une autre famille, une autre plateforme ou un autre filtre.';
      if(!state.listings.length){title='Le catalogue attend RADAR';description='Dès que RADAR enregistre ses premières annonces dans Supabase, elles apparaissent ici. Lance une recherche dans ton Dot, puis actualise.';}
      else if(state.tab==='favorite'&&!state.listings.some(w=>choice(w).choice==='favorite')){title='Aucun favori';description='Appuie sur une étoile pour retrouver une montre ici.';}
      else if(state.tab==='excluded'&&!state.listings.some(w=>choice(w).choice==='excluded')){title='Aucune montre écartée';description='Le symbole barré masque une annonce dans le catalogue principal. Tu peux toujours la retrouver ici.';}
      $('empty-title').textContent=title;$('empty-text').textContent=description;$('empty-action').hidden=!!state.listings.length;
    }
  }
  function photo(w,cls='watch-photo'){
    const placeholder=()=>{const p=el('div','photo-placeholder');p.append(el('span','','◷'),el('small','','Photo indisponible'));return p;};
    const url=safeURL(w.image_url);
    if(!url)return placeholder();
    const img=el('img',cls);img.alt=w.title;img.loading='lazy';img.decoding='async';img.referrerPolicy='no-referrer';
    img.addEventListener('error',()=>{img.replaceWith(placeholder());},{once:true});img.src=url;return img;
  }
  function tags(w){
    const box=el('div','photo-badges');
    if(archived(w))box.append(el('span','tag archived',names[w.availability]));
    else{
      if(isNew(w))box.append(el('span','tag new','Nouveau'));
      if(isDrop(w))box.append(el('span','tag drop','−'+euro(Number(w.previous_price_eur)-Number(w.price_eur))));
      if(w.availability==='unverified')box.append(el('span','tag warn','À vérifier'));
      if(!underBudget(w))box.append(el('span','tag warn','Hors budget'));
    }
    return box;
  }
  function priceBlock(w){
    const p=el('div','price-row');p.append(el('strong','price'+(isDrop(w)?' discount':''),euro(w.price_eur)));
    if(isDrop(w))p.append(el('span','old-price',euro(w.previous_price_eur)));return p;
  }
  function sourceLink(w,cls='view-link'){
    const link=safeURL(w.url);
    if(!link)return el('span',cls,'Lien indisponible');
    const a=el('a',cls,'Voir l’annonce');a.href=link;a.target='_blank';a.rel='noopener noreferrer';
    a.addEventListener('click',()=>markSeen(w));return a;
  }
  function action(w,type,detail=false){
    const current=choice(w).choice===type;
    const b=el('button','choice-btn '+(type==='favorite'?'fav':'exclude'),detail?(type==='favorite'?(current?'★ Favori':'☆ Favori'):(current?'⊘ Rétablir':'⊘ Écarter')):(type==='favorite'?(current?'★':'☆'):'⊘'));
    b.type='button';b.setAttribute('aria-pressed',String(current));b.setAttribute('aria-label',detail?b.textContent:(type==='favorite'?'Favori : ':'Écarter : ')+w.title);b.title=type==='favorite'?(current?'Retirer des favoris':'Ajouter aux favoris'):(current?'Rétablir dans le catalogue':'Écarter du catalogue');b.disabled=state.loading||state.working.has(w.id);
    b.addEventListener('click',()=>changeChoice(w,type));return b;
  }
  function renderCard(w){
    const card=el('article','watch-card');card.dataset.id=w.id;
    const media=el('button','photo-button');media.type='button';media.setAttribute('aria-label','Afficher les détails : '+w.title);media.append(photo(w),tags(w));media.addEventListener('click',()=>openDetail(w));
    const body=el('div','card-body'),meta=el('div','meta');meta.append(el('span','platform-name',w.platform),el('span','',shortDate(w.first_seen_at)));
    const h=el('h2','card-title'),hbtn=el('button','',w.title);hbtn.type='button';hbtn.addEventListener('click',()=>openDetail(w));h.append(hbtn);
    body.append(meta,h,el('p','reference',w.reference||w.family),priceBlock(w),el('span','fees',w.fees_eur!=null?'+ '+euro(w.fees_eur)+' de frais':'Frais non renseignés'));
    if(w.highlights)body.append(el('p','highlights',w.highlights));
    const actions=el('div','card-actions');actions.append(sourceLink(w),action(w,'favorite'),action(w,'excluded'));
    card.append(media,body,actions);return card;
  }
  async function writeChoice(w,fields,success=''){
    if(state.loading||state.working.has(w.id))return false;
    const gen=authVersion;
    state.working.add(w.id);render();renderDetailButtons();
    try{
      const rows=await RadarCloud.patchChoices([w.id],fields);
      if(gen!==authVersion||!state.user)return false;
      rows.forEach(c=>state.choices.set(c.listing_id,c));if(success)toast(success);return true;
    }catch(error){if(gen===authVersion)handleError(error);return false;}
    finally{if(gen===authVersion){state.working.delete(w.id);render();renderDetailButtons();}}
  }
  function markSeen(w){
    if(isNew(w)&&state.user&&!state.working.has(w.id))return writeChoice(w,{seen_at:new Date().toISOString()});
    return Promise.resolve(true);
  }
  function changeChoice(w,type){
    const next=choice(w).choice===type?'neutral':type;
    return writeChoice(w,{choice:next,seen_at:new Date().toISOString()},next==='favorite'?'Ajouté aux favoris.':next==='excluded'?'Annonce écartée.':'Annonce rétablie.');
  }
  async function markAll(){
    const rows=visibleListings().filter(isNew);if(!rows.length||state.working.size||state.loading)return;
    const gen=authVersion;
    rows.forEach(w=>state.working.add(w.id));render();
    try{
      const result=await RadarCloud.patchChoices(rows.map(w=>w.id),{seen_at:new Date().toISOString()});
      if(gen!==authVersion)return;result.forEach(c=>state.choices.set(c.listing_id,c));toast(result.length+' annonce(s) marquée(s) comme vue(s).');
    }catch(error){if(gen===authVersion)handleError(error);}
    finally{if(gen===authVersion){rows.forEach(w=>state.working.delete(w.id));render();if(state.user&&!state.loading)refresh();}}
  }
  function detailLine(list,label,value){
    const line=el('li');line.append(el('span','',label),el('strong','',value));list.append(line);
  }
  function detailSection(root,title,value){
    if(!value)return;const s=el('section','detail-section');s.append(el('h3','',title),el('p','',value));root.append(s);
  }
  function renderDetailButtons(){
    const root=$('detail-buttons'),w=state.listings.find(x=>x.id===state.dialogId);
    if(root&&w)root.replaceChildren(action(w,'favorite',true),action(w,'excluded',true));
  }
  async function openDetail(w){
    state.dialogId=w.id;
    const layout=el('div','detail-layout'),ph=el('div','detail-photo-wrap');ph.append(photo(w,'detail-photo'));
    const main=el('div','detail-main');main.append(el('p','detail-label',w.platform+' · '+w.family),el('h2','',w.title),el('p','reference',w.reference||'Référence non confirmée'),priceBlock(w),el('p','fees',w.fees_eur!=null?'+ '+euro(w.fees_eur)+' de frais · Total '+euro(Number(w.price_eur)+Number(w.fees_eur)):'Frais non renseignés'));
    if(w.original_currency&&w.original_currency!=='EUR'&&w.original_price!=null)main.append(el('p','detail-label','Prix d’origine : '+w.original_price+' '+w.original_currency));
    const lines=el('ul','detail-list');detailLine(lines,'Statut',names[w.availability]||'À vérifier');detailLine(lines,'Découverte',date(w.first_seen_at));detailLine(lines,'Vérification',date(w.last_checked_at));detailLine(lines,'Budget','< '+budgets[w.family]+' €');main.append(lines,sourceLink(w));
    const analyse=el('button','secondary detail-analyse','✎ Demander une analyse');analyse.type='button';analyse.addEventListener('click',()=>{$('detail-dialog').close();document.dispatchEvent(new CustomEvent('radar:analyse',{detail:w}));});main.append(analyse);
    const buttons=el('div','detail-choices');buttons.id='detail-buttons';main.append(buttons);
    const notes=el('div','detail-row');detailSection(notes,'État apparent',w.condition_note||'Non renseigné.');detailSection(notes,'Défauts et points à contrôler',w.defects);detailSection(notes,'Points intéressants',w.highlights);
    const hs=el('section','detail-section'),hl=el('ul','detail-list');hs.append(el('h3','','Historique des prix'),hl);hl.append(el('li','','Chargement…'));notes.append(hs);layout.append(ph,main,notes);$('detail-content').replaceChildren(layout);renderDetailButtons();
    if(!$('detail-dialog').open)$('detail-dialog').showModal();markSeen(w);
    try{
      const rows=await RadarCloud.loadHistory(w.id);
      if(state.dialogId!==w.id||!$('detail-dialog').open)return;
      hl.replaceChildren();if(!rows.length)hl.append(el('li','','Aucun historique disponible.'));else rows.forEach(r=>detailLine(hl,date(r.observed_at),euro(r.price_eur)));
    }catch(error){if(state.dialogId===w.id){hl.replaceChildren(el('li','','Historique indisponible.'));}}
  }
  $('login-form').addEventListener('submit',async e=>{
    e.preventDefault();$('login-button').disabled=true;$('login-button').textContent='Connexion…';$('login-error').hidden=true;
    try{const user=await RadarCloud.signIn($('email').value.trim(),$('password').value);$('password').value='';showSignedIn(user);}
    catch(error){$('login-error').textContent=errorMessage(error);$('login-error').hidden=false;}
    finally{$('login-button').disabled=false;$('login-button').textContent='Se connecter';}
  });
  $('logout').addEventListener('click',async()=>{if(!state.user)return;await RadarCloud.signOut();showSignedOut();});
  $('refresh').addEventListener('click',refresh);
  $('tabs').addEventListener('click',e=>{const b=e.target.closest('button[data-tab]');if(!b)return;state.tab=b.dataset.tab;render();});
  $('platform').addEventListener('change',e=>{state.platform=e.target.value;render();});
  $('sort').addEventListener('change',e=>{state.sort=e.target.value;render();});
  $('search').addEventListener('input',e=>{state.search=e.target.value;render();});
  $('mark-all').addEventListener('click',markAll);
  function openHelp(){if(!$('help-dialog').open)$('help-dialog').showModal();}
  $('help').addEventListener('click',openHelp);$('empty-action').addEventListener('click',openHelp);
  document.querySelectorAll('[data-close]').forEach(b=>b.addEventListener('click',()=>$(b.dataset.close).close()));
  $('detail-dialog').addEventListener('close',()=>state.dialogId=null);
  for(const id of ['detail-dialog','help-dialog'])$(id).addEventListener('click',e=>{if(e.target===$(id))$(id).close();});
  $('copy-command').addEventListener('click',async()=>{
    try{await navigator.clipboard.writeText($('radar-command').value);$('copy-status').textContent='Commande copiée. Colle-la dans RADAR.';}catch{$('radar-command').focus();$('radar-command').select();$('copy-status').textContent='Sélectionne et copie le texte.';}
  });
  document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible'&&state.user&&!state.working.size)refresh();});
  window.addEventListener('online',()=>{if(state.user)refresh();});
  window.addEventListener('offline',()=>{if(state.user)setStatus('Hors connexion. Les changements nécessitent Internet.',true);});
  window.addEventListener('beforeinstallprompt',event=>{event.preventDefault();installPrompt=event;$('install').hidden=false;});
  $('install').addEventListener('click',async()=>{if(installPrompt){await installPrompt.prompt();installPrompt=null;$('install').hidden=true;}});
  window.addEventListener('appinstalled',()=>$('install').hidden=true);
  if('serviceWorker' in navigator&&location.protocol!=='file:')window.addEventListener('load',()=>navigator.serviceWorker.register('./sw.js').catch(()=>{}));
  (async()=>{try{const user=await RadarCloud.restore();if(user)showSignedIn(user);else showSignedOut();}catch(error){showSignedOut(errorMessage(error));}})();
})();
