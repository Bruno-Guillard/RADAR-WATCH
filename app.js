(() => {
  'use strict';
  const $=id=>document.getElementById(id);
  const FAMILIES=[['Sportsmatic',150],['Lord Matic',170],['King Quartz',130],['7005',60],['7006',60],['QZ',80]];
  const budgets=Object.fromEntries(FAMILIES);
  const allowedPlatform=w=>['vinted','ebay','leboncoin'].includes(String(w.platform||'').toLowerCase().replace(/[^a-z]/g,''));
  const names={available:'Disponible',unverified:'À vérifier',sold:'Vendue',removed:'Supprimée'};
  const state={listings:[],reviews:[],reviewsByListing:new Map(),personalFinds:new Map(),personalDialogKey:null,reviewsLoaded:false,dossiers:new Map(),dossiersLoaded:false,editor:null,choices:new Map(),tab:'catalogue',family:'',platform:'',sort:'recent',search:'',user:null,loading:false,working:new Set(),loaded:false,dialogId:null};
  let toastTimer,installPrompt=null,refreshVersion=0,authVersion=0,dossierVersion=0;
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
    ++authVersion;++refreshVersion;++dossierVersion;
    document.dispatchEvent(new CustomEvent('radar:logout'));
    state.user=null;state.listings=[];state.reviews=[];state.reviewsByListing.clear();state.personalFinds.clear();state.personalDialogKey=null;state.reviewsLoaded=false;state.dossiers.clear();state.dossiersLoaded=false;state.editor=null;state.choices.clear();state.working.clear();state.loaded=false;state.loading=false;state.dialogId=null;state.tab='catalogue';state.family='';state.platform='';state.search='';state.sort='recent';
    $('catalogue').hidden=true;$('top-actions').hidden=true;$('signin').hidden=false;
    for(const id of ['detail-dialog','help-dialog','dossier-dialog'])if($(id).open)$(id).close();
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
      state.listings=listings.filter(allowedPlatform);indexReviews();state.choices=new Map(choices.map(c=>[c.listing_id,c]));state.loaded=true;
      setStatus('Catalogue synchronisé.');render();refreshDossiers();document.dispatchEvent(new CustomEvent('radar:refresh'));
    }catch(error){if(generation===refreshVersion)handleError(error);}
    finally{if(generation===refreshVersion){state.loading=false;$('refresh').disabled=false;$('refresh').textContent='↻ Actualiser';render();renderDetailButtons();}}
  }
  // Match a private review to its explicit listing ID, or to an unambiguous marketplace item URL.
  // Never match by title: different vintage watches often have identical descriptions.
  function listingKey(value){
    const href=safeURL(value);if(!href)return null;
    const u=new URL(href),host=u.hostname.toLowerCase().replace(/^(www|m)\./,'');
    let m;
    if(/^vinted\.(fr|com|de|es|it|be|nl|co\.uk|pt|pl|at|lu|ie)$/.test(host)&&(m=u.pathname.match(/^\/items\/(\d+)(?:[-/]|$)/)))return 'vinted:'+m[1];
    if(/^ebay\.(fr|com|de|es|it|be|nl|co\.uk|at|ie|ch)$/.test(host)&&(m=u.pathname.match(/^\/itm\/(?:[^/]+\/)?(\d{6,})(?:\/|$)/)))return 'ebay:'+m[1];
    if(host==='leboncoin.fr'&&(m=u.pathname.match(/\/(\d+)(?:\.htm)?\/?$/)))return 'leboncoin:'+m[1];
    u.hash='';return u.href;
  }
  const dossierKeyFor=w=>listingKey(w.url)||('listing:'+w.id);
  const dossierFor=w=>state.dossiers.get(dossierKeyFor(w));
  function safeChatURL(value){
    const href=safeURL(value);if(!href)return null;
    const u=new URL(href);
    if(u.port||!['chatgpt.com','chat.openai.com'].includes(u.hostname))return null;
    if(!/^\/(?:g\/[A-Za-z0-9_-]+\/)?c\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\/?$/i.test(u.pathname))return null;
    return 'https://'+u.hostname+u.pathname.replace(/\/$/,'');
  }
  function coverURL(data){
    return typeof data==='string'&&data.length>=12&&data.length<=90000&&/^\/9j\/[A-Za-z0-9+/]*={0,2}$/.test(data)?'data:image/jpeg;base64,'+data:null;
  }
  async function refreshDossiers(){
    if(!state.user)return false;
    const gen=++dossierVersion;
    try{
      const data=await RadarCloud.loadDossiers();if(gen!==dossierVersion||!state.user)return false;
      state.dossiers=new Map(data.map(r=>[r.item_key,r]));state.dossiersLoaded=true;indexReviews();render();if($('detail-dialog').open)renderDetailDossier();return true;
    }catch(error){if(gen===dossierVersion){state.dossiersLoaded=true;render();toast('Fiches privées : '+errorMessage(error));}return false;}
  }
  function chatLink(dossier,cls='chat-card-link'){
    const href=safeChatURL(dossier?.chat_url);if(!href)return null;
    const a=el('a',cls,'↗ Discussion ChatGPT');a.href=href;a.target='_blank';a.rel='noopener noreferrer';return a;
  }
  function indexReviews(){
    const keys=new Map(),ids=new Set(state.listings.map(w=>w.id));state.reviewsByListing=new Map();
    for(const w of state.listings){const key=listingKey(w.url);if(key)keys.set(key,keys.has(key)?null:w.id);}
    for(const row of state.reviews){
      if(row.archived)continue;
      const id=row.listing_id? (ids.has(row.listing_id)?row.listing_id:null) : keys.get(listingKey(row.source_url));
      if(!id)continue;
      if(!state.reviewsByListing.has(id))state.reviewsByListing.set(id,[]);
      state.reviewsByListing.get(id).push(row);
    }
    const newest=(a,b)=>Date.parse(b.answered_at||b.created_at)-Date.parse(a.answered_at||a.created_at);
    for(const rows of state.reviewsByListing.values())rows.sort(newest);
    // A validated, manually shared link is a personal find. It stays separate from RADAR's discovered stock.
    const manual=new Map();
    for(const row of state.reviews){
      if(row.archived||row.listing_id)continue;
      const key=listingKey(row.source_url);if(!key)continue;
      if(!manual.has(key))manual.set(key,[]);
      manual.get(key).push(row);
    }
    for(const d of state.dossiers.values())if(d.personal&&!manual.has(d.item_key))manual.set(d.item_key,[]);
    state.personalFinds=new Map();
    for(const [key,seeds] of manual){
      const ordered=[...seeds].sort((a,b)=>Date.parse(a.created_at)-Date.parse(b.created_at));
      const listing=state.listings.find(w=>w.id===keys.get(key))||null;
      const rows=listing?state.reviewsByListing.get(listing.id)||[]:[...seeds].sort(newest);
      const dossier=state.dossiers.get(key),url=safeURL(dossier?.source_url||ordered[0]?.source_url),platform=listing?.platform||platformForURL(url);
      if(!url)continue;
      const title=listing?.title||dossier?.title?.trim()||ordered.find(r=>r.title?.trim()&&!safeURL(r.title.trim()))?.title||'Annonce partagée';
      state.personalFinds.set(key,{key,listing,rows,url,title,platform,dossier,created_at:ordered[0]?.created_at||dossier?.created_at});
    }
  }
  function platformForURL(url){
    try{const u=new URL(url),host=u.hostname.toLowerCase().replace(/^(www|m)\./,'');if(/^vinted\./.test(host))return 'Vinted';if(/^ebay\./.test(host)||host==='ebay.to')return 'eBay';if(host==='leboncoin.fr')return 'Leboncoin';return host;}catch{return 'Annonce personnelle';}
  }
  const linkedReviews=w=>state.reviewsByListing.get(w.id)||[];
  const reviewReady=r=>Boolean(r.analysis||r.draft_message||r.suggested_offer_eur!=null);
  function reviewBadge(w){
    const rows=linkedReviews(w);if(!rows.length)return null;
    const ready=rows.some(reviewReady),pending=rows.some(r=>r.status==='pending');
    const b=el('button','catalogue-review-badge '+(ready?'ready':'pending'),ready?'✓ Analyse RADAR':pending?'◷ Analyse en attente':'✎ Dossier RADAR');
    b.type='button';b.addEventListener('click',()=>openDetail(w));return b;
  }
  function matchesTab(w){
    const c=choice(w).choice;
    switch(state.tab){
      case 'favorite':return c==='favorite';
      case 'analysed':return inCatalogue(w)&&linkedReviews(w).some(reviewReady);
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
    const personal=state.tab==='personal';
    $('families').hidden=personal;$('platform-filter').hidden=personal;$('sort-filter').hidden=personal;$('personal-add').hidden=!personal;
    if(personal){renderPersonal();return;}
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
    $('listings').replaceChildren(...rows.map(w=>renderCard(w)));
    $('empty').hidden=!!rows.length||state.loading||(!state.loaded);
    if(!$('empty').hidden){
      let title='Aucune annonce dans cette sélection',description='Essaie une autre famille, une autre plateforme ou un autre filtre.';
      if(!state.listings.length){title='Le catalogue attend RADAR';description='Dès que RADAR enregistre ses premières annonces dans Supabase, elles apparaissent ici. Lance une recherche dans ton Dot, puis actualise.';}
      else if(state.tab==='analysed'){title='Aucune montre analysée dans cette sélection';description='Une fois traitées par RADAR, les analyses apparaissent dans la fiche de la montre correspondante.';}
      else if(state.tab==='favorite'&&!state.listings.some(w=>choice(w).choice==='favorite')){title='Aucun favori';description='Appuie sur une étoile pour retrouver une montre ici.';}
      else if(state.tab==='excluded'&&!state.listings.some(w=>choice(w).choice==='excluded')){title='Aucune montre écartée';description='Le symbole barré masque une annonce dans le catalogue principal. Tu peux toujours la retrouver ici.';}
      $('empty-title').textContent=title;$('empty-text').textContent=description;$('empty-action').hidden=!!state.listings.length;
    }
  }
  function renderPersonal(){
    const q=plain(state.search.trim()),finds=[...state.personalFinds.values()]
      .filter(f=>!q||plain([f.title,f.platform,f.listing?.reference,f.rows.map(r=>r.context).join(' ')].join(' ')).includes(q))
      .sort((a,b)=>Date.parse(b.created_at)-Date.parse(a.created_at));
    $('result-count').textContent=(state.reviewsLoaded&&state.dossiersLoaded)?(finds.length===1?'1 montre personnelle':finds.length+' montres personnelles'):'Chargement…';
    $('mark-all').hidden=true;$('listings').replaceChildren(...finds.map(renderPersonalCard));
    $('empty').hidden=!!finds.length||!state.reviewsLoaded||!state.dossiersLoaded;
    if(!$('empty').hidden){$('empty-title').textContent=q?'Aucune trouvaille correspondante':'Aucune trouvaille pour le moment';$('empty-text').textContent=q?'Essaie une autre recherche.':'Partage une annonce depuis Vinted ou ajoute son lien pour conserver ton analyse et tes échanges.';$('empty-action').hidden=true;}
  }
  function personalLink(f){
    const link=el('a','view-link','Voir l’annonce');link.href=f.url;link.target='_blank';link.rel='noopener noreferrer';return link;
  }
  function renderPersonalCard(f){
    if(f.listing)return renderCard(f.listing,true);
    const card=el('article','watch-card personal-watch');card.dataset.personal=f.key;
    const media=el('button','photo-button');media.type='button';media.setAttribute('aria-label','Afficher les détails : '+f.title);media.append(photo({title:f.title,image_url:null},'watch-photo',f.dossier?.cover_jpeg));media.addEventListener('click',()=>openPersonalDetail(f));
    const body=el('div','card-body'),meta=el('div','meta');meta.append(el('span','platform-name',f.platform),el('span','',shortDate(f.created_at)));
    const h=el('h2','card-title'),hbtn=el('button','',f.title);hbtn.type='button';hbtn.addEventListener('click',()=>openPersonalDetail(f));h.append(hbtn);
    const ready=f.rows.some(reviewReady),pending=f.rows.some(r=>r.status==='pending');
    const badge=el('button','catalogue-review-badge '+(ready?'ready':'pending'),ready?'✓ Analyse RADAR':pending?'◷ Analyse en attente':'✎ Dossier RADAR');badge.type='button';badge.addEventListener('click',()=>openPersonalDetail(f));
    body.append(meta,h,el('p','reference','Ajoutée par toi'));if(f.rows.length)body.append(badge);const chat=chatLink(f.dossier);if(chat)body.append(chat);
    const actions=el('div','card-actions personal-actions'),open=el('button','secondary','Voir la fiche');open.type='button';open.addEventListener('click',()=>openPersonalDetail(f));actions.append(personalLink(f),open);
    card.append(media,body,actions);return card;
  }
  function photo(w,cls='watch-photo',cover=null){
    const placeholder=()=>{const p=el('div','photo-placeholder');p.append(el('span','','◷'),el('small','','Photo indisponible'));return p;};
    const url=coverURL(cover||dossierFor(w)?.cover_jpeg)||safeURL(w.image_url);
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
  function renderCard(w,personal=false){
    const card=el('article','watch-card');card.dataset.id=w.id;
    const media=el('button','photo-button');media.type='button';media.setAttribute('aria-label','Afficher les détails : '+w.title);media.append(photo(w),tags(w));media.addEventListener('click',()=>openDetail(w));
    const body=el('div','card-body'),meta=el('div','meta');meta.append(el('span','platform-name',w.platform),el('span','',shortDate(w.first_seen_at)));
    const h=el('h2','card-title'),hbtn=el('button','',w.title);hbtn.type='button';hbtn.addEventListener('click',()=>openDetail(w));h.append(hbtn);
    body.append(meta,h,el('p','reference',w.reference||w.family),priceBlock(w),el('span','fees',w.fees_eur!=null?'+ '+euro(w.fees_eur)+' de frais':'Frais non renseignés'));
    if(personal)body.append(el('span','personal-card-note','Ajoutée par toi'));
    if(w.highlights)body.append(el('p','highlights',w.highlights));
    const badge=reviewBadge(w);if(badge)body.append(badge);const chat=chatLink(dossierFor(w));if(chat)body.append(chat);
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
  function detailContext(){
    const f=state.personalFinds.get(state.personalDialogKey),w=state.listings.find(x=>x.id===state.dialogId)||f?.listing;
    if(w)return {key:dossierKeyFor(w),title:w.title,url:w.url,personal:!!(f||state.personalFinds.get(dossierKeyFor(w))),w};
    if(f)return {key:f.key,title:f.title,url:f.url,personal:true,f};
    return null;
  }
  function renderDetailDossier(){
    const root=$('detail-chat'),context=detailContext();if(!root||!context)return;
    const d=state.dossiers.get(context.key);root.replaceChildren();
    root.append(el('h3','','Notre discussion'),el('p','detail-chat-note',d?.chat_url?'Retrouve cette montre dans sa discussion ChatGPT.':'Associe une conversation ChatGPT privée pour retrouver nos échanges et y déposer tes captures d’écran.'));
    const a=chatLink(d,'detail-chat-open');if(a){a.textContent='Ouvrir notre discussion ↗';root.append(a);}
    const edit=el('button','secondary',d?.chat_url?'Modifier le lien / la photo':'Associer une discussion / photo');edit.type='button';edit.addEventListener('click',()=>openDossier(context));root.append(edit);
    const wrap=$('personal-detail-photo');
    if(wrap){const cover=coverURL(d?.cover_jpeg);wrap.replaceChildren();wrap.hidden=!cover;if(cover)wrap.append(photo({title:context.title},'detail-photo',d.cover_jpeg));}
    const listingWrap=$('listing-detail-photo');if(listingWrap&&context.w)listingWrap.replaceChildren(photo(context.w,'detail-photo'));
  }
  function renderDetailReviews(){
    const root=$('detail-reviews'),personal=state.personalFinds.get(state.personalDialogKey),w=state.listings.find(x=>x.id===state.dialogId)||personal?.listing;
    if(!root||(!w&&!personal))return;
    const rows=personal?personal.rows:linkedReviews(w);root.replaceChildren();root.hidden=!rows.length;
    if(!rows.length)return;
    root.append(el('h3','linked-review-heading','Analyse RADAR'));
    const openFollowUp=row=>{$('detail-dialog').close();document.dispatchEvent(new CustomEvent('radar:followup',{detail:{...row,listing_id:w?.id||null,title:row.title||w?.title||personal?.title,source_url:row.source_url||w?.url||personal?.url}}));};
    const renderEntry=row=>{
      const item=el('div','linked-review-entry'),meta=el('div','review-card-meta');
      const status=row.status==='completed'?'Réponse prête':row.status==='needs_info'?'Informations manquantes':'En attente';
      meta.append(el('span','review-status '+row.status,status),el('span','',date(row.answered_at||row.created_at)),el('span','',row.request_kind==='reply'?'Réponse vendeur':'Analyse'));
      item.append(meta);
      if(row.context){
        const marker='Nouveau message du vendeur :\n',i=row.context.lastIndexOf(marker);
        const info=el('details','linked-review-context');
        const received=row.request_kind==='reply'&&i>=0?row.context.slice(i+marker.length).trim():row.context;
        info.append(el('summary','',row.request_kind==='reply'?'Message reçu / contexte':'Informations transmises'),el('p','review-context-summary',received||row.context));item.append(info);
      }
      if(row.analysis)item.append(el('p','review-body',row.analysis));
      if(row.suggested_offer_eur!=null){const offer=el('div','linked-offer');offer.append(el('span','','Offre suggérée'),el('strong','',euro(row.suggested_offer_eur)));item.append(offer);}
      if(row.draft_message){
        item.append(el('h4','','Message au vendeur'),el('div','review-draft',row.draft_message));
        const copy=el('button','primary','Copier le message');copy.type='button';
        const feedback=el('p','copy-feedback');feedback.setAttribute('role','status');
        copy.addEventListener('click',async()=>{try{await navigator.clipboard.writeText(row.draft_message);feedback.textContent='Message copié.';}catch{feedback.textContent='Sélectionne et copie le message manuellement.';}});
        item.append(copy,feedback);
      }
      if(row.status==='pending')item.append(el('p','review-context-summary','Demande enregistrée. Envoie la commande à RADAR depuis l’assistant pour obtenir sa réponse.'));
      else {const b=el('button','secondary',row.status==='needs_info'?'Compléter / répondre au vendeur':'Préparer la suite de l’échange');b.type='button';b.addEventListener('click',()=>openFollowUp(row));item.append(b);}
      return item;
    };
    // Keep the latest useful watch analysis visible, even after a seller follow-up.
    const current=rows.find(r=>r.request_kind==='analysis'&&reviewReady(r))||rows.find(reviewReady)||rows[0];
    const visible=[current];root.append(renderEntry(current));
    const reply=rows.find(r=>r.id!==current.id&&r.request_kind==='reply'&&reviewReady(r)&&Date.parse(r.answered_at||r.created_at)>=Date.parse(current.answered_at||current.created_at));
    if(reply){visible.push(reply);root.append(el('h4','linked-reply-heading','Dernier échange avec le vendeur'),renderEntry(reply));}
    const others=rows.filter(r=>!visible.includes(r));
    if(others.length){
      const more=el('details','linked-review-history');
      more.append(el('summary','','Autres analyses et échanges ('+others.length+')'));
      for(const row of others)more.append(renderEntry(row));
      root.append(more);
    }
  }
  document.addEventListener('radar:reviews',e=>{
    if(!state.user)return;state.reviews=Array.isArray(e.detail)?e.detail:[];state.reviewsLoaded=true;indexReviews();render();if($('detail-dialog').open)renderDetailReviews();
  });
  function openPersonalDetail(f){
    if(f.listing){openDetail(f.listing);return;}
    state.dialogId=null;state.personalDialogKey=f.key;
    const root=el('div','personal-detail');root.append(el('p','detail-label',f.platform+' · Trouvaille personnelle'),el('h2','personal-detail-title',f.title),el('p','detail-label','Ajoutée le '+date(f.created_at)));
    const image=el('div','personal-detail-photo');image.id='personal-detail-photo';image.hidden=true;root.append(image);
    const actions=el('div','personal-detail-actions'),link=personalLink(f);actions.append(link);
    if(f.rows.length){const reply=el('button','secondary','Ajouter une réponse du vendeur');reply.type='button';
      reply.addEventListener('click',()=>{const current=state.personalFinds.get(f.key)||f;const last=current.rows[0];$('detail-dialog').close();document.dispatchEvent(new CustomEvent('radar:followup',{detail:{...last,listing_id:current.listing?.id||null,title:current.title,source_url:current.url}}));});actions.append(reply);}
    root.append(actions);
    const chat=el('section','detail-chat');chat.id='detail-chat';root.append(chat);
    const reviews=el('section','linked-review');reviews.id='detail-reviews';root.append(reviews);
    $('detail-content').replaceChildren(root);renderDetailDossier();renderDetailReviews();if(!$('detail-dialog').open)$('detail-dialog').showModal();
  }
  async function openDetail(w){
    state.personalDialogKey=null;state.dialogId=w.id;
    const layout=el('div','detail-layout'),ph=el('div','detail-photo-wrap');ph.id='listing-detail-photo';ph.append(photo(w,'detail-photo'));
    const main=el('div','detail-main');main.append(el('p','detail-label',w.platform+' · '+w.family),el('h2','',w.title),el('p','reference',w.reference||'Référence non confirmée'),priceBlock(w),el('p','fees',w.fees_eur!=null?'+ '+euro(w.fees_eur)+' de frais · Total '+euro(Number(w.price_eur)+Number(w.fees_eur)):'Frais non renseignés'));
    if(w.original_currency&&w.original_currency!=='EUR'&&w.original_price!=null)main.append(el('p','detail-label','Prix d’origine : '+w.original_price+' '+w.original_currency));
    const lines=el('ul','detail-list');detailLine(lines,'Statut',names[w.availability]||'À vérifier');detailLine(lines,'Découverte',date(w.first_seen_at));detailLine(lines,'Vérification',date(w.last_checked_at));detailLine(lines,'Budget','< '+budgets[w.family]+' €');main.append(lines,sourceLink(w));
    const analyse=el('button','secondary detail-analyse','✎ Demander une analyse');analyse.type='button';analyse.addEventListener('click',()=>{$('detail-dialog').close();document.dispatchEvent(new CustomEvent('radar:analyse',{detail:w}));});main.append(analyse);
    const buttons=el('div','detail-choices');buttons.id='detail-buttons';main.append(buttons);
    const notes=el('div','detail-row'),reviews=el('section','linked-review'),chat=el('section','detail-chat');chat.id='detail-chat';reviews.id='detail-reviews';reviews.hidden=true;notes.append(chat,reviews);detailSection(notes,'État apparent',w.condition_note||'Non renseigné.');detailSection(notes,'Défauts et points à contrôler',w.defects);detailSection(notes,'Points intéressants',w.highlights);
    const hs=el('section','detail-section'),hl=el('ul','detail-list');hs.append(el('h3','','Historique des prix'),hl);hl.append(el('li','','Chargement…'));notes.append(hs);layout.append(ph,main,notes);$('detail-content').replaceChildren(layout);renderDetailButtons();renderDetailDossier();renderDetailReviews();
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
  function dossierStatus(message,error=false){$('dossier-status').textContent=message;$('dossier-status').classList.toggle('error',error);}
  function previewCover(){
    const url=coverURL(state.editor?.cover);
    $('dossier-preview').hidden=!url;$('dossier-remove-photo').hidden=!url;
    if(url)$('dossier-preview').src=url;else $('dossier-preview').removeAttribute('src');
  }
  function openDossier({key=null,title='',url='',personal=false}={}){
    if(!state.user)return;
    const existing=state.dossiers.get(key||listingKey(url));
    state.editor={key:key||existing?.item_key||null,enteredPersonalAdd:!key,personal:personal||!!existing?.personal,cover:existing?.cover_jpeg||null,coverChanged:false,busy:false};
    $('dossier-heading').textContent=key?'Fiche et discussion':'Ajouter une montre';
    $('dossier-title').value=String(existing?.title||title||'').slice(0,300);
    $('dossier-source').value=safeURL(existing?.source_url||url)||'';$('dossier-source').readOnly=!!state.editor.key;$('dossier-source').required=!state.editor.key;
    $('dossier-chat-url').value=safeChatURL(existing?.chat_url)||'';
    $('dossier-photo').value='';$('dossier-save').disabled=false;previewCover();dossierStatus('');
    if(!$('dossier-dialog').open)$('dossier-dialog').showModal();
  }
  async function shrinkPhoto(file){
    if(!file||!/^image\/(jpeg|png|webp|avif)$/.test(file.type)||file.size>15000000)throw new Error('Choisis une image JPG, PNG, WebP ou AVIF de moins de 15 Mo.');
    const source=await createImageBitmap(file);
    try{
      const c=document.createElement('canvas'),scale=Math.min(1,512/Math.max(source.width,source.height));
      c.width=Math.max(1,Math.round(source.width*scale));c.height=Math.max(1,Math.round(source.height*scale));
      const ctx=c.getContext('2d');ctx.fillStyle='#eee';ctx.fillRect(0,0,c.width,c.height);ctx.drawImage(source,0,0,c.width,c.height);
      for(const q of [.78,.62,.48,.35,.22]){const data=c.toDataURL('image/jpeg',q).split(',')[1];if(coverURL(data))return data;}
      throw new Error('Cette photo est trop volumineuse. Essaie une image recadrée.');
    }finally{source.close();}
  }
  $('dossier-photo').addEventListener('change',async e=>{
    const ed=state.editor,file=e.target.files?.[0];if(!ed||!file)return;
    ed.busy=true;$('dossier-save').disabled=true;dossierStatus('Préparation de la photo…');
    try{const data=await shrinkPhoto(file);if(state.editor!==ed)return;ed.cover=data;ed.coverChanged=true;previewCover();dossierStatus('Photo prête à enregistrer.');}
    catch(error){if(state.editor===ed)dossierStatus(errorMessage(error),true);}
    finally{if(state.editor===ed){ed.busy=false;$('dossier-save').disabled=false;}}
  });
  $('dossier-remove-photo').addEventListener('click',()=>{if(!state.editor)return;state.editor.cover=null;state.editor.coverChanged=true;$('dossier-photo').value='';previewCover();});
  $('dossier-form').addEventListener('submit',async e=>{
    e.preventDefault();const ed=state.editor;if(!ed||!state.user||ed.busy)return;
    const raw=$('dossier-source').value.trim(),url=raw?safeURL(raw):null,key=ed.key||listingKey(url);
    const chatRaw=$('dossier-chat-url').value.trim(),chat=chatRaw?safeChatURL(chatRaw):null;
    if(!key||(!ed.key&&!url)||(raw&&!url)){dossierStatus('Ajoute un lien HTTPS valide de l’annonce.',true);return;}
    if(key.length>2048||raw.length>2048){dossierStatus('Lien de l’annonce trop long.',true);return;}
    if(chatRaw&&!chat){dossierStatus('Utilise l’adresse privée de la conversation ChatGPT (pas un lien de partage).',true);return;}
    ed.busy=true;$('dossier-save').disabled=true;dossierStatus('Enregistrement…');
    const auth=authVersion;
    try{
      if(!state.dossiersLoaded&&!(await refreshDossiers()))throw new Error('Impossible de charger tes fiches privées. Actualise puis réessaie.');
      if(auth!==authVersion||state.editor!==ed)return;
      const existing=state.dossiers.get(key),title=$('dossier-title').value.trim().slice(0,300);
      const values={source_url:url||existing?.source_url||null,title:title||existing?.title||'Annonce personnelle',personal:ed.personal||!!existing?.personal,chat_url:!ed.key&&!chatRaw?existing?.chat_url||null:chat,cover_jpeg:ed.coverChanged?ed.cover:existing?.cover_jpeg||ed.cover||null};
      const saved=await RadarCloud.saveDossier(key,values,!!existing);
      if(auth!==authVersion||state.editor!==ed)return;
      ++dossierVersion;state.dossiers.set(key,saved);state.dossiersLoaded=true;indexReviews();
      $('dossier-dialog').close();
      if(ed.enteredPersonalAdd){state.tab='personal';state.search='';$('search').value='';}
      render();if($('detail-dialog').open)renderDetailDossier();toast('Fiche enregistrée.');
    }catch(error){
      if(auth===authVersion&&state.editor===ed)dossierStatus(error.status===409?'Cette discussion est déjà associée à une autre montre, ou la fiche existe sur un autre appareil. Actualise puis réessaie.':errorMessage(error),true);
    }finally{if(state.editor===ed){ed.busy=false;$('dossier-save').disabled=false;}}
  });
  $('dossier-dialog').addEventListener('close',()=>{state.editor=null;});
  $('personal-add').addEventListener('click',()=>openDossier({personal:true}));
  document.addEventListener('radar:share-personal',e=>{if(state.user&&e.detail){openDossier({title:e.detail.title,url:e.detail.url,personal:true});if(e.detail.error)dossierStatus(e.detail.error,true);}});

  function openHelp(){if(!$('help-dialog').open)$('help-dialog').showModal();}
  $('help').addEventListener('click',openHelp);$('empty-action').addEventListener('click',openHelp);
  document.querySelectorAll('[data-close]').forEach(b=>b.addEventListener('click',()=>$(b.dataset.close).close()));
  $('detail-dialog').addEventListener('close',()=>{state.dialogId=null;state.personalDialogKey=null;});
  for(const id of ['detail-dialog','help-dialog','dossier-dialog'])$(id).addEventListener('click',e=>{if(e.target===$(id))$(id).close();});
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
