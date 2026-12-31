(() => {
  const $ = (s, r=document) => r.querySelector(s), $$ = (s,r=document) => [...r.querySelectorAll(s)];
  const STORE="blisko-local-v1";
  const LOCAL_MODE_KEY="blisko-local-mode-v1";
  const BACKUP_PREFIX="blisko-migration-backup-v1:";
  let cloudStatus={available:false,user:null,familyId:null,role:null,ready:false,error:""};
  const nowLocalInput=()=>{const d=new Date();d.setMinutes(d.getMinutes()-d.getTimezoneOffset());return d.toISOString().slice(0,16)};
  const toLocalInput=(value)=>{const d=new Date(value);d.setMinutes(d.getMinutes()-d.getTimezoneOffset());return d.toISOString().slice(0,16)};
  const todayKey=()=>BabyCore.localDateKey(new Date());
  const iso=(v)=>new Date(v).toISOString();
  function windowStartFor(start){const d=new Date(start);if(d.getHours()<19)d.setDate(d.getDate()-1);d.setHours(19,0,0,0);return d.toISOString()}
  const uid=()=>crypto.randomUUID?crypto.randomUUID():`${Date.now()}-${Math.random().toString(16).slice(2)}`;
  const emptyState=()=>({profile:{name:"",birthDate:"",nightMorning:"08:00",growthReference:""},settings:{theme:"green"},integrations:{whatsappPhone:"",youtubeUrl:"",spotifyUrl:""},entries:[],timer:null});
  let state=load(), selectedDate=todayKey(), tab="today", growthMetric="weight", growthMonth=null, toastTimer, youtubePlayerOpen=false,lastInviteCode="",localMode=loadLocalMode();
  let nightOpen=false,historyDays=14,library=[],libraryBusy="",sentReminders=null,homeKey="",homeAsked=0,statsDays=14,statsDay=null,lastToday=todayKey(),widgetKey="",spotifyPlayerOpen=false;
  const LULLABY_NAMES="olilife-lullaby-names-v1";
  const ERASED_KEY="olilife-before-erase-v1";
  function load(){try{const raw=JSON.parse(localStorage.getItem(STORE)||"{}"),base=emptyState();return {...base,...raw,profile:{...base.profile,...raw.profile},settings:{...base.settings,...raw.settings},integrations:{...base.integrations,...raw.integrations}}}catch{return emptyState()}}
  function loadLocalMode(){try{return localStorage.getItem(LOCAL_MODE_KEY)==="1"}catch{return false}}
  function saveLocalMode(enabled){try{if(enabled)localStorage.setItem(LOCAL_MODE_KEY,"1");else localStorage.removeItem(LOCAL_MODE_KEY)}catch{}}
  function hasUserData(value){return Boolean(value?.entries?.length||value?.profile?.name||value?.profile?.birthDate||["whatsappPhone","youtubeUrl","spotifyUrl"].some(key=>value?.integrations?.[key]))}
  function backupKey(uid){return `${BACKUP_PREFIX}${uid}`}
  function saveUserBackup(uid,value,overwrite=false){if(!uid||!hasUserData(value))return;const key=backupKey(uid);if(overwrite||!localStorage.getItem(key)){try{localStorage.setItem(key,JSON.stringify(value))}catch{}}}
  // Each phone schedules its own notifications for the shared visits.
  function syncReminders(){
    const device=window.OliLifeDevice;if(!device?.syncReminders)return;
    const list=state.entries.filter(e=>e.kind==="reminder"&&!e.done).map(e=>({id:e.id,at:Date.parse(e.time)-(Number(e.remindMinutes)||0)*60000,title:String(e.name||"Wizyta"),text:dateTimeLabel(e.time)})).filter(r=>r.at>Date.now());
    const json=JSON.stringify(list);if(json!==sentReminders){sentReminders=json;device.syncReminders(json)}
  }
  function syncWidget(){
    const device=window.OliLifeDevice;if(!device?.updateWidget)return;
    const [feed,sleep]=sinceRows(),key=JSON.stringify([feed.at,sleep.at,sleep.label]);
    if(key!==widgetKey){widgetKey=key;device.updateWidget(feed.at||0,sleep.at||0,sleep.label)}
  }
  function save(sync=true){syncReminders();syncWidget();try{localStorage.setItem(STORE,JSON.stringify(state))}catch{notify("Brak miejsca na zapis. Wyeksportuj dane i zwolnij pamięć.")}if(sync)window.OliCloud?.saveState(state)}
  function notify(s){const t=$("#toast");t.textContent=s;t.classList.add("show");clearTimeout(toastTimer);toastTimer=setTimeout(()=>t.classList.remove("show"),2400)}
  function esc(v=""){return String(v).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]))}
  function dateLabel(key){const d=new Date(`${key}T12:00:00`);if(key===todayKey())return "Dziś";if(key===BabyCore.localDateKey(new Date(Date.now()-86400000)))return "Wczoraj";return new Intl.DateTimeFormat("pl-PL",{weekday:"long",day:"numeric",month:"long"}).format(d)}
  function timeLabel(v){return new Intl.DateTimeFormat("pl-PL",{hour:"2-digit",minute:"2-digit"}).format(new Date(v))}
  function dateTimeLabel(v){return new Intl.DateTimeFormat("pl-PL",{day:"numeric",month:"short",hour:"2-digit",minute:"2-digit"}).format(new Date(v))}
  function localKeyFromDateTime(value){return BabyCore.localDateKey(value)}
  function entryDate(e){if(e.kind==="night"&&e.end)return localKeyFromDateTime(e.end);return localKeyFromDateTime(e.time||e.start||e.measuredAt)}
  function entriesForDay(day){return state.entries.filter(e=>entryDate(e)===day)}
  function nightSessionsForDay(day){return state.entries.filter(e=>e.kind==="night"&&[e.start,e.end,...(e.events||[]).map(x=>x.at)].filter(Boolean).some(value=>localKeyFromDateTime(value)===day)).sort((a,b)=>new Date(b.start)-new Date(a.start))}
  function timelineForDay(day){
    const items=[];
    for(const entry of state.entries){
      if(entry.kind==="night"){
        if(localKeyFromDateTime(entry.start)===day)items.push({type:"night",eventType:"start",entry,time:entry.start});
        for(const [eventIndex,event] of (entry.events||[]).entries())if(localKeyFromDateTime(event.at)===day)items.push({type:"night",eventType:event.type,entry,time:event.at,eventIndex});
        if(entry.end&&localKeyFromDateTime(entry.end)===day)items.push({type:"night",eventType:"end",entry,time:entry.end});
      }else if(entry.kind==="nap"){
        if(localKeyFromDateTime(entry.start)===day)items.push({type:"nap-start",entry,time:entry.start});
        if(localKeyFromDateTime(entry.end)===day)items.push({type:"nap-end",entry,time:entry.end});
      }else{
        const time=entry.kind==="reminder"?null:entry.time||entry.measuredAt;
        if(time&&localKeyFromDateTime(time)===day)items.push({type:"entry",entry,time});
      }
    }
    return items.sort((a,b)=>new Date(a.time)-new Date(b.time));
  }
  function timelineDates(){
    const days=new Set();
    for(const entry of state.entries){
      const values=entry.kind==="night"?[entry.start,entry.end,...(entry.events||[]).map(x=>x.at)]:entry.kind==="nap"?[entry.start,entry.end]:entry.kind==="reminder"?[]:[entry.time||entry.measuredAt];
      for(const value of values.filter(Boolean)){const day=localKeyFromDateTime(value);if(day)days.add(day)}
    }
    return [...days].sort().reverse();
  }
  function sorted(list){return [...list].sort((a,b)=>new Date(b.time||b.start||b.measuredAt)-new Date(a.time||a.start||a.measuredAt))}
  function ageLabel(birth){if(!birth)return "Dodaj datę urodzenia";const days=Math.floor((new Date(`${todayKey()}T12:00:00`)-new Date(`${birth}T12:00:00`))/86400000);if(days<0)return "Data urodzenia jest w przyszłości";const months=Math.floor(days/30.4375);return months<2?`${days} dni`:`${Math.floor(months/12)?`${Math.floor(months/12)} r. `:""}${months%12} mies.`}
  function ageMonthsOnDate(birth,value=new Date()){if(!birth)return null;const b=new Date(`${birth}T12:00:00`),d=new Date(value);if(!Number.isFinite(b.getTime())||!Number.isFinite(d.getTime())||d<b)return null;let months=(d.getFullYear()-b.getFullYear())*12+d.getMonth()-b.getMonth();if(d.getDate()<b.getDate())months--;return Math.max(0,months)}
  function ageMonthsPrecise(birth,value){if(!birth)return null;const b=new Date(`${birth}T00:00:00`).getTime(),d=new Date(value).getTime();return Number.isFinite(b)&&Number.isFinite(d)&&d>=b?(d-b)/(86400000*30.4375):null}
  function applyTheme(){const theme=["white","green","blue","black"].includes(state.settings?.theme)?state.settings.theme:"green";document.body.dataset.theme=theme;const colors={white:"#ffffff",green:"#edf5ef",blue:"#edf4fb",black:"#101414"};const meta=$('meta[name="theme-color"]');if(meta)meta.content=colors[theme]}
  function persistRender(){save();render()}
  function changeTab(next){if(tab==="connections"&&next!=="connections")youtubePlayerOpen=spotifyPlayerOpen=false;tab=next;$$(".nav-item").forEach(b=>b.classList.toggle("active",b.dataset.tab===tab));render();window.scrollTo({top:0,behavior:"smooth"})}
  function renderAccessGate(status){
    if(!status?.available){
      return `${header("KONTO","OliLife","Logowanie rodzinne i synchronizacja.")}<section class="card"><div class="notice"><strong>${status?.error?"Nie udało się połączyć z Firebase":"Uruchamiam logowanie…"}</strong>${status?.error?esc(status.error):"Sprawdzam połączenie. Zapisane lokalnie wpisy pozostają na urządzeniu."}</div>${status?.error?`<button class="secondary small-button" data-access-action="local">Kontynuuj lokalnie bez synchronizacji</button>`:""}</section>`;
    }
    if(!status.user){
      const error=status.error?`<div class="notice" style="margin-top:10px"><strong>Nie udało się zalogować</strong>${esc(status.error)}</div>`:"";
      return `${header("KONTO RODZINNE","Zaloguj się do OliLife","Po zalogowaniu możesz otworzyć wspólny dziennik albo dołączyć kodem zaproszenia.")}<section class="card"><form id="cloud-auth-form"><div class="field"><label for="cloud-email">E-mail</label><input id="cloud-email" name="email" type="email" autocomplete="email" required maxlength="254"></div><div class="field"><label for="cloud-password">Hasło</label><input id="cloud-password" name="password" type="password" autocomplete="current-password" minlength="8" required></div><div class="field"><label for="cloud-confirm-password">Powtórz hasło (tylko przy tworzeniu konta)</label><input id="cloud-confirm-password" name="confirmPassword" type="password" autocomplete="new-password" minlength="8"></div><div class="button-row"><button class="primary" type="submit" data-auth-action="login">Zaloguj</button><button class="secondary" type="submit" data-auth-action="register">Utwórz konto</button></div></form><button class="text-button" data-cloud-action="reset-password">Nie pamiętam hasła</button><p class="muted" style="font-size:12px;margin-top:12px">Twoje dotychczasowe wpisy lokalne zostaną zachowane. Przed przeniesieniem ich do rodziny aplikacja zapyta o zgodę.</p><div style="margin-top:12px"><button class="text-button" data-access-action="local">Pomiń logowanie — używaj tylko lokalnie</button></div><p class="muted" style="font-size:12px;margin-top:4px">Bez konta dziennik zostanie tylko na tym urządzeniu i nie będzie synchronizowany.</p>${error}</section>`;
    }
    if(status.familyLookup)return `${header("KONTO RODZINNE","Sprawdzam rodzinę","Pobieram ustawienia konta…")}<section class="card"><div class="empty">Nie zastępuję ani nie kasuję zapisanych danych.</div></section>`;
    if(!status.familyId){
      const error=status.error?`<div class="notice" style="margin-top:10px"><strong>Informacja</strong>${esc(status.error)}</div>`:"";
      return `${header("KONTO RODZINNE","Połącz z rodziną",`Zalogowano jako ${esc(status.user.email||"konto")}. Utwórz rodzinę albo wpisz kod od drugiego rodzica.`)}<section class="card"><button class="primary small-button" data-cloud-action="create-family">Utwórz rodzinę</button><form id="cloud-join-form" style="margin-top:12px"><div class="field"><label for="invite-code">Jednorazowy kod zaproszenia</label><input id="invite-code" name="code" type="text" inputmode="text" autocomplete="off" maxlength="48" required></div><button class="secondary small-button" type="submit">Dołącz do rodziny</button></form><p class="muted" style="font-size:12px;margin-top:10px">Jeśli na tym telefonie są starsze wpisy, zostaną zachowane. Przed ich przeniesieniem zapytamy Cię o zgodę.</p><button class="text-button" data-cloud-action="sign-out">Wyloguj</button>${error}</section>`;
    }
    return `${header("KONTO RODZINNE","Łączę wspólny dziennik","Pobieram wpisy tej rodziny…")}<section class="card"><div class="empty">Chwilę cierpliwości — nie usuwam ani nie zastępuję danych.</div></section>`;
  }
  // Redraw after a change from the cloud without losing what the user is typing.
  function softRender(){
    if(tab==="connections"&&(youtubePlayerOpen||spotifyPlayerOpen)){renderNight();return}
    const main=$("#main-content"),active=document.activeElement?.id,kept=[...main.querySelectorAll("input[id],textarea[id],select[id]")].filter(el=>!["range","file","date"].includes(el.type)&&(el.tagName==="SELECT"||el.value!==el.defaultValue)).map(el=>[el.id,el.value]);
    render();
    for(const [id,value] of kept){const el=document.getElementById(id);if(el&&main.contains(el))el.value=value}
    if(active&&document.activeElement?.id!==active&&main.contains(document.getElementById(active)))document.getElementById(active).focus({preventScroll:true});
  }
  function render(){
    renderNight();
    const main=$("#main-content"),nav=$(".bottom-nav"),profileButton=$("#profile-shortcut"),status=window.OliCloud?.getStatus();
    const gate=Boolean(window.OliCloud&&!localMode&&(!status?.available||!status.user||!status.familyId||!status.ready));
    if(nav)nav.hidden=gate;if(profileButton)profileButton.hidden=gate;
    if(gate){main.innerHTML=renderAccessGate(status);return}
    if(tab==="today"){selectedDate=todayKey();main.innerHTML=renderToday()}else if(tab==="history")main.innerHTML=renderHistory();else if(tab==="growth")main.innerHTML=renderGrowth();else if(tab==="guide")main.innerHTML=renderGuide();else if(tab==="connections")main.innerHTML=renderConnections();else if(tab==="health")main.innerHTML=renderHealth();else if(tab==="rhythm")main.innerHTML=renderRhythm();else main.innerHTML=renderSettings();
  }
  function header(eyebrow,title,subtitle=""){return `<div class="page-heading"><div class="eyebrow">${eyebrow}</div><h1>${title}</h1>${subtitle?`<div class="subtitle">${subtitle}</div>`:""}</div>`}
  function datePicker(){return `<div class="date-row"><div class="date-controls"><button data-day-shift="-1" aria-label="Poprzedni dzień">‹</button><span class="date-label">${esc(dateLabel(selectedDate))}</span><button data-day-shift="1" aria-label="Następny dzień" ${selectedDate>=todayKey()?"disabled":""}>›</button></div><input class="date-picker" id="day-picker" type="date" max="${todayKey()}" value="${selectedDate}" aria-label="Wybierz dzień"></div>`}
  function renderToday(){
    const list=entriesForDay(selectedDate).filter(e=>e.kind!=="night"), nights=nightSessionsForDay(selectedDate), feeds=list.filter(e=>e.kind==="feed"), bottles=[...feeds.filter(e=>e.type==="bottle"),...BabyCore.nightFeeds(state.entries).filter(f=>f.amount!==null&&localKeyFromDateTime(f.time)===selectedDate)].sort((a,b)=>new Date(b.time)-new Date(a.time)), solids=feeds.filter(e=>e.type==="solid"), water=list.filter(e=>e.kind==="water"), poop=list.filter(e=>e.kind==="poop"), baths=sorted(list.filter(e=>e.kind==="bath")), naps=list.filter(e=>e.kind==="nap"), night=nights.find(e=>!e.end)||nights[0];
    const nightMath=night?BabyCore.nightSleepSegments(night):null;
    return `${header("WSPÓLNY DZIENNIK",`Dzień dobry${state.profile.name?`, ${esc(state.profile.name)}`:""}`,new Intl.DateTimeFormat("pl-PL",{weekday:"long",day:"numeric",month:"long"}).format(new Date()))}
    <section class="card hero-card"><div class="baby-line"><div class="avatar">♡</div><div><h2>${esc(state.profile.name||"Wasze dziecko")}</h2><p>${esc(ageLabel(state.profile.birthDate))}</p></div><button class="text-button" data-action="profile" style="margin-left:auto">Edytuj profil</button></div>
      <div class="day-summary"><div class="summary-cell"><strong>${bottles.length} · ${bottles.reduce((n,e)=>n+(Number(e.amount)||0),0)} ml</strong><span>butelki</span></div><div class="summary-cell"><strong>${solids.length}</strong><span>posiłki stałe</span></div><div class="summary-cell"><strong>${naps.length}</strong><span>drzemki</span></div></div></section>
    ${selectedDate===todayKey()?renderStaleNight()+renderSince()+renderUpcoming():""}
    ${selectedDate===todayKey()?timerCard():""}
    <div class="section-title"><h2>Szybkie dodawanie</h2><button class="primary small-button" data-action="voice">Powiedz lub wpisz</button></div>
    <div class="quick-grid">
      <button class="quick-button" data-action="bottle"><span class="quick-icon">🍼</span><span><strong>Butelka</strong><small>${lastBottleAmount()?`ostatnio ${esc(lastBottleAmount())} ml`:"dodaj mleko"}</small></span></button>
      <button class="quick-button" data-action="solid"><span class="quick-icon">🥣</span><span><strong>Posiłek</strong><small>stały / słoiczek</small></span></button>
      <button class="quick-button" data-action="water"><span class="quick-icon">💧</span><span><strong>Woda</strong><small>${water.length} podań w tym dniu</small></span></button>
      <button class="quick-button" data-action="poop"><span class="quick-icon">💩</span><span><strong>Wypróżnienie</strong><small>zapisz obserwację</small></span></button>
      <button class="quick-button" data-action="bath"><span class="quick-icon">🛁</span><span><strong>Kąpiel</strong><small>${baths.length?`zapisana o ${timeLabel(baths[0].time)}`:"zapisz kąpiel"}</small></span></button>
      <button class="quick-button" data-action="nap"><span class="quick-icon">☁</span><span><strong>Drzemka</strong><small>wpisz początek i koniec</small></span></button>
      <button class="quick-button" data-action="night"><span class="quick-icon">☾</span><span><strong>Sen nocny</strong><small>${night?.end?"zapisano":night?"trwa":"rozpocznij noc"}</small></span></button>
      <button class="quick-button" data-action="medicine"><span class="quick-icon">💊</span><span><strong>Lek</strong><small>${lastMedicineLabel()}</small></span></button>
      <button class="quick-button" data-action="temperature"><span class="quick-icon">🌡</span><span><strong>Temperatura</strong><small>zapisz pomiar</small></span></button>
    </div>
    <div class="section-title"><h2>Podsumowanie</h2><span class="chip">${esc(selectedDate)}</span></div>
    <section class="card"><div class="entry-list">
      <div class="entry"><span class="entry-symbol">🍼</span><div class="entry-text"><strong>${bottles.length} butelek · ${bottles.reduce((n,e)=>n+(Number(e.amount)||0),0)} ml</strong><small>${bottles.length?bottles.map(e=>timeLabel(e.time)).join(" · "):"Brak zapisów"}</small></div></div>
      <div class="entry"><span class="entry-symbol">🥣</span><div class="entry-text"><strong>${solids.length} posiłków stałych</strong><small>${solids.length?solids.map(e=>esc(e.name)).join(", "):"Brak zapisów"}</small></div></div>
      <div class="entry"><span class="entry-symbol">💧</span><div class="entry-text"><strong>${water.length} podań wody</strong><small>${water.reduce((n,e)=>n+(Number(e.amount)||0),0)?`${water.reduce((n,e)=>n+(Number(e.amount)||0),0)} ml łącznie`:"Ilość niepodana"}</small></div></div>
      <div class="entry"><span class="entry-symbol">💩</span><div class="entry-text"><strong>${poop.length} wypróżnień</strong><small>${poop.length?poop.map(e=>esc(e.consistency)).join(" · "):"Brak zapisów"}</small></div></div>
      <div class="entry"><span class="entry-symbol">🛁</span><div class="entry-text"><strong>Kąpiel</strong><small>${baths.length?baths.map(e=>timeLabel(e.time)).reverse().join(" · "):"Brak zapisów"}</small></div></div>
      <div class="entry"><span class="entry-symbol">☁</span><div class="entry-text"><strong>${naps.length} drzemki</strong><small>${naps.length?`Łącznie ${BabyCore.formatDuration(naps.reduce((n,e)=>n+(Number(e.durationMs)||0),0))}`:"Brak zapisów"}</small></div></div>
      <div class="entry"><span class="entry-symbol">☾</span><div class="entry-text"><strong>${night?night.end?"Sen nocny":"Sen nocny trwa":"Brak wpisu o śnie nocnym"}</strong><small>${nightMath?`${nightMath.windowMs===null?"":`okno 19:00–${esc(state.profile.nightMorning||"08:00")} · minęło ${BabyCore.formatDuration(nightMath.windowMs)} · `}łączny sen ${BabyCore.formatDuration(nightMath.totalSleepMs)} · ${nightMath.wakeCount} pobudek${nightMath.active?" · dziecko oznaczone jako śpiące":""}${nightMath.segments.length?`<br>Odcinki snu: ${nightMath.segments.map((seg,i)=>`${i+1}. ${timeLabel(seg.start)}–${timeLabel(seg.end)} (${BabyCore.formatDuration(seg.duration)})`).join(" · ")}`:""}`:"Nie zakładamy snu bez wpisu rodzica."}${night?.events?.length?`<br>${night.events.map(ev=>`${ev.type==="wake"?"Pobudka":ev.type==="resleep"?"Zaśnięcie ponownie":"Karmienie"} ${timeLabel(ev.at)}${ev.type==="feed"&&Number(ev.amount)>0?` (${esc(ev.amount)} ml)`:""}`).join(" · ")}`:""}</small></div></div>
    </div></section>
    <div class="section-title"><h2>Oś dnia</h2><button class="text-button" data-tab-link="history">Historia</button></div>
     <section class="card">${renderTimeline(timelineForDay(selectedDate))}</section>`;
  }
  function timerElapsed(t){return Math.max(0,t.accumulated+(t.running?Date.now()-t.segmentStarted:0))}
  function timerCard(){const t=state.timer;if(!t)return `<section class="card timer-card"><div class="section-title" style="margin:0 0 7px"><h2>Stoper drzemki</h2><span class="chip">uruchamiasz ręcznie</span></div><p class="subtitle">Stoper nie włącza się sam. Po połączeniu z rodziną widać go na obu telefonach i każde z Was może go zatrzymać.</p><div class="button-row"><button class="primary" data-action="timer-start">Start drzemki</button><button class="secondary" data-action="timer-earlier">Zaczęła się wcześniej</button></div></section>`;
    const elapsed=timerElapsed(t);return `<section class="card timer-card"><div class="section-title" style="margin:0"><h2>Stoper drzemki</h2><span class="chip">${t.running?"odlicza":"pauza"}</span></div><div class="timer-display" id="timer-display">${BabyCore.formatDuration(elapsed)}</div><div class="button-row">${t.running?`<button class="secondary" data-action="timer-pause">Pauza</button>`:`<button class="primary" data-action="timer-resume">Wznów</button>`}<button class="secondary" data-action="timer-finish">Zakończ i zapisz</button></div><p class="muted" style="font-size:13px;margin:10px 0 0">Początek: ${timeLabel(t.startedAt)} <button class="text-button" data-action="timer-earlier">Zmień</button></p></section>`}
  function kindName(e){return e.kind==="feed"?(e.type==="bottle"?"Butelka":"Posiłek stały"):({water:"Woda",poop:"Wypróżnienie",nap:"Drzemka",measurement:"Pomiar",night:"Sen nocny",medicine:"Lek",temperature:"Temperatura",reminder:"Wizyta",milestone:"Pierwszy raz",bath:"Kąpiel"}[e.kind]||"Wpis")}
  function entryDescription(e){
    if(e.kind==="feed")return e.type==="bottle"?`${esc(e.amount)} ml mleka${e.note?` · ${esc(e.note)}`:""}`:`${esc(e.name)}${e.note?` · ${esc(e.note)}`:""}`;
    if(e.kind==="water")return `${e.amount?`${esc(e.amount)} ml · `:"ilość niepodana"}woda${e.note?` · ${esc(e.note)}`:""}`;
    if(e.kind==="poop")return `${esc(e.consistency)}${e.note?` · ${esc(e.note)}`:""}`;
    if(e.kind==="nap")return `${BabyCore.formatDuration(Number(e.durationMs)||0)} · ${timeLabel(e.start)}–${timeLabel(e.end)}${e.note?` · ${esc(e.note)}`:""}`;
    if(e.kind==="measurement")return `${e.weight?`${esc(decimalLabel(e.weight))} kg`:""}${e.weight&&e.height?" · ":""}${e.height?`${esc(decimalLabel(e.height))} cm`:""}${e.note?` · ${esc(e.note)}`:""}`;
    if(e.kind==="bath")return esc(e.note);
    if(e.kind==="medicine")return [e.name,e.dose,e.by&&`podał(a): ${e.by}`,e.note].filter(Boolean).map(esc).join(" · ");
    if(e.kind==="temperature")return `${esc(Number(e.temperature).toLocaleString("pl-PL"))} °C${e.note?` · ${esc(e.note)}`:""}`;
    if(e.kind==="reminder"||e.kind==="milestone")return [e.name,e.note].filter(Boolean).map(esc).join(" · ");
    return e.kind==="night"?`Sen nocny · ${e.end?"zakończony":"trwa"}`:"";
  }
  function renderEntryRow(e,time=e.time||e.start||e.measuredAt,withDate=false){
    const name=kindName(e),symbol=e.kind==="feed"?(e.type==="bottle"?"🍼":"🥣"):({water:"💧",poop:"💩",nap:"☁",measurement:"↗",night:"☾",medicine:"💊",temperature:"🌡",reminder:"📅",milestone:"★",bath:"🛁"}[e.kind]||"•");
    return `<div class="entry"><span class="entry-time">${withDate?esc(dateTimeLabel(time)):timeLabel(time)}</span><span class="entry-symbol">${symbol}</span><div class="entry-text"><strong>${name}</strong><small>${entryDescription(e)}</small></div><div class="entry-actions"><button class="mini-action" data-edit="${esc(e.id)}" aria-label="Edytuj ${name}">✎</button><button class="mini-action" data-delete="${esc(e.id)}" aria-label="Usuń ${name}">×</button></div></div>`;
  }
  function renderEntries(items){if(!items.length)return `<div class="empty">Jeszcze nic tu nie zapisano.</div>`;return `<div class="entry-list">${sorted(items).map(e=>renderEntryRow(e)).join("")}</div>`}
  function renderTimeline(items){
    if(!items.length)return `<div class="empty">Jeszcze nic tu nie zapisano.</div>`;
    const labels={start:["Rozpoczęto sen nocny","☾"],wake:["Pobudka","☀"],resleep:["Ponowne zaśnięcie","☾"],feed:["Karmienie nocne","🍼"],end:["Zakończono sen nocny","☾"]};
    return `<div class="entry-list">${items.map(item=>{
      if(item.type==="entry")return renderEntryRow(item.entry,item.time);
      if(item.type==="nap-start"||item.type==="nap-end"){
        const start=item.type==="nap-start",title=start?"Początek drzemki":"Koniec drzemki",detail=start?"Oznaczono początek":`Czas trwania: ${BabyCore.formatDuration(Number(item.entry.durationMs)||0)}`,actions=`<div class="entry-actions"><button class="mini-action" data-edit="${esc(item.entry.id)}" aria-label="Edytuj drzemkę">✎</button><button class="mini-action" data-delete="${esc(item.entry.id)}" aria-label="Usuń drzemkę">×</button></div>`;
        return `<div class="entry"><span class="entry-time">${timeLabel(item.time)}</span><span class="entry-symbol">☁</span><div class="entry-text"><strong>${title}</strong><small>${detail}${item.entry.note?` · ${esc(item.entry.note)}`:""}</small></div>${actions}</div>`;
      }
      const [title,symbol]=labels[item.eventType]||["Zdarzenie snu","☾"];
      const session=item.eventType==="start"||item.eventType==="end",aria=item.eventType==="wake"?"pobudkę":title.toLowerCase();
      const actions=session?`<div class="entry-actions"><button class="mini-action" data-edit="${esc(item.entry.id)}" aria-label="Edytuj sen nocny">✎</button><button class="mini-action" data-delete="${esc(item.entry.id)}" aria-label="Usuń sen nocny">×</button></div>`:`<div class="entry-actions"><button class="mini-action" data-edit-night-event="${esc(item.entry.id)}" data-event-index="${item.eventIndex}" aria-label="Edytuj ${aria}">✎</button><button class="mini-action" data-delete-night-event="${esc(item.entry.id)}" data-event-index="${item.eventIndex}" aria-label="Usuń ${aria}">×</button></div>`;
      return `<div class="entry"><span class="entry-time">${timeLabel(item.time)}</span><span class="entry-symbol">${symbol}</span><div class="entry-text"><strong>${title}</strong><small>${item.eventType==="start"?"Początek zapisu snu":item.eventType==="end"?"Koniec zapisu snu":item.eventType==="feed"?Number(item.entry.events[item.eventIndex]?.amount)>0?`${esc(item.entry.events[item.eventIndex].amount)} ml mleka`:"bez ilości — dodasz ją ołówkiem":"Zapisano przez rodzica"}</small></div>${actions}</div>`;
    }).join("")}</div>`;
  }
  function lastBottleAmount(){const e=sorted([...state.entries.filter(x=>x.kind==="feed"&&x.type==="bottle"),...BabyCore.nightFeeds(state.entries).filter(f=>f.amount!==null)])[0];return e?.amount||""}
  function renderHistory(){const dates=timelineDates().filter(day=>day!==selectedDate);const shared=Boolean(cloudStatus.familyId);return `${header("WSPOMNIENIA","Historia","Wybierz dzień, zobacz go lub uzupełnij wpisy.")}${datePicker()}<section class="card">${renderTimeline(timelineForDay(selectedDate))}<button class="primary" style="width:100%;margin-top:12px" data-action="history-add">+ Dodaj wpis do tego dnia</button></section><div class="notice"><strong>${shared?"Wspólny dziennik":"Dane lokalne"}</strong>${shared?"Wpisy są synchronizowane z rodziną przez internet. Zmiany zapisane offline wyślą się po odzyskaniu połączenia.":"Wpisy są tylko na tym urządzeniu, dopóki nie zalogujesz się i nie połączysz z rodziną. Możesz wyeksportować kopię w ustawieniach."}</div>${dates.length?`<div class="section-title"><h2>Pozostałe dni</h2></div>`:""}${dates.slice(0,historyDays).map(day=>`<div class="history-date">${esc(dateLabel(day))} <span class="muted" style="font-size:12px;font-weight:400">${day}</span></div><section class="card">${renderTimeline(timelineForDay(day))}</section>`).join("")}${dates.length>historyDays?`<button class="secondary" style="width:100%" data-action="history-more">Pokaż starsze dni</button>`:""}`}
  function renderGrowth(){
    const ms=sorted(state.entries.filter(e=>e.kind==="measurement")).reverse();
    const currentMonth=state.profile.birthDate?Math.min(60,ageMonthsOnDate(state.profile.birthDate)??0):0;
    if(growthMonth===null)growthMonth=currentMonth;
    growthMonth=Math.max(0,Math.min(60,growthMonth));
    const sex=state.profile.growthReference;
    return `${header("ROZWÓJ","Wzrost i żywienie","Siatka WHO, zapisane pomiary i ogólne wskazówki według wieku.")}<div class="notice"><strong>To punkt odniesienia, nie odpowiedź „ile powinno ważyć”</strong>Tempo wzrastania ocenia się z całej siatki pomiarów, wieku, długości ciała i stanu zdrowia. Mediana i zakres WHO nie są celem ani diagnozą. Wątpliwości omów z pediatrą.</div>
    <section class="card"><div class="section-title" style="margin-top:0"><h2>Orientacyjna masa ciała · WHO 0–5 lat</h2></div><p class="muted" style="font-size:12px">Wybierz siatkę referencyjną. Zaznaczone punkty to pomiary zapisane w OliLife.</p><div class="metric-switch"><button data-who-sex="girls" class="${sex==="girls"?"active":""}">Siatka dziewczynek</button><button data-who-sex="boys" class="${sex==="boys"?"active":""}">Siatka chłopców</button></div>
      <div class="field"><label for="who-month-slider">Wiek na wykresie: <strong id="who-age-readout">${esc(monthAgeLabel(growthMonth))}</strong></label><input id="who-month-slider" type="range" min="0" max="60" step="1" value="${growthMonth}" aria-label="Wiek dziecka w miesiącach"></div>
      <div id="who-weight-chart">${sex?drawWhoWeightChart(sex,growthMonth,ms):`<div class="empty">Wybierz siatkę WHO, aby zobaczyć zakres odniesienia.</div>`}</div>
      ${sex?`<div class="who-legend"><span><i class="band"></i>zakres od −2 do +2 SD</span><span><i></i>mediana</span><span><i style="background:#d88972"></i>zapisany pomiar</span></div><div class="notice" style="margin-top:12px"><strong>${esc(monthAgeLabel(growthMonth))}: orientacyjna siatka WHO</strong><span id="who-weight-description">${whoWeightDescription(sex,growthMonth)}</span></div>`:`<div class="notice" style="margin-top:12px"><strong>Wybór siatki</strong>WHO publikuje osobne siatki dla dziewczynek i chłopców. Wybór zapisze się w profilu rodziny.</div>`}
      <div class="section-title"><h2>Jedzenie i częstotliwość posiłków</h2></div><div id="who-food-guidance">${foodGuidance(growthMonth)}</div>
      <p class="muted" style="font-size:11px;line-height:1.55;margin-top:12px">Siatka: WHO Child Growth Standards, weight-for-age z-scores, 0–5 lat. Liczba posiłków jest ogólną wskazówką dla pokarmów uzupełniających, nie liczbą wszystkich karmień mlekiem. Przykładowe objętości pochodzą z WHO guidance i nie są obowiązkowym celem. Wcześniactwo, choroby, alergie lub trudności z jedzeniem wymagają indywidualnej porady.</p>
      <p style="font-size:11px"><a class="source-link" href="https://www.who.int/tools/child-growth-standards/standards/weight-for-age" target="_blank" rel="noopener">WHO: tabele i siatki weight-for-age (po angielsku)</a> · <a class="source-link" href="https://ncez.pzh.gov.pl/dzieci-i-mlodziez/rozszerzanie-diety-niemowlat-co-warto-o-nim-wiedziec/" target="_blank" rel="noopener">NCEŻ PZH: Rozszerzanie diety niemowląt – polskie omówienie (2026)</a> · <a class="source-link" href="https://ncez.pzh.gov.pl/dzieci-i-mlodziez/zywienie-zdrowych-niemowlat-zaktualizowane-wytyczne/" target="_blank" rel="noopener">NCEŻ PZH: Żywienie zdrowych niemowląt – polskie omówienie (2021)</a></p>
    </section>
    <div class="section-title"><h2>Moje pomiary</h2></div><section class="card"><div class="metric-switch"><button data-metric="weight" class="${growthMetric==="weight"?"active":""}">Waga · kg</button><button data-metric="height" class="${growthMetric==="height"?"active":""}">Wzrost · cm</button></div>${drawChart(ms,growthMetric)}</section>
    <div class="section-title"><h2>Historia pomiarów</h2><button class="primary small-button" data-action="measurement">+ Dodaj</button></div><section class="card">${renderEntries(ms)}</section>
    ${renderMilestones()}`;
  }
  function renderMilestones(){
    const list=sorted(state.entries.filter(e=>e.kind==="milestone"));
    return `<div class="section-title"><h2>Pierwsze razy</h2><button class="primary small-button" data-action="milestone">+ Dodaj</button></div><section class="card">${list.length?`<div class="entry-list">${list.map(e=>`<div class="entry"><span class="entry-symbol">★</span><div class="entry-text"><strong>${esc(e.name)}</strong><small>${esc(new Intl.DateTimeFormat("pl-PL",{dateStyle:"long"}).format(new Date(e.time)))}${e.note?` · ${esc(e.note)}`:""}</small></div><div class="entry-actions"><button class="mini-action" data-edit="${esc(e.id)}" aria-label="Edytuj">✎</button><button class="mini-action" data-delete="${esc(e.id)}" aria-label="Usuń">×</button></div></div>`).join("")}</div>`:`<div class="empty">Pierwszy ząb, pierwszy krok, pierwsze słowo…</div>`}</section>`;
  }
  function monthAgeLabel(month){if(month===0)return "0 mies.";if(month<12)return `${month} ${month===1?"miesiąc":month<5?"miesiące":"miesięcy"}`;const years=Math.floor(month/12),months=month%12;return `${years} ${years===1?"rok":years<5?"lata":"lat"}${months?` i ${months} mies.`:""}`}
  function kgLabel(value){return Number(value).toLocaleString("pl-PL",{minimumFractionDigits:1,maximumFractionDigits:1})}
  function whoWeightDescription(sex,month){
    const point=window.WHO_WEIGHT_FOR_AGE?.[sex]?.[month];
    if(!point)return "Brak danych dla wybranego wieku.";
    return `Mediana: ${kgLabel(point.median)} kg. Zakres siatki od −2 SD do +2 SD: ${kgLabel(point.minus2)}–${kgLabel(point.plus2)} kg. To granice referencyjne WHO, a nie indywidualna norma ani zalecana waga.`;
  }
  function drawWhoWeightChart(sex,selectedMonth,measurements){
    const data=window.WHO_WEIGHT_FOR_AGE?.[sex];
    if(!Array.isArray(data)||data.length!==61)return `<div class="empty">Nie udało się załadować siatki WHO.</div>`;
    const w=340,h=205,left=34,right=8,top=10,bottom=25,plotW=w-left-right,plotH=h-top-bottom,maxKg=32;
    const x=m=>left+(m/60)*plotW,y=kg=>top+((maxKg-kg)/maxKg)*plotH;
    const upper=data.map(p=>`${x(p.month)},${y(p.plus2)}`).join(" "),lower=[...data].reverse().map(p=>`${x(p.month)},${y(p.minus2)}`).join(" ");
    const pathFor=key=>data.map((p,i)=>`${i?"L":"M"}${x(p.month)},${y(p[key])}`).join(" ");
    const monthLines=[0,6,12,24,36,48,60].map(m=>`<line x1="${x(m)}" y1="${top}" x2="${x(m)}" y2="${h-bottom}" stroke="var(--line)" stroke-width="1"/><text class="who-chart-label" x="${x(m)}" y="${h-5}" text-anchor="middle">${m}</text>`).join("");
    const weightLines=[0,10,20,30].map(kg=>`<line x1="${left}" y1="${y(kg)}" x2="${w-right}" y2="${y(kg)}" stroke="var(--line)" stroke-width="1"/><text class="who-chart-label" x="${left-5}" y="${y(kg)+3}" text-anchor="end">${kg}</text>`).join("");
    const birth=state.profile.birthDate;
    const dots=(measurements||[]).filter(e=>Number(e.weight)>0&&birth).map(e=>({e,month:ageMonthsPrecise(birth,e.measuredAt)})).filter(p=>p.month!==null&&p.month>=0&&p.month<=60).map(p=>`<circle class="who-chart-point" cx="${x(p.month)}" cy="${y(Number(p.e.weight))}" r="4"><title>${esc(localKeyFromDateTime(p.e.measuredAt))}: ${esc(decimalLabel(p.e.weight))} kg</title></circle>`).join("");
    return `<svg class="chart who-chart" viewBox="0 0 ${w} ${h}" role="img" aria-label="Siatka referencyjna WHO masy ciała od 0 do 60 miesięcy"><g>${monthLines}${weightLines}</g><polygon class="who-chart-band" points="${upper} ${lower}"/><path class="who-chart-line" d="${pathFor("minus2")}"/><path class="who-chart-median" d="${pathFor("median")}"/><path class="who-chart-line" d="${pathFor("plus2")}"/><line class="who-chart-cursor" x1="${x(selectedMonth)}" y1="${top}" x2="${x(selectedMonth)}" y2="${h-bottom}"/>${dots}<text class="who-chart-label" x="${w-right}" y="${h-5}" text-anchor="end">mies.</text><text class="who-chart-label" x="${left-5}" y="${top+2}" text-anchor="end">kg</text></svg>`;
  }
  function foodGuidance(month){
    let age,frequency,foods,portion;
    if(month<6){
      age="0–5 mies.";frequency="Karmienia mlekiem reagujące na sygnały dziecka — nie ma jednej obowiązkowej liczby ani objętości dla wszystkich.";
      foods="Mleko mamy lub odpowiednia mieszanka pozostają podstawą. Pokarmy uzupełniające zwykle wprowadza się około 6. miesiąca, gdy dziecko jest gotowe; wcześniej tylko po zaleceniu specjalisty.";
      portion="Nie dotyczy pokarmów stałych. Nie wyliczaj ilości mleka na podstawie tej aplikacji.";
    }else if(month<=8){
      age="6–8 mies.";frequency="Około 2–3 posiłków uzupełniających dziennie; nadal mleko mamy lub mieszanka.";
      foods="Zacznij od miękkich, rozgniecionych potraw i stopniowo zwiększaj różnorodność. Proponuj produkty bogate w żelazo (np. mięso, jajko lub strączki w bezpiecznej postaci), warzywa, owoce i zboża.";
      portion="Na początku można zaoferować 2–3 łyżki stołowe (około 30–45 ml), stopniowo zwiększając do około ½ kubka 250 ml (około 125 ml), jeśli dziecko chce.";
    }else if(month<=11){
      age="9–11 mies.";frequency="Około 3–4 posiłków uzupełniających dziennie; 1–2 małe przekąski mogą pasować do apetytu.";
      foods="Kontynuuj mleko. Zwiększaj różnorodność, gęstość i grudkowatość potraw; proponuj miękkie kawałki dopasowane do umiejętności dziecka.";
      portion="Około ½ kubka 250 ml (około 125 ml) to przykładowa ilość do zaoferowania przy posiłku — dziecko może zjeść mniej albo poprosić o więcej.";
    }else if(month<=23){
      age="12–23 mies.";frequency="Około 3–4 posiłków dziennie; 1–2 przekąski można proponować zależnie od apetytu. Karmienie piersią może być kontynuowane.";
      foods="Proponuj różnorodne potrawy rodzinne w bezpiecznej konsystencji, m.in. produkty bogate w żelazo, warzywa, owoce i zboża.";
      portion="Około ¾–1 kubka 250 ml (około 190–250 ml) to przykładowa ilość do zaoferowania, nie wymóg do zjedzenia.";
    }else{
      age="2–5 lat";frequency="Regularne posiłki rodzinne i przekąski zależnie od apetytu; nie ma jednej liczby właściwej dla każdego dziecka.";
      foods="Różnorodne potrawy rodzinne, bezpiecznie przygotowane i dopasowane do umiejętności dziecka.";
      portion="Zacznij od małej porcji odpowiedniej dla dziecka i pozwól poprosić o dokładkę. Nie ma jednej objętości odpowiedniej dla wszystkich.";
    }
    return `<div class="guide-step"><span class="guide-number">${age}</span><div><strong>${frequency}</strong><p>${foods}</p><p><strong>Ilość do zaoferowania (orientacyjnie):</strong> ${portion}</p></div></div><div class="notice" style="margin-top:12px"><strong>To przykład, nie norma</strong>Podane objętości opisują ilość, którą można zaoferować, a nie wymaganą ilość do zjedzenia. Apetyt zmienia się między dziećmi i posiłkami. Nie karm na siłę; obserwuj sygnały głodu i sytości. Karmienia mlekiem nie wliczają się do tych objętości.</div>`;
  }
  function drawChart(entries,metric){const key=metric==="weight"?"weight":"height",unit=metric==="weight"?"kg":"cm",points=entries.filter(e=>Number(e[key])>0).slice(-12);if(!points.length)return `<div class="empty">Dodaj pomiar, aby zobaczyć wykres.<br>Brak danych nie jest interpretowany.</div>`;
    const vals=points.map(e=>Number(e[key])),lo=Math.min(...vals),hi=Math.max(...vals),pad=(hi-lo||Math.max(1,hi*.08))*.2,min=lo-pad,max=hi+pad,w=330,h=155;
    const coords=points.map((e,i)=>({x:points.length===1?w/2:12+i*(w-24)/(points.length-1),y:12+(max-Number(e[key]))/(max-min)*(h-35),e}));
    return `<svg class="chart" viewBox="0 0 ${w} ${h+30}" role="img" aria-label="Wykres ${metric==="weight"?"wagi":"wzrostu"} od ${esc(localKeyFromDateTime(points[0].measuredAt))} do ${esc(localKeyFromDateTime(points.at(-1).measuredAt))}"><line x1="8" y1="${h-7}" x2="${w-8}" y2="${h-7}" stroke="#e9e7df"/><polyline class="chart-line" points="${coords.map(p=>`${p.x},${p.y}`).join(" ")}"/>${coords.map(p=>`<circle class="chart-dot" cx="${p.x}" cy="${p.y}" r="5"><title>${esc(localKeyFromDateTime(p.e.measuredAt))}: ${esc(decimalLabel(p.e[key]))} ${unit}</title></circle><text class="chart-label" x="${p.x}" y="${h+10}" text-anchor="middle">${new Intl.DateTimeFormat("pl-PL",{day:"numeric",month:"short"}).format(new Date(p.e.measuredAt))}</text>`).join("")}<text class="chart-label" x="8" y="12">${decimalLabel(Math.max(...vals))} ${unit}</text><text class="chart-label" x="8" y="${h-12}">${decimalLabel(Math.min(...vals))} ${unit}</text></svg><div class="muted" style="font-size:11px;text-align:center">Zakres danych: ${esc(localKeyFromDateTime(points[0].measuredAt))} — ${esc(localKeyFromDateTime(points.at(-1).measuredAt))} · ${points.length} pomiarów</div>`;
  }
  function renderGuide(){return `${header("WIEDZA","Rozszerzanie diety","Praktyczny przewodnik krok po kroku — bez jednego „jedynego” sposobu.")}<div class="notice"><strong>Informacja ogólna, nie porada medyczna</strong>Aplikacja nie zastępuje pediatry ani indywidualnej konsultacji. Nie określa porcji mleka, wody ani jadłospisu konkretnego dziecka. Wcześniactwo, trudności rozwojowe, alergia lub problemy z karmieniem wymagają omówienia planu ze specjalistą.</div><section class="card">
    <div class="guide-step"><span class="guide-number">1</span><div><strong>Najpierw gotowość dziecka</strong><p>WHO wskazuje rozpoczęcie pokarmów uzupełniających około 6. miesiąca. Warto obserwować kilka umiejętności razem: dziecko kontroluje głowę i szyję, siedzi samodzielnie lub z podparciem, otwiera usta na jedzenie, przenosi pokarm językiem i połyka go, a nie tylko wypycha. Sam wiek, zainteresowanie jedzeniem lub podwojenie masy urodzeniowej nie wystarczają do oceny gotowości. Dla wcześniaka albo dziecka z trudnościami ustal termin indywidualnie.</p></div></div>
    <div class="guide-step"><span class="guide-number">2</span><div><strong>Wybierz wygodny sposób karmienia</strong><p>Można karmić łyżeczką, podawać dziecku miękkie kawałki do samodzielnego chwytania albo łączyć metody. Nie promujemy jednej metody jako obowiązkowej. Zacznij w spokojnym momencie, gdy dziecko jest przytomne i siedzi stabilnie. Dorosły proponuje jedzenie i dba o bezpieczeństwo; dziecko może decydować, czy je i ile. Nie wkładaj jedzenia na siłę ani nie odwracaj uwagi, by nakłonić do jedzenia.</p></div></div>
    <div class="guide-step"><span class="guide-number">3</span><div><strong>Od gładkiego do grudek i miękkich kawałków</strong><p>Na początku gładkie, miękkie lub rozgniecione pokarmy mogą być łatwiejsze. Wraz z umiejętnościami stopniowo zwiększaj różnorodność i konsystencję — od puree do rozgniecionych potraw i miękkich kawałków. Dopasuj kształt i teksturę do tego, jak dziecko radzi sobie z jedzeniem. Nie trzymaj się jednej konsystencji dłużej, niż wymaga tego rozwój dziecka; w razie trudności poradź się specjalisty.</p></div></div>
    <div class="guide-step"><span class="guide-number">4</span><div><strong>Stawiaj na różnorodność, nie sztywną kolejność</strong><p>Nie ma obowiązkowej kolejności typu „najpierw warzywo, potem owoc”. Stopniowo proponuj różne grupy i smaki, m.in. warzywa, owoce, zboża oraz produkty bogate w żelazo, w postaci bezpiecznej dla dziecka. Mleko matki lub mieszanka nadal stanowią ważny element żywienia w tym wieku. Nie wyliczaj porcji według tej aplikacji — indywidualne potrzeby omawia się z pediatrą.</p></div></div>
    <div class="guide-step"><span class="guide-number">5</span><div><strong>Pokarmy alergizujące: nie odkładaj ich bez powodu</strong><p>Po rozpoczęciu pokarmów uzupełniających typowe alergeny, np. dobrze ugotowane jajko, pszenicę czy gładkie masło orzechowe rozrzedzone w potrawie, można wprowadzać w bezpiecznej postaci i pod nadzorem dorosłego. Nie podawaj całych orzechów ani gęstej łyżki masła orzechowego. Przy ciężkim wyprysku, znanej alergii lub wcześniejszej reakcji skonsultuj sposób wprowadzenia z lekarzem. Nie wprowadzaj diety eliminacyjnej na własną rękę.</p></div></div>
    <div class="guide-step"><span class="guide-number">6</span><div><strong>Ogranicz ryzyko zadławienia</strong><p>Karm dziecko w pozycji siedzącej, spokojnie i pod stałym nadzorem — nie podczas chodzenia, leżenia ani jazdy w wózku lub samochodzie. Jedzenie ma być miękkie i przygotowane w rozmiarze oraz kształcie dopasowanym do umiejętności dziecka. Szczególnej ostrożności wymagają całe winogrona i pomidorki, twarde surowe kawałki (np. marchew), całe orzechy i nasiona, popcorn, twarde kawałki sera oraz okrągłe plasterki parówki. Gotuj twarde produkty do miękkości, usuwaj pestki i kości, a okrągłe produkty kroj i przygotowuj tak, by nie blokowały dróg oddechowych. Poznaj zasady pierwszej pomocy przy zadławieniu.</p></div></div>
    <div class="guide-step"><span class="guide-number">7</span><div><strong>Wiedz, czego unikać lub co ograniczać</strong><p>Nie podawaj miodu przed ukończeniem 12 miesięcy — wiąże się z ryzykiem botulizmu niemowlęcego. Nie dodawaj cukru ani soli; unikaj słodzonych napojów. Mleko krowie nie powinno zastępować mleka matki lub mieszanki jako główny napój przed 12. miesiącem — nie oznacza to automatycznego zakazu każdego produktu mlecznego. Unikaj żywności niepasteryzowanej; ryby dobieraj z uwzględnieniem lokalnych zaleceń dotyczących rtęci. Pytania o konkretne produkty skonsultuj z pediatrą.</p></div></div>
    <div class="guide-step"><span class="guide-number">8</span><div><strong>Higiena i spokojne tempo</strong><p>Myj ręce, używaj czystych naczyń, dokładnie gotuj produkty wymagające obróbki i bezpiecznie przechowuj resztki. Podawaj małe, bezpieczne kawałki, bez pośpiechu. Przy krztuszeniu, trudnościach z połykaniem lub obawach o reakcję alergiczną przerwij karmienie i uzyskaj poradę medyczną; nagłe objawy wymagają pilnej pomocy.</p></div></div>
    <div class="notice" style="margin-top:16px"><strong>Krótka lista przed posiłkiem</strong>Dziecko siedzi stabilnie · dorosły jest obok i patrzy · jedzenie jest miękkie i dopasowane do umiejętności · bez miodu, dodatku cukru i soli · nie ma presji na zjedzenie określonej ilości.</div>
    <p class="muted" style="font-size:11px;line-height:1.55;margin-top:18px">Treść i odnośniki sprawdzono 30 grudnia 2026 r. WHO 2023 jest głównym źródłem ogólnych zaleceń. WHO nie udostępnia tej karty po polsku, dlatego najpierw podajemy polskie omówienia NCEŻ PZH oparte na PTGHiPD 2021 i WHO 2023, a poniżej oryginalne dokumenty źródłowe po angielsku. To nie jest indywidualny jadłospis ani instrukcja leczenia.</p>
    <h3 style="font:700 15px Manrope">Polskie źródła i omówienia</h3>
    <p style="font-size:12px;line-height:1.6"><a class="source-link" href="https://ncez.pzh.gov.pl/dzieci-i-mlodziez/rozszerzanie-diety-niemowlat-co-warto-o-nim-wiedziec/" target="_blank" rel="noopener">NCEŻ PZH. Rozszerzanie diety niemowląt – co warto o nim wiedzieć (14.07.2026).</a> Aktualne polskie omówienie gotowości, alergenów, konsystencji, produktów niezalecanych i orientacyjnych porcji; uwzględnia PTGHiPD 2021 i WHO 2023. Sprawdzono 30.12.2026.</p>
    <p style="font-size:12px;line-height:1.6"><a class="source-link" href="https://ncez.pzh.gov.pl/dzieci-i-mlodziez/zywienie-zdrowych-niemowlat-zaktualizowane-wytyczne/" target="_blank" rel="noopener">NCEŻ PZH. Żywienie zdrowych niemowląt – zaktualizowane wytyczne (15.12.2021).</a> Polskie omówienie stanowiska PTGHiPD 2021: karmienie piersią, kolejność i dobór pokarmów. Sprawdzono 30.12.2026.</p>
    <p style="font-size:12px;line-height:1.6"><a class="source-link" href="https://ncez.pzh.gov.pl/dzieci-i-mlodziez/rozszerzanie-diety-zdrowego-niemowlecia-a-alergie-pokarmowe/" target="_blank" rel="noopener">NCEŻ PZH. Rozszerzanie diety zdrowego niemowlęcia a alergie pokarmowe (27.08.2026).</a> Wprowadzanie alergenów i obserwacja reakcji; sprawdzono 30.12.2026.</p>
    <p style="font-size:12px;line-height:1.6"><a class="source-link" href="https://www.gov.pl/web/zdrowie/karmienie-piersia" target="_blank" rel="noopener">Ministerstwo Zdrowia. Karmienie piersią (gov.pl).</a> Polskie materiały o karmieniu piersią; sprawdzono 30.12.2026.</p>
    <h3 style="font:700 15px Manrope;margin-top:16px">Dokumenty źródłowe (po angielsku)</h3>
    <p style="font-size:12px;line-height:1.6"><a class="source-link" href="https://www.who.int/publications/i/item/9789240081864" target="_blank" rel="noopener">WHO. Guideline for complementary feeding of infants and young children 6–23 months of age (2023).</a> Główna wytyczna; sprawdzono 29.12.2026.</p>
    <p style="font-size:12px;line-height:1.6"><a class="source-link" href="https://www.who.int/news-room/fact-sheets/detail/infant-and-young-child-feeding" target="_blank" rel="noopener">WHO. Infant and young child feeding (karta informacyjna, 4.08.2026).</a> Sprawdzono 29.12.2026.</p>
    <p style="font-size:12px;line-height:1.6"><a class="source-link" href="https://www.cdc.gov/infant-toddler-nutrition/foods-and-drinks/when-what-and-how-to-introduce-solid-foods.html" target="_blank" rel="noopener">CDC. When, What, and How to Introduce Solid Foods (14.04.2026).</a> Gotowość, stopniowanie konsystencji i przygotowanie; sprawdzono 29.12.2026.</p>
    <p style="font-size:12px;line-height:1.6"><a class="source-link" href="https://www.cdc.gov/infant-toddler-nutrition/foods-and-drinks/choking-hazards.html" target="_blank" rel="noopener">CDC. Choking Hazards (11.03.2026).</a> Przygotowanie, pozycja i nadzór; sprawdzono 29.12.2026.</p>
    <p style="font-size:12px;line-height:1.6"><a class="source-link" href="https://www.cdc.gov/infant-toddler-nutrition/foods-and-drinks/foods-and-drinks-to-avoid-or-limit.html" target="_blank" rel="noopener">CDC. Foods and Drinks to Avoid or Limit (aktualizacja 11.12.2026).</a> Miód, cukier, sól, mleko i produkty niepasteryzowane; sprawdzono 29.12.2026.</p>
    <p style="font-size:12px;line-height:1.6"><a class="source-link" href="https://doi.org/10.1097/MPG.0000000000001454" target="_blank" rel="noopener">Fewtrell M. i wsp. Complementary Feeding: stanowisko ESPGHAN. JPGN. 2017;64(1):119–132. DOI: 10.1097/MPG.0000000000001454.</a> Starsze stanowisko europejskie; metadane i abstrakt sprawdzono przez Crossref 29.12.2026. Nie traktujemy go jako nowszego od WHO 2023.</p>
    <p class="muted" style="font-size:11px">Przedstawione informacje o karmieniu i bezpieczeństwie są ogólne. Lokalne zalecenia i indywidualne potrzeby dziecka mogą się różnić — skonsultuj je z pediatrą lub dietetykiem dziecięcym.</p>
    </section>`}
  const DAY_MS=86400000;
  function agoLabel(at){const ms=Math.max(0,Date.now()-at);return ms<60000?"przed chwilą":BabyCore.formatDuration(ms).replace(/^0 godz\. /,"")}
  function sinceRows(){
    const info=BabyCore.sinceInfo(state.entries,state.timer),names={nap:"drzemka trwa",night:"śpi",awake:"nie śpi"};
    return [{key:"feed",label:"od karmienia",at:info.feed},{key:"sleep",label:info.sleep?names[info.sleep.state]:"od snu",at:info.sleep?.at??null}];
  }
  // A night nobody ended would otherwise count the whole next day as sleep.
  function isStale(night){return Boolean(night)&&!night.end&&Date.now()-Date.parse(night.start)>14*3600000}
  function renderStaleNight(){const n=openNightEntry();return isStale(n)?`<div class="notice" style="margin:12px 0"><strong>Noc nie ma zakończenia</strong>Rozpoczęta: ${esc(dateTimeLabel(n.start))}. <button class="text-button" data-action="night-end" data-id="${esc(n.id)}">Podaj godzinę końca</button></div>`:""}
  function nightEndForm(night){
    const start=Date.parse(night.start),last=Math.max(start,...(night.events||[]).map(x=>Date.parse(x.at))),[h,m]=(state.profile.nightMorning||"08:00").split(":").map(Number),guess=new Date(start);
    guess.setHours(h,m,0,0);if(guess.getTime()<=start)guess.setDate(guess.getDate()+1);
    const end=Math.min(Date.now(),Math.max(guess.getTime(),last+60000));
    formModal("Kiedy skończyła się noc?",`<p class="muted full" style="grid-column:1/-1;margin:0;font-size:13px">Początek: ${esc(dateTimeLabel(night.start))}. Sprawdź godzinę przed zapisaniem.</p>`+field("Koniec snu","end","datetime-local",toLocalInput(end),{required:true}),v=>{
      const live=state.entries.find(x=>x.id===night.id),at=Date.parse(iso(v.end));
      if(!live)throw Error("Ten sen został usunięty na drugim telefonie.");
      if(at<=start)throw Error("Koniec snu musi być po jego początku.");if(at>Date.now()+60000)throw Error("Koniec snu nie może być w przyszłości.");
      if((live.events||[]).some(x=>Date.parse(x.at)>at))throw Error("Koniec snu nie może być wcześniej niż zapisane pobudki i karmienia.");
      replace({...live,end:new Date(at).toISOString()});notify("Zakończono zapis snu nocnego.");
    });
  }
  function clockLabel(minute){return `${Math.floor(minute/60)}:${String(Math.round(minute%60)).padStart(2,"0")}`}
  function shortDay(key){return new Intl.DateTimeFormat("pl-PL",{day:"numeric",month:"numeric"}).format(new Date(`${key}T12:00:00`))}
  function rhythmChart(rows){
    const w=340,left=34,right=6,plot=w-left-right,row=rows.length<=14?14:rows.length<=31?8:rows.length<=92?4:2.5,top=4,h=top+rows.length*row+18,x=m=>left+m/1440*plot,every=Math.ceil(rows.length/8);
    const grid=[0,6,12,18,24].map(t=>`<line x1="${x(t*60)}" y1="${top}" x2="${x(t*60)}" y2="${h-16}" stroke="var(--line)"/><text class="chart-label" x="${x(t*60)}" y="${h-3}" text-anchor="middle">${t}:00</text>`).join("");
    const body=rows.map((r,i)=>{const y=top+i*row,bar=Math.max(1.5,row-2);return `<g data-stat-day="${r.key}"><rect x="${left}" y="${y}" width="${plot}" height="${row}" fill="${r.key===statsDay?"var(--mint)":"transparent"}"/>${r.sleep.map(s=>`<rect x="${x(s.from)}" y="${y+1}" width="${Math.max(.8,x(s.to)-x(s.from))}" height="${bar}" rx="${Math.min(3,bar/2)}" class="stat-${s.type}"/>`).join("")}${r.feeds.map(m=>`<circle cx="${x(m)}" cy="${y+row/2}" r="${Math.max(1.1,Math.min(3,row/3.4))}" class="stat-feed"/>`).join("")}${i%every===0?`<text class="chart-label" x="${left-4}" y="${y+row/2+3}" text-anchor="end">${shortDay(r.key)}</text>`:""}</g>`}).join("");
    return `<svg class="chart stat-chart" viewBox="0 0 ${w} ${h}" role="img" aria-label="Sen i karmienia w ciągu doby, ${rows.length} dni">${grid}${body}</svg>`;
  }
  function barChart(rows,parts,unit,label,average){
    const list=[...rows].reverse(),w=340,h=150,left=30,right=6,top=10,bottom=20,plot=w-left-right,totals=list.map(r=>parts.reduce((sum,p)=>sum+p.value(r),0)),max=Math.max(...totals,average||0);
    if(!max)return `<div class="empty">Brak zapisów w tym okresie.</div>`;
    const step=plot/list.length,y=v=>top+(1-v/max)*(h-top-bottom),every=Math.ceil(list.length/7);
    return `<svg class="chart stat-chart" viewBox="0 0 ${w} ${h}" role="img" aria-label="${label}"><line x1="${left}" y1="${y(0)}" x2="${w-right}" y2="${y(0)}" stroke="var(--line)"/><text class="chart-label" x="${left-4}" y="${top+4}" text-anchor="end">${unit(max)}</text>${list.map((r,i)=>{let base=0;const x=left+i*step,width=Math.max(1,step*.72);return `<g data-stat-day="${r.key}"><rect x="${x}" y="${top}" width="${step}" height="${h-top-bottom}" fill="${r.key===statsDay?"var(--mint)":"transparent"}"/>${parts.map(p=>{const v=p.value(r),from=base;base+=v;return v?`<rect x="${x+(step-width)/2}" y="${y(base)}" width="${width}" height="${Math.max(.8,y(from)-y(base))}" class="${p.css}"/>`:""}).join("")}${(list.length-1-i)%every===0?`<text class="chart-label" x="${x+step/2}" y="${h-5}" text-anchor="middle">${shortDay(r.key)}</text>`:""}</g>`}).join("")}${average?`<line x1="${left}" y1="${y(average)}" x2="${w-right}" y2="${y(average)}" class="stat-average"/>`:""}</svg>`;
  }
  function renderRhythm(){
    const rows=OliStats.totals(state.entries,statsDays),average=OliStats.averages(rows),pattern=OliStats.patterns(state.entries,statsDays),known=rows.some(r=>!r.empty);
    if(!rows.some(r=>r.key===statsDay))statsDay=rows[0].key;
    const index=rows.findIndex(r=>r.key===statsDay),day=rows[index],hours=ms=>ms===null?"—":BabyCore.formatDuration(ms),round=(v,d=1)=>v===null?"—":v.toLocaleString("pl-PL",{maximumFractionDigits:d}),cell=(value,label)=>`<div class="summary-cell"><strong>${value}</strong><span>${label}</span></div>`;
    const facts=[pattern.feedGapMs!==null&&`Zwykle ${hours(pattern.feedGapMs)} między karmieniami.`,pattern.napHours.length&&`Drzemki najczęściej zaczynają się około ${pattern.napHours.map(g=>clockLabel(g.minute)).join(", ")}.`,pattern.bedtime!==null&&`Noc zwykle zaczyna się około ${clockLabel(pattern.bedtime)}, a kończy około ${clockLabel(pattern.wakeTime)}.`].filter(Boolean);
    return `${header("RYTM","Dni i wykresy","Podsumowania z Waszych wpisów.")}
      <section class="card"><div class="date-row" style="margin:0 0 12px"><div class="date-controls"><button data-action="stat-prev" aria-label="Poprzedni dzień" ${index===rows.length-1?"disabled":""}>‹</button><span class="date-label">${esc(dateLabel(day.key))}</span><button data-action="stat-next" aria-label="Następny dzień" ${index===0?"disabled":""}>›</button></div></div>
        <div class="stat-cells">${cell(day.bottles?`${day.bottles} · ${day.bottleMl} ml`:"—","butelki")}${cell(day.solids||"—","posiłki stałe")}${cell(day.nightFeeds||"—","karmienia nocne")}${cell(day.naps?`${day.naps} · ${hours(day.napMs)}`:"—","drzemki")}${cell(day.nights?hours(day.nightMs):"—",`sen nocny${day.nights?` · pobudki: ${day.wakes}`:""}`)}${cell(day.sleepKnown?hours(day.sleepMs):"—","sen razem")}${cell(day.water?`${day.water}${day.waterMl?` · ${day.waterMl} ml`:""}`:"—","woda")}${cell(day.poop||"—","wypróżnienia")}</div></section>
      <div class="section-title"><h2>Wykresy</h2><span class="chip">${statsDays} dni</span></div>
      <div class="stat-range">${[7,14,30,90].map(d=>`<button class="secondary small-button ${d===statsDays?"active":""}" data-stat-days="${d}" aria-pressed="${d===statsDays}">${d} dni</button>`).join("")}<label>Inny okres<input id="stats-days" type="number" inputmode="numeric" min="2" max="180" value="${statsDays}"></label></div>
      ${known?`<section class="card"><h3>Rytm doby</h3>${rhythmChart(OliStats.rhythm(state.entries,statsDays))}<div class="who-legend"><span><i class="stat-key-night"></i>sen nocny</span><span><i class="stat-key-nap"></i>drzemka</span><span><i class="stat-key-feed"></i>karmienie</span></div></section>
      <section class="card"><h3>Sen</h3>${barChart(rows,[{value:r=>r.nightMs/3600000,css:"stat-night"},{value:r=>r.napMs/3600000,css:"stat-nap"}],v=>`${Math.round(v)} h`,"Sen w kolejnych dniach w godzinach")}<p class="muted">Średnio: noc ${hours(average.nightMs)}, drzemki ${hours(average.napMs)}, pobudki ${round(average.wakes)}.</p></section>
      <section class="card"><h3>Mleko z butelki</h3>${barChart(rows,[{value:r=>r.bottleMl,css:"stat-night"}],v=>`${Math.round(v)}`,"Mleko z butelki w kolejnych dniach w mililitrach",average.bottleMl)}<p class="muted">Średnio ${round(average.bottleMl,0)} ml dziennie i ${round(average.feeds)} karmień.</p></section>
      <section class="card"><h3>Zwykłe pory</h3>${facts.length?facts.map(f=>`<p>${esc(f)}</p>`).join(""):`<p>Potrzeba przynajmniej kilku dni wpisów, aby zauważyć powtarzające się pory.</p>`}<p class="muted">To opis Waszych zapisów, a nie zalecenie. Średnie pomijają dzisiejszy dzień i dni bez danego wpisu. Drzemki i noce liczą się do dnia, w którym się skończyły.</p></section>`:`<section class="card"><div class="empty">Brak zapisów w tym okresie. Wykresy pojawią się po pierwszych wpisach.</div></section>`}`;
  }
  // ---- Voice and text entry ----
  function resolveCommand(item){
    const night=openNightEntry(),sleeping=night&&BabyCore.nightSleepSegments(night).active,lull=lullabyState(),torch=torchState();
    const event=(type,label)=>({label,run:at=>{const live=openNightEntry();if(at<Date.parse(live.start))throw Error("Ta godzina jest wcześniejsza niż początek nocy.");live.events=[...(live.events||[]),{type,at:new Date(at).toISOString()}]}});
    switch(item.command){
      case "asleep":return night?sleeping?{error:"Dziecko jest już oznaczone jako śpiące."}:event("resleep","Ponowne zaśnięcie"):state.timer?{error:"Stoper drzemki już działa."}:{label:"Początek drzemki",run:at=>{state.timer={startedAt:new Date(at).toISOString(),segmentStarted:at,accumulated:0,running:true}}};
      case "woke":return state.timer?{label:"Koniec drzemki",run:finishNap}:night?sleeping?event("wake","Pobudka"):{error:"Pobudka jest już zapisana."}:{error:"Nie ma rozpoczętej drzemki ani nocy."};
      case "night-start":return night?{error:"Noc jest już rozpoczęta."}:{label:"Początek nocy",run:startNight};
      case "night-end":return !night?{error:"Nie ma rozpoczętej nocy."}:isStale(night)&&!item.time?{error:"Podaj godzinę, np. „koniec nocy o 7”."}:{label:"Koniec nocy",run:at=>{if(at<=Date.parse(night.start)||(night.events||[]).some(x=>Date.parse(x.at)>at))throw Error("Koniec nocy musi być po jej początku i zapisanych pobudkach.");replace({...openNightEntry(),end:new Date(at).toISOString()})}};
      case "night-feed":return night?event("feed","Karmienie nocne"):{error:"Podaj ilość, np. „karmienie 120”."};
      case "night-mode":return {label:"Otwórz tryb nocny",run:()=>setNight(true)};
      case "lullaby-on":case "lullaby-off":return !lull?.name?{error:"Najpierw wybierz kołysankę w zakładce Połącz."}:{label:item.command==="lullaby-on"?"Włącz kołysankę":"Zatrzymaj kołysankę",run:()=>item.command==="lullaby-on"?window.OliLifeLullaby.play():window.OliLifeLullaby.stop()};
      case "torch-on":case "torch-off":return !torch?.available?{error:"Latarka jest niedostępna."}:{label:item.command==="torch-on"?"Włącz latarkę":"Wyłącz latarkę",run:()=>window.OliLifeTorch.setOn(item.command==="torch-on")};
    }
    return {error:"Nie znam tego polecenia."};
  }
  function describeVoice(item){
    if(item.type==="error")return {error:item.message};
    if(item.type==="command"){const c=resolveCommand(item);return c.error?c:{text:`${c.label}${item.time?` · ${dateTimeLabel(item.time)}`:""}`}}
    const e=item.entry;return {html:`<strong>${kindName(e)}</strong> · ${entryDescription(e)}${e.kind==="nap"?"":` · ${esc(dateTimeLabel(e.time||e.measuredAt))}`}`};
  }
  function voicePreview(){
    const input=$("#voice-text"),box=$("#voice-preview");if(!input||!box)return;
    const items=OliVoice.parse(input.value),lines=items.map(describeVoice);
    box.innerHTML=lines.length?lines.map(l=>`<p class="${l.error?"voice-error":""}">${l.html||esc(l.text||l.error)}</p>`).join(""):`<p class="muted">Tu zobaczysz, co zostanie zapisane.</p>`;
    $("#voice-save").disabled=!lines.length||lines.some(l=>l.error);
  }
  function openVoice(text="",listen=false){
    if($("#voice-form")){if(text)$("#voice-text").value=text}
    else modal("Powiedz lub wpisz",`<form id="voice-form"><div class="field"><label for="voice-text">Co się wydarzyło?</label><textarea id="voice-text" rows="2" autocomplete="off" placeholder="np. butelka 120 o 14:20">${esc(text)}</textarea></div><button class="secondary" type="button" data-action="voice-listen">Mów</button><div id="voice-preview" aria-live="polite"></div><div class="modal-actions"><button class="secondary" type="button" data-close-modal>Anuluj</button><button class="primary" id="voice-save" type="submit">Zapisz</button></div></form><p class="muted" style="font-size:12px;line-height:1.55">Działa też: „woda 50”, „kupa miękka”, „temperatura 37,5”, „lek ibuprofen 2,5 ml”, „drzemka od 10 do 11:30”, „zasnęła”, „obudziła się”, „włącz kołysankę”. Mowę zamienia na tekst usługa telefonu lub przeglądarki. Podczas rozmowy WhatsApp mikrofon może być zajęty.</p>`);
    voicePreview();if(listen)listenVoice();
  }
  function listenVoice(){
    if(window.OliLifeDevice?.listen){window.OliLifeDevice.listen();return}
    const Recognition=window.SpeechRecognition||window.webkitSpeechRecognition;if(!Recognition){notify("Ta przeglądarka nie rozpoznaje mowy. Możesz wpisać tekst.");$("#voice-text")?.focus();return}
    const recognition=new Recognition();recognition.lang="pl-PL";recognition.onresult=ev=>openVoice(ev.results[0][0].transcript);recognition.onerror=()=>notify("Nie udało się rozpoznać mowy.");recognition.start();notify("Słucham…");
  }
  function saveVoice(){
    const items=OliVoice.parse($("#voice-text").value),before=JSON.stringify({entries:state.entries,timer:state.timer});if(!items.length)return;
    try{
      for(const item of items){
        if(item.type==="error")throw Error(item.message);
        if(item.type==="command"){const c=resolveCommand(item);if(c.error)throw Error(c.error);c.run(item.time||Date.now());continue}
        const e={...item.entry,id:uid()};
        if(e.kind==="medicine"){e.by=state.settings.parentName||"";confirmMedicine(e.name)}
        state.entries.push(e);
      }
    }catch(error){Object.assign(state,JSON.parse(before));notify(error.message);return}
    $("#modal-root").innerHTML="";persistRender();notify(items.length>1?"Zapisano wpisy.":"Gotowe.");
  }
  function confirmMedicine(name){
    const earlier=medicinesSince(DAY_MS).find(x=>x.name.trim().toLowerCase()===name.toLowerCase());
    if(earlier&&!confirm(`${earlier.name}: podano już ${dateTimeLabel(earlier.time)}${earlier.by?` (${earlier.by})`:""}. Zapisać kolejne podanie?`))throw Error("Nie zapisano.");
  }
  function startNight(at=Date.now()){const start=new Date(at).toISOString();state.entries.push({id:uid(),kind:"night",start,windowStart:windowStartFor(start),end:null,events:[]})}
  function finishNap(at=Date.now()){
    const t=state.timer,start=Date.parse(t.startedAt);if(at<=start)throw Error("Koniec drzemki musi być po jej początku.");
    const elapsed=Math.max(0,t.accumulated+(t.running?at-t.segmentStarted:0)),napId=`nap-${start}`;
    // The id comes from the start time, so finishing on both phones still gives one nap.
    state.entries=state.entries.filter(x=>x.id!==napId);state.entries.push({id:napId,kind:"nap",start:t.startedAt,end:new Date(at).toISOString(),durationMs:elapsed,note:""});state.timer=null;
  }
  // Widget, tiles and icon shortcuts open one of these screens.
  function takeDeviceAction(){
    const device=window.OliLifeDevice;if(!device?.takeAction||$(".bottom-nav").hidden)return;
    const action=device.takeAction(),speech=device.takeSpeech();
    if(action==="bottle"){changeTab("today");selectedDate=todayKey();render();actionForm("bottle")}else if(action==="night")setNight(true);else if(action==="voice")openVoice("",true);
    if(speech)openVoice(speech);
  }
  function checkNewDay(){const today=todayKey();if(today===lastToday)return;if(selectedDate===lastToday)selectedDate=today;if(statsDay===lastToday)statsDay=today;lastToday=today;softRender()}
  async function openMembers(){
    try{
      const members=await window.OliCloud.listMembers(),me=window.OliCloud.getStatus().user?.uid;
      modal("Członkowie rodziny",`<div class="entry-list">${members.map(m=>`<div class="entry"><div class="entry-text"><strong>${m.uid===me?"Ty":"Drugi rodzic"}${m.role==="owner"?" · założyciel":""}</strong><small>${m.joinedAt?`od ${esc(new Intl.DateTimeFormat("pl-PL",{dateStyle:"long"}).format(m.joinedAt))}`:""}</small></div>${m.uid!==me?`<button class="danger small-button" data-remove-member="${esc(m.uid)}">Usuń</button>`:""}</div>`).join("")}</div><p class="muted" style="font-size:12px;line-height:1.55">Usunięte konto traci dostęp do wspólnego dziennika, ale dane zapisane wcześniej na jego telefonie mogą tam zostać. Jeśli zgubisz własny telefon, zmień hasło przez „Nie pamiętam hasła” na ekranie logowania.</p>`);
    }catch(error){notify(error.message)}
  }
  function homeState(){try{return JSON.parse(window.OliLifeHome.getState())}catch{return null}}
  // Shows a reading only while it is current; an old number must not look like the present one.
  function roomReading(s=homeState()){
    if(!s?.entity)return null;
    const fresh=s.value!==""&&Date.now()-s.fetchedAt<5*60000,old=fresh&&s.reportedAt>0&&Date.now()-s.reportedAt>3*3600000;
    return {label:s.label||"pokój",text:fresh?`${Number(s.value).toLocaleString("pl-PL",{maximumFractionDigits:1})} ${s.unit}`:"—",note:old?`Czujnik nie przysłał nowego odczytu od ${agoLabel(s.reportedAt)}.`:fresh?"":s.error||"Odczytuję temperaturę…"};
  }
  function renderRoom(){const r=roomReading();return r?`<div class="summary-cell" style="margin-top:10px"><strong id="room-value">${esc(r.text)}</strong><span>${esc(r.label)}<span id="room-note">${r.note?` · ${esc(r.note)}`:""}</span></span></div>`:""}
  function refreshHome(){
    const bridge=window.OliLifeHome;if(!bridge)return;
    if(!document.hidden&&(nightOpen||tab==="today")&&Date.now()-homeAsked>60000){homeAsked=Date.now();bridge.refresh()}
    const s=homeState(),value=$("#room-value"),r=roomReading(s);
    if(value&&r){const note=r.note?` · ${r.note}`:"";if(value.textContent!==r.text)value.textContent=r.text;if($("#room-note").textContent!==note)$("#room-note").textContent=note}
    const key=JSON.stringify([s?.entity,s?.busy,s?.error,s?.sensors?.length]);if(key!==homeKey){homeKey=key;if(tab==="settings")softRender()}
  }
  function renderHome(){
    const head=`<div class="settings-item"><h3>Temperatura w pokoju</h3>`,s=homeState();
    if(!window.OliLifeHome||!s)return `${head}<p>Odczyt z Home Assistant działa w aplikacji OliLife na Androida (wersja 1.2.9 lub nowsza).</p></div>`;
    const error=s.error?`<div class="notice" style="margin-top:10px" role="status">${esc(s.error)}</div>`:"";
    if(s.sensors.length){
      const guess=s.sensors.find(x=>/sypialn|dzieci/i.test(`${x.name} ${x.id}`))?.id;
      return `${head}<p>Połączono. Wybierz czujnik.</p><div class="field"><label for="home-sensor">Czujnik</label><select id="home-sensor">${s.sensors.map(x=>`<option value="${esc(x.id)}" ${x.id===guess?"selected":""}>${esc(x.name)} (${esc(x.state)})</option>`).join("")}</select></div><div class="field"><label for="home-label">Nazwa w OliLife</label><input id="home-label" type="text" maxlength="30" value="${guess&&/sypialn/i.test(guess)?"sypialnia":"pokój"}"></div><button class="primary small-button" data-action="home-choose">Zapisz czujnik</button>${error}</div>`;
    }
    if(s.entity){const r=roomReading(s);return `${head}<p>${esc(r.label)}: <strong>${esc(r.text)}</strong>${r.note?` · ${esc(r.note)}`:""}</p><div class="button-row"><button class="secondary small-button" data-action="home-change" ${s.busy?"disabled":""}>Zmień czujnik</button><button class="secondary small-button" data-action="home-disconnect">Odłącz</button></div></div>`}
    return `${head}<p>Pokaże temperaturę z Home Assistant na ekranie „Dziś” i w trybie nocnym. Działa, gdy telefon ma połączenie z Home Assistant, zwykle w domowym Wi‑Fi.</p><form id="home-form"><div class="field"><label for="home-url">Adres Home Assistant</label><input id="home-url" name="url" type="text" inputmode="url" autocapitalize="off" autocomplete="off" placeholder="http://192.168.1.10:8123" required value="${esc(s.url)}"></div><div class="field"><label for="home-token">Token dostępu</label><input id="home-token" name="token" type="password" autocomplete="off" ${s.hasToken?'placeholder="zapisany w telefonie"':"required"}></div><button class="primary small-button" type="submit" ${s.busy?"disabled":""}>${s.busy?"Łączę…":"Połącz"}</button></form><p style="margin-top:8px">Token zostaje tylko w tym telefonie.</p>${error}</div>`;
  }
  function renderSince(){return `<section class="card since-card"><div class="since-grid">${sinceRows().map(r=>`<div class="summary-cell"><strong data-since="${r.key}">${r.at===null?"—":agoLabel(r.at)}</strong><span>${r.label}</span></div>`).join("")}</div>${renderRoom()}<button class="primary night-open" data-action="night-mode">☾ Tryb nocny</button></section>`}
  function refreshSince(){
    if($("[data-since]"))for(const r of sinceRows()){const el=$(`[data-since="${r.key}"]`),text=r.at===null?"—":agoLabel(r.at);if(el&&el.textContent!==text)el.textContent=text}
    renderNight();
  }
  function reminders(){return state.entries.filter(e=>e.kind==="reminder").sort((a,b)=>Date.parse(a.time)-Date.parse(b.time))}
  function upcoming(){return reminders().filter(e=>!e.done&&Date.parse(e.time)>Date.now()-DAY_MS)}
  function renderReminder(e){return `<div class="entry"><span class="entry-symbol">📅</span><div class="entry-text"><strong>${esc(e.name)}</strong><small>${esc(dateTimeLabel(e.time))}${e.note?` · ${esc(e.note)}`:""}${e.done?" · odbyta":""}</small></div><div class="entry-actions">${e.done?"":`<button class="mini-action" data-action="reminder-done" data-id="${esc(e.id)}" aria-label="Oznacz jako odbytą">✓</button>`}<button class="mini-action" data-edit="${esc(e.id)}" aria-label="Edytuj wizytę">✎</button><button class="mini-action" data-delete="${esc(e.id)}" aria-label="Usuń wizytę">×</button></div></div>`}
  function renderUpcoming(){
    const list=upcoming().slice(0,2);
    return `<div class="section-title"><h2>Zdrowie i wizyty</h2><button class="text-button" data-tab-link="health">Otwórz</button></div>${list.length?`<section class="card"><div class="entry-list">${list.map(renderReminder).join("")}</div></section>`:""}`;
  }
  function medicinesSince(ms){return sorted(state.entries.filter(e=>e.kind==="medicine"&&Date.parse(e.time)>=Date.now()-ms&&Date.parse(e.time)<=Date.now()))}
  function lastMedicineLabel(){const e=medicinesSince(DAY_MS)[0];return e?`${esc(e.name)} o ${timeLabel(e.time)}`:"zapisz podanie"}
  function medicineList(){const list=medicinesSince(DAY_MS);return `<div class="notice field full"><strong>Podane w ostatnich 24 godzinach</strong>${list.length?list.map(e=>`${esc(dateTimeLabel(e.time))} — ${entryDescription(e)}`).join("<br>"):"Brak zapisów."}${cloudStatus.familyId&&!navigator.onLine?"<br><strong>Jesteś offline — może brakować wpisu drugiego rodzica.</strong>":""}</div>`}
  function renderHealth(){
    const recent=sorted(state.entries.filter(e=>["medicine","temperature"].includes(e.kind)&&Date.parse(e.time)>=Date.now()-7*DAY_MS)),done=reminders().filter(e=>!upcoming().includes(e)).reverse().slice(0,10),device=window.OliLifeDevice;
    return `${header("ZDROWIE","Leki, wizyty i raport","Wspólne zapisy dla obojga rodziców.")}<div class="notice"><strong>To notatnik, nie porada medyczna</strong>OliLife nie wylicza dawek ani odstępów między lekami. Stosuj zalecenia lekarza i ulotkę.</div>
      <div class="section-title"><h2>Leki i temperatura</h2><span class="chip">ostatnie 7 dni</span></div><section class="card"><div class="button-row"><button class="primary" data-action="medicine">+ Lek</button><button class="secondary" data-action="temperature">+ Temperatura</button></div>${recent.length?`<div class="entry-list" style="margin-top:10px">${recent.map(e=>renderEntryRow(e,e.time,true)).join("")}</div>`:`<div class="empty">Brak zapisów z ostatnich 7 dni.</div>`}</section>
      <div class="section-title"><h2>Wizyty i szczepienia</h2><button class="primary small-button" data-action="reminder">+ Dodaj</button></div>
      ${device?.notificationsAllowed&&!device.notificationsAllowed()?`<div class="notice"><strong>Powiadomienia są wyłączone</strong>Bez nich telefon nie przypomni o wizycie. <button class="text-button" data-action="notifications">Włącz powiadomienia</button></div>`:""}
      <section class="card">${upcoming().length?`<div class="entry-list">${upcoming().map(renderReminder).join("")}</div>`:`<div class="empty">Brak zaplanowanych wizyt.</div>`}${done.length?`<h3 class="muted" style="font-size:13px;margin:14px 0 4px">Wcześniejsze</h3><div class="entry-list">${done.map(renderReminder).join("")}</div>`:""}
      <p class="muted" style="font-size:12px;line-height:1.55">${device?"Każdy telefon przypomina osobno. Po dodaniu wizyty otwórz OliLife także na drugim telefonie, aby pobrał termin.":"Powiadomienia działają w aplikacji na Androida. Tutaj zobaczysz samą listę."} Terminy szczepień ustal z przychodnią.</p></section>
      <div class="section-title"><h2>Raport dla pediatry</h2><span class="chip">PDF</span></div><section class="card"><div class="field"><label for="report-days">Okres</label><select id="report-days"><option value="7">Ostatnie 7 dni</option><option value="14" selected>Ostatnie 14 dni</option><option value="30">Ostatnie 30 dni</option></select></div><button class="primary" data-action="report">Utwórz raport</button><p class="muted" style="font-size:12px;line-height:1.55">Otworzy się okno drukowania. Wybierz „Zapisz jako PDF” albo drukarkę. Raport zawiera dane dziecka — wysyłaj go tylko zaufanym osobom.</p></section>`;
  }
  function openNightEntry(){return sorted(state.entries.filter(x=>x.kind==="night"&&!x.end))[0]}
  function nightHtml(){
    const night=openNightEntry(),sleeping=night&&BabyCore.nightSleepSegments(night).active,lull=lullabyState(),torch=torchState(),rows=sinceRows(),room=roomReading();
    const button=(action,icon,text,cls="",id="")=>`<button class="night-button ${cls}" data-action="${action}" ${id?`data-id="${esc(id)}"`:""}><span aria-hidden="true">${icon}</span>${text}</button>`;
    return `<div class="night-top"><strong>${timeLabel(Date.now())}</strong><button class="night-close" data-action="night-close">Zamknij</button></div>
      <p class="night-status">${rows.map(r=>`${r.label}: <b>${r.at===null?"—":agoLabel(r.at)}</b>`).join("<br>")}${room?`<br>${esc(room.label)}: <b>${esc(room.text)}</b>`:""}</p><div class="night-grid">
      ${night?sleeping?button("night-wake","☀","Pobudka","",night.id):button("night-resleep","☾","Znów śpi","",night.id):button("night-start-now","☾","Zaczyna noc")}
      ${night?button("night-feed","🍼","Karmienie","",night.id):button("bottle","🍼","Butelka")}
      ${lull?lull.name?button("lullaby-toggle","♪",lull.playing?"Zatrzymaj kołysankę":"Włącz kołysankę",lull.playing?"on":""):button("night-lullaby","♪","Wybierz kołysankę"):""}
      ${torch?.available?button("torch-toggle","✦",torch.on?"Wyłącz latarkę":"Włącz latarkę",torch.on?"on":""):""}
      ${button("voice","✎","Powiedz lub wpisz","wide")}
      ${night?button("night-end","⌂","Koniec nocy","wide",night.id):""}</div>
      <p class="night-note" role="status">${esc([lull?.error,torch?.error,room?.note].filter(Boolean).join(" ")||(isStale(night)?"Poprzednia noc nie ma końca. Naciśnij „Koniec nocy” i podaj godzinę.":night?"Pomyłkę poprawisz na osi dnia.":""))}</p>`;
  }
  function renderNight(){
    const root=$("#night-root");if(!root)return;
    root.hidden=!nightOpen;if(!nightOpen){root.innerHTML="";root.dataset.html="";return}
    // The slider stays outside the redrawn part, so a refresh cannot interrupt dragging it.
    if(!$("#night-content"))root.innerHTML=`<div class="night-inner"><div id="night-content"></div>${window.OliLifeDevice?.setBrightness?`<label class="night-light">Jasność ekranu<input id="night-brightness" type="range" min="1" max="100" value="${nightLevel()}"></label>`:""}</div>`;
    const html=nightHtml();if(root.dataset.html!==html){root.dataset.html=html;$("#night-content").innerHTML=html}
  }
  function nightLevel(){const level=Number(state.settings.nightBrightness);return level>=1&&level<=100?level:14}
  // Squared, because the eye notices small steps mostly at the dark end.
  function applyNightLevel(){window.OliLifeDevice?.setBrightness?.(nightOpen?(nightLevel()/100)**2:-1)}
  function setNight(open){nightOpen=open;document.body.classList.toggle("night-on",open);applyNightLevel();render();refreshHome()}
  function sizeLabel(bytes){return `${Math.max(1,Math.round((Number(bytes)||0)/1048576))} MB`}
  // Names stay on the phone, so a downloaded lullaby can be listed after it leaves the library.
  function lullabyNames(){try{return JSON.parse(localStorage.getItem(LULLABY_NAMES))||{}}catch{return {}}}
  function rememberLullabyNames(){
    const files=lullabyState()?.files;if(!files)return;
    const names=lullabyNames();for(const item of library)if(files.includes(item.id))names[item.id]=String(item.name);
    try{localStorage.setItem(LULLABY_NAMES,JSON.stringify(names))}catch{}
  }
  function localLullabies(){const names=lullabyNames();return (lullabyState()?.files||[]).filter(id=>!library.some(item=>item.id===id)).map(id=>({id,name:names[id]||"Kołysanka"}))}
  function renderLocalLullabies(){
    const s=lullabyState(),list=localLullabies();if(!list.length)return "";
    return `<h3 class="muted" style="font-size:13px;margin:14px 0 4px">Tylko w tym telefonie</h3><div class="entry-list">${list.map(item=>`<div class="entry"><span class="entry-symbol">♪</span><div class="entry-text"><strong>${esc(item.name)}</strong><small>poza biblioteką rodziny</small></div><button class="secondary small-button" data-action="library-play" data-id="${esc(item.id)}">${s.playing&&s.libraryId===item.id?"Zatrzymaj":"Odtwarzaj"}</button><button class="mini-action" data-action="library-delete-local" data-id="${esc(item.id)}" aria-label="Usuń plik z tego telefonu">×</button></div>`).join("")}</div>`;
  }
  function renderLibrary(){
    const head=`<section class="card"><div class="section-title" style="margin-top:0"><h2>Nasze kołysanki</h2><span class="chip">tylko dla rodziny</span></div>`;
    if(!cloudStatus.familyId||!cloudStatus.ready)return `${head}<div class="empty">Zaloguj się i połącz z rodziną, aby mieć wspólne kołysanki na obu telefonach.</div>${renderLocalLullabies()}</section>`;
    const local=lullabyState(),busy=libraryBusy?"disabled":"",list=[...library].sort((a,b)=>String(a.name).localeCompare(String(b.name),"pl"));
    return `${head}${list.length?`<div class="entry-list">${list.map(item=>{
      const id=esc(item.id),downloaded=local?.files?.includes(item.id),playing=local?.playing&&local.libraryId===item.id;
      const main=!item.complete?"":!local?.files?"":downloaded?`<button class="secondary small-button" data-action="library-play" data-id="${id}">${playing?"Zatrzymaj":"Odtwarzaj"}</button>`:`<button class="primary small-button" data-action="library-download" data-id="${id}" ${busy}>Pobierz</button>`;
      return `<div class="entry"><span class="entry-symbol">♪</span><div class="entry-text"><strong>${esc(item.name)}</strong><small>${sizeLabel(item.size)}${item.complete?downloaded?" · w tym telefonie":"":" · dodawanie niedokończone"}</small></div>${main}<button class="mini-action" data-action="library-delete" data-id="${id}" aria-label="Usuń kołysankę" ${busy}>×</button></div>`;
    }).join("")}</div>`:`<div class="empty">Biblioteka jest pusta. Dodaj pierwszą kołysankę.</div>`}
      ${renderLocalLullabies()}<p id="library-progress" role="status" style="font-size:13px;font-weight:700">${esc(libraryBusy)}</p>
      <button class="secondary" data-action="library-add" ${busy}>+ Dodaj plik audio</button><input id="library-file" type="file" accept="audio/*,.mp3,.m4a" hidden>
      <p class="muted" style="font-size:12px;line-height:1.55">Najwyżej 60 MB na plik. Nie zamykaj aplikacji podczas dodawania i pobierania. Każdy telefon pobiera kołysankę raz, potem gra bez internetu.${local?.files?"":" Odtwarzanie działa w aplikacji na Androida."}</p></section>`;
  }
  function setLibraryBusy(text){const redraw=Boolean(libraryBusy)!==Boolean(text);libraryBusy=text;if(redraw){if(tab==="connections")softRender()}else{const el=$("#library-progress");if(el)el.textContent=text}}
  async function libraryTask(label,task){
    if(libraryBusy)return;setLibraryBusy(`${label}…`);let message="";
    try{message=await task((done,total)=>setLibraryBusy(`${label}… ${Math.round(done/total*100)}%`))}catch(error){message=error.message||"Nie udało się."}
    setLibraryBusy("");notify(message);
  }
  function libraryAction(action,id){
    const bridge=window.OliLifeLullaby,item=library.find(x=>x.id===id)||localLullabies().find(x=>x.id===id);
    if(action==="library-add"){$("#library-file")?.click();return}
    if(!item)return;
    if(action==="library-play"){
      const s=lullabyState();if(s?.playing&&s.libraryId===id)bridge.stop();
      else if(bridge.selectFile(id,String(item.name)))bridge.play();else notify("Pobierz tę kołysankę ponownie.");
      setTimeout(softRender,500);return;
    }
    if(action==="library-delete-local"){
      if(!confirm(`Usunąć plik „${item.name}” z tego telefonu?`))return;
      bridge.deleteFile(id);const names=lullabyNames();delete names[id];try{localStorage.setItem(LULLABY_NAMES,JSON.stringify(names))}catch{}
      softRender();notify("Usunięto plik z telefonu.");return;
    }
    if(action==="library-download")libraryTask("Pobieranie",async progress=>{
      if(!bridge.beginFile(id))throw Error("Telefon nie pozwala zapisać pliku.");
      await window.OliCloud.downloadLullaby(item,chunk=>{if(!bridge.appendFile(id,chunk))throw Error("Brak miejsca w telefonie.")},progress);
      if(!bridge.finishFile(id,item.size))throw Error("Plik pobrał się niekompletnie. Spróbuj ponownie.");
      rememberLullabyNames();
      return "Kołysanka jest w telefonie.";
    });
    if(action==="library-delete"&&confirm(`Usunąć „${item.name}” z biblioteki rodziny? Pobrane pliki zostaną na telefonach i nadal będzie można je odtwarzać.`))libraryTask("Usuwanie",async()=>{rememberLullabyNames();await window.OliCloud.deleteLullaby(item);return "Usunięto z biblioteki. Pobrany plik został w telefonie."});
  }
  function createReport(){
    const days=Number($("#report-days")?.value)||14,html=OliReport.build(state,days),title=`OliLife-raport-${todayKey()}`;
    if(window.OliLifeDevice?.printReport){window.OliLifeDevice.printReport(html,title);return}
    $("#report-frame")?.remove();
    const frame=document.createElement("iframe");frame.id="report-frame";frame.title="Raport dla pediatry";frame.style.cssText="position:fixed;right:0;bottom:0;width:1px;height:1px;border:0";
    frame.onload=()=>{frame.contentWindow.focus();frame.contentWindow.print()};frame.srcdoc=html;document.body.append(frame);
  }
  function renderCloudPanel(){
    const cloud=window.OliCloud,s=cloud?.getStatus()||cloudStatus;
    const error=s.error?`<div class="notice" style="margin-top:10px"><strong>Informacja o synchronizacji</strong>${esc(s.error)}</div>`:"";
    if(!s.available)return `<div class="settings-item"><h3>Konto i synchronizacja</h3><p>Firebase jest niedostępny w tej chwili. Dziennik nadal zapisuje się lokalnie; połączenie z internetem jest potrzebne do konta i synchronizacji.</p>${error}</div>`;
    if(!s.user)return `<div class="settings-item"><h3>Konto i synchronizacja</h3><p>Zaloguj się albo utwórz konto. Dziennik działa lokalnie i offline; po połączeniu z rodziną kopia będzie synchronizowana przez internet.</p><form id="cloud-auth-form"><div class="field"><label for="cloud-email">E-mail</label><input id="cloud-email" name="email" type="email" autocomplete="email" required maxlength="254"></div><div class="field"><label for="cloud-password">Hasło</label><input id="cloud-password" name="password" type="password" autocomplete="current-password" minlength="8" required></div><div class="field"><label for="cloud-confirm-password">Powtórz hasło (tylko przy tworzeniu konta)</label><input id="cloud-confirm-password" name="confirmPassword" type="password" autocomplete="new-password" minlength="8"></div><div class="button-row"><button class="primary" type="submit" data-auth-action="login">Zaloguj</button><button class="secondary" type="submit" data-auth-action="register">Utwórz konto</button></div></form><button class="text-button" data-cloud-action="reset-password">Nie pamiętam hasła</button>${error}</div>`;
    if(!s.familyId)return `<div class="settings-item"><h3>Konto i synchronizacja</h3><p>Zalogowano jako <strong>${esc(s.user.email||"konto")}</strong>. Utwórz nową rodzinę albo dołącz kodem otrzymanym od drugiego rodzica.</p><div class="button-row"><button class="primary small-button" data-cloud-action="create-family">Utwórz rodzinę</button></div><form id="cloud-join-form" style="margin-top:12px"><div class="field"><label for="invite-code">Jednorazowy kod zaproszenia</label><input id="invite-code" name="code" type="text" inputmode="text" autocomplete="off" maxlength="48" required></div><button class="secondary small-button" type="submit">Dołącz do rodziny</button></form><p class="muted" style="font-size:12px;margin-top:8px">Lokalne wpisy zostaną zachowane na tym urządzeniu. Przed przeniesieniem zapytamy o zgodę.</p>${error}</div>`;
    const key=backupKey(s.user.uid),hasBackup=Boolean(localStorage.getItem(key)),migrationKey=`blisko-imported-v1:${s.user.uid}:${s.familyId}`;
    return `<div class="settings-item"><h3>Wspólny dziennik</h3><p>Konto: <strong>${esc(s.user.email||"konto")}</strong><br>Rodzina: <code>${esc(s.familyId)}</code><br>${s.ready?(s.online?"Połączono":"Offline — zmiany zapiszą się lokalnie i zsynchronizują po powrocie internetu."):"Łączenie z danymi rodziny…"}</p>${s.persistence==="unavailable"?`<p class="muted" style="font-size:12px;margin-top:6px">Trwały cache offline nie jest dostępny w tej przeglądarce; lokalny zapis aplikacji nadal działa.</p>`:""}${s.role==="owner"?`<button class="primary small-button" data-cloud-action="create-invite">Utwórz kod zaproszenia</button><p class="muted" style="font-size:12px;margin-top:6px">Kod jest jednorazowy i ważny 24 godziny. Przekaż go drugiemu rodzicowi prywatnie.</p><button class="secondary small-button" data-action="members">Członkowie rodziny</button>`:""}${hasBackup&&!localStorage.getItem(migrationKey)?`<button class="secondary small-button" data-cloud-action="import-local">Dodaj do rodziny wpisy zachowane na tym urządzeniu</button>`:""}<div class="button-row" style="margin-top:12px"><button class="secondary small-button" data-cloud-action="sign-out">Wyloguj</button></div>${error}</div>`;
  }
  function renderSettings(){return `${header("USTAWIENIA","Więcej","Profil, wygląd, konto, prywatność i kopia danych.")}<section class="card"><div class="settings-item"><h3>Profil dziecka</h3><p>${state.profile.name?`${esc(state.profile.name)} · ${esc(state.profile.birthDate||"brak daty urodzenia")}`:"Uzupełnij imię i datę urodzenia."}</p><button class="secondary small-button" data-action="profile">Edytuj profil</button></div>
    <div class="settings-item"><h3>Kolor motywu</h3><p>Motyw zapisuje się tylko na tym urządzeniu.</p><div class="theme-grid">${[["white","Biały"],["green","Zielony"],["blue","Niebieski"],["black","Czarny"]].map(([value,label])=>`<button class="secondary theme-choice ${state.settings.theme===value?"active":""}" type="button" data-theme-choice="${value}" aria-pressed="${state.settings.theme===value}">${label}</button>`).join("")}</div></div>
    ${renderCloudPanel()}
    ${renderHome()}
    <div class="settings-item"><h3>Eksport i import</h3><p>Eksportuj kopię JSON albo przywróć dane z wcześniej zapisanego pliku.</p><div class="button-row"><button class="secondary small-button" data-action="export">Pobierz kopię</button><button class="secondary small-button" data-action="import">Importuj kopię</button></div><input id="import-file" type="file" accept="application/json,.json" hidden></div>
    <div class="settings-item"><h3>Usuń dane</h3><p>${cloudStatus.familyId?"Usunie wpisy i profil wspólnej rodziny ze wszystkich urządzeń. Kopia zostanie tylko na tym telefonie.":"Usunie profil i wpisy z dziennika. Kopia zostanie na tym telefonie."}</p><button class="danger small-button" data-action="erase">${cloudStatus.familyId?"Usuń wspólne dane":"Usuń dane lokalne"}</button>${localStorage.getItem(ERASED_KEY)?`<button class="secondary small-button" data-action="restore-erased" style="margin-left:8px">Przywróć usunięte</button>`:""}</div>
    <div class="settings-item"><h3>Prywatność i offline</h3><p>Dane rodzinne są dostępne tylko zalogowanym członkom rodziny. Aplikacja przechowuje lokalną kopię na urządzeniu i synchronizuje ją przez internet; poza domową siecią Wi‑Fi działa przez dowolne połączenie internetowe, np. dane komórkowe. Nie jest to szyfrowanie end-to-end — zabezpiecz telefon blokadą ekranu i nie udostępniaj kodu zaproszenia publicznie.</p></div></section>`}
  function lullabyState(){try{return JSON.parse(window.OliLifeLullaby.getState())}catch{return null}}
  function lullabyStatus(s){return s.error||(s.playing?"Gra w pętli.":s.name?"Zatrzymana.":"Wybierz plik zapisany w telefonie.")}
  function renderLullaby(){
    const s=lullabyState(),head=`<section class="card"><div class="section-title" style="margin-top:0"><h2>Kołysanka z pliku</h2><span class="chip">bez internetu</span></div>`;
    if(!s)return `${head}<div class="empty">Odtwarzacz działa w aplikacji OliLife na Androida (wersja 1.2.5 lub nowsza).</div></section>`;
    return `${head}<p style="margin:0;overflow-wrap:anywhere"><strong id="lullaby-name">${esc(s.name||"Nie wybrano pliku")}</strong></p><p class="muted" id="lullaby-status" role="status" style="font-size:13px;margin:4px 0 12px">${esc(lullabyStatus(s))}</p>
      <div class="button-row"><button class="primary" id="lullaby-toggle" data-action="lullaby-toggle" ${s.name?"":"disabled"}>${s.playing?"Zatrzymaj":"Odtwarzaj"}</button><button class="secondary" data-action="lullaby-pick">Wybierz plik</button></div>
      <div class="field"><label for="lullaby-volume">Głośność kołysanki</label><input id="lullaby-volume" type="range" min="0" max="100" step="5" value="${Number(s.volume)}" style="padding:12px 0"></div>
      <p class="muted" style="font-size:12px;line-height:1.55">Z rozmową WhatsApp: najpierw rozpocznij rozmowę wideo i włącz głośnik, potem wróć do OliLife i naciśnij „Odtwarzaj”. Telefon może mimo to wyciszyć kołysankę, więc sprawdź to przed użyciem przy dziecku. Ustaw niską głośność i odłóż telefon z dala od łóżeczka. Plik zostaje tylko w tym telefonie.</p></section>`;
  }
  function refreshLullaby(){
    const toggle=$("#lullaby-toggle"),s=toggle&&lullabyState();if(!s)return;
    const set=(el,text)=>{if(el.textContent!==text)el.textContent=text};
    toggle.disabled=!s.name;set(toggle,s.playing?"Zatrzymaj":"Odtwarzaj");set($("#lullaby-name"),s.name||"Nie wybrano pliku");set($("#lullaby-status"),lullabyStatus(s));
  }
  function torchState(){try{return JSON.parse(window.OliLifeTorch.getState())}catch{return null}}
  function torchStatus(s){return s.error||(s.on?"Świeci.":"Wyłączona.")}
  function renderTorch(){
    const s=torchState(),head=`<section class="card"><div class="section-title" style="margin-top:0"><h2>Latarka</h2><span class="chip">lampa telefonu</span></div>`;
    if(!s)return `${head}<div class="empty">Latarka działa w aplikacji OliLife na Androida (wersja 1.2.6 lub nowsza).</div></section>`;
    if(!s.available)return `${head}<div class="empty">Nie znaleziono latarki w tym telefonie.</div></section>`;
    return `${head}<p class="muted" id="torch-status" role="status" style="font-size:13px;margin:0 0 12px">${esc(torchStatus(s))}</p>
      <button class="primary" id="torch-toggle" data-action="torch-toggle">${s.on?"Wyłącz latarkę":"Włącz latarkę"}</button>
      ${s.max>1?`<div class="field"><label for="torch-level">Jasność: <span id="torch-level-label">${Number(s.level)} z ${Number(s.max)}</span></label><input id="torch-level" type="range" min="1" max="${Number(s.max)}" step="1" value="${Number(s.level)}" style="padding:12px 0"></div>`:`<p class="muted" style="font-size:12px">Ten telefon nie udostępnia aplikacjom regulacji jasności latarki.</p>`}
      <p class="muted" style="font-size:12px;line-height:1.55">Podczas rozmowy wideo telefon może zablokować latarkę, bo korzysta z niej aparat. Nie kieruj światła w oczy dziecka.</p></section>`;
  }
  function refreshTorch(){
    const toggle=$("#torch-toggle"),s=toggle&&torchState();if(!s)return;
    const text=s.on?"Wyłącz latarkę":"Włącz latarkę",status=$("#torch-status");
    if(toggle.textContent!==text)toggle.textContent=text;if(status.textContent!==torchStatus(s))status.textContent=torchStatus(s);
  }
  // An iframe inside the Android app could call the phone functions, so the app uses its own separate player.
  function canEmbedVideo(){return !window.OliLifeDevice&&!window.Capacitor?.isNativePlatform?.()}
  function openMedia(service){
    try{
      const link=service==="youtube"?BabyCore.parseYouTubeUrl(state.integrations.youtubeUrl):BabyCore.parseSpotifyUrl(state.integrations.spotifyUrl);
      if(window.OliLifeMedia)window.OliLifeMedia.open(service,link.type,link.id);
      else if(canEmbedVideo()){if(service==="youtube")youtubePlayerOpen=true;else spotifyPlayerOpen=true;render()}
      else notify("Zaktualizuj aplikację OliLife, aby odtwarzać w środku.");
    }catch(e){notify(e.message)}
  }
  function renderConnections(){
    const phone=state.integrations.whatsappPhone||"",youtube=state.integrations.youtubeUrl||"",spotify=state.integrations.spotifyUrl||"";
    let media=null,mediaError="",spotifyMedia=null,spotifyError="";
    if(youtube){try{media=BabyCore.parseYouTubeUrl(youtube)}catch(e){mediaError=e.message}}
    if(spotify){try{spotifyMedia=BabyCore.parseSpotifyUrl(spotify)}catch(e){spotifyError=e.message}}
    return `${header("POŁĄCZENIE","WhatsApp i kołysanki","Skróty do zewnętrznych aplikacji — nie jest to niania elektroniczna.")}<div class="notice"><strong>WhatsApp działa osobno</strong>OliLife nie przejmuje ani nie słyszy rozmowy. Otwórz czat, a następnie ręcznie rozpocznij lub odbierz połączenie w WhatsApp. Nie ma automatycznego odbierania, sterowania mikrofonem z OliLife ani alarmu przy zerwaniu połączenia. Nie polegaj na tym jako jedynym monitorze dziecka.</div>
      <section class="card"><div class="section-title" style="margin-top:0"><h2>Połączenie z drugim rodzicem</h2><span class="chip">WhatsApp</span></div>
      <form id="connections-form"><div class="field"><label for="whatsapp-phone">Numer WhatsApp drugiego rodzica (tylko w tym telefonie)</label><input id="whatsapp-phone" name="whatsappPhone" type="tel" inputmode="tel" autocomplete="tel" placeholder="+48 500 000 000" value="${esc(phone?`+${phone}`:"")}"></div>
      <div class="field"><label for="youtube-url">Link do filmu lub playlisty YouTube (opcjonalnie)</label><input id="youtube-url" name="youtubeUrl" type="url" inputmode="url" placeholder="https://www.youtube.com/playlist?list=…" value="${esc(youtube)}"></div>
      <div class="field"><label for="spotify-url">Link do utworu lub playlisty Spotify (opcjonalnie)</label><input id="spotify-url" name="spotifyUrl" type="url" inputmode="url" placeholder="https://open.spotify.com/playlist/…" value="${esc(spotify)}"></div>
      <button class="primary" type="submit">Zapisz skróty</button></form>
      <p class="muted" style="font-size:12px;line-height:1.55">Numer zapamiętuje tylko ten telefon — każde z Was wpisuje u siebie numer drugiej osoby, z kodem kraju, np. +48. Linki YouTube i Spotify są wspólne dla rodziny.</p>
      ${phone?`<a class="secondary small-button" style="display:inline-block;text-decoration:none;margin-top:8px" href="https://wa.me/${esc(phone)}" target="_blank" rel="noopener noreferrer">Otwórz czat w WhatsApp</a>`:`<div class="empty">Dodaj numer drugiego rodzica, aby pokazać skrót do WhatsApp.</div>`}
      <p class="muted" style="font-size:12px;line-height:1.55">Połączenie głosowe uruchamia się i odbiera ręcznie w WhatsApp. Rozmowa może się rozłączyć; OliLife nie wykrywa tego ani nie wznawia połączenia.</p></section>
      ${renderLibrary()}
      ${renderLullaby()}
      ${renderTorch()}
      <section class="card"><div class="section-title" style="margin-top:0"><h2>Kołysanki z YouTube</h2><span class="chip">internet wymagany</span></div>
      ${mediaError?`<div class="notice"><strong>Sprawdź link</strong>${esc(mediaError)}</div>`:""}
      ${media?`<div class="button-row"><button class="primary" data-action="youtube-load">Odtwórz w OliLife</button><a class="secondary small-button" style="text-decoration:none" href="${esc(media.watchUrl)}" target="_blank" rel="noopener noreferrer">Otwórz w YouTube</a></div>${youtubePlayerOpen&&canEmbedVideo()?`<iframe class="youtube-player" src="${esc(media.embedUrl)}" title="Odtwarzacz YouTube" loading="lazy" referrerpolicy="strict-origin-when-cross-origin" allow="encrypted-media; picture-in-picture; web-share" allowfullscreen></iframe>`:""}`:`<div class="empty">Wklej link do swojej playlisty lub filmu w formularzu powyżej, a potem zapisz.</div>`}
      <p class="muted" style="font-size:12px;line-height:1.55">Odtwarzanie odbywa się przez YouTube i wymaga internetu. Gra tylko wtedy, gdy OliLife jest na ekranie. Do grania w tle lub podczas rozmowy WhatsApp użyj kołysanki z pliku.</p></section>
      <section class="card"><div class="section-title" style="margin-top:0"><h2>Spotify</h2><span class="chip">internet wymagany</span></div>${spotifyError?`<div class="notice"><strong>Sprawdź link Spotify</strong>${esc(spotifyError)}</div>`:spotifyMedia?`<div class="button-row"><button class="primary" data-action="spotify-load">Odtwórz w OliLife</button><button class="secondary small-button" data-spotify-open="${esc(spotifyMedia.url)}">Otwórz w Spotify</button></div>${spotifyPlayerOpen&&canEmbedVideo()?`<iframe class="spotify-player" src="https://open.spotify.com/embed/${esc(spotifyMedia.type)}/${esc(spotifyMedia.id)}" title="Odtwarzacz Spotify" allow="autoplay; clipboard-write; encrypted-media; picture-in-picture"></iframe>`:""}`:`<div class="empty">Dodaj link do utworu lub playlisty Spotify w formularzu powyżej.</div>`}<p class="muted" style="font-size:12px;line-height:1.55;margin-top:10px">Odtwarzacz w OliLife pochodzi od Spotify i bez zalogowania może puszczać tylko fragmenty utworów. Całe utwory najpewniej odtworzysz przyciskiem „Otwórz w Spotify”.</p></section>`;
  }
  function modal(title,body){$("#modal-root").innerHTML=`<div class="modal-backdrop" data-close-overlay><section class="modal" role="dialog" aria-modal="true" aria-label="${esc(title)}"><div class="modal-head"><h2>${esc(title)}</h2><button class="modal-close" data-close-modal aria-label="Zamknij">×</button></div>${body}</section></div>`;const first=$("input,textarea,select,button",$("#modal-root"));first?.focus()}
  function decimalLabel(value){return value===null||value===undefined||value===""?"":Number(value).toLocaleString("pl-PL",{maximumFractionDigits:3,useGrouping:false})}
  // A number input hides or rejects the comma on some phone keyboards, so decimals use a text input.
  function decimalField(label,name,value,opts={}){return `<div class="field"><label for="f-${name}">${label}</label><input id="f-${name}" name="${name}" type="text" inputmode="decimal" autocomplete="off" maxlength="7" pattern="[0-9]{1,3}([.,][0-9]{1,3})?" title="Wpisz liczbę, np. 7,5" placeholder="${opts.placeholder||""}" value="${esc(decimalLabel(value))}" ${opts.required?"required":""}></div>`}
  function field(label,name,type="text",value="",opts={}){return `<div class="field ${opts.full?"full":""}"><label for="f-${name}">${label}</label>${type==="textarea"?`<textarea id="f-${name}" name="${name}" ${opts.required?"required":""}>${esc(value)}</textarea>`:`<input id="f-${name}" name="${name}" type="${type}" value="${esc(value)}" ${opts.required?"required":""} ${opts.min!==undefined?`min="${opts.min}"`:""} ${opts.max!==undefined?`max="${opts.max}"`:""} ${opts.step?`step="${opts.step}"`:""}>`}</div>`}
  function formModal(title,fields,onSave,submit="Zapisz"){
    modal(title,`<form id="edit-form"><div class="form-grid">${fields}</div><div class="modal-actions"><button type="button" class="secondary" data-close-modal>Anuluj</button><button type="submit" class="primary">${submit}</button></div></form>`);
    $("#edit-form").addEventListener("submit",e=>{e.preventDefault();const fd=new FormData(e.currentTarget);try{onSave(Object.fromEntries(fd.entries()));$("#modal-root").innerHTML="";persistRender()}catch(err){notify(err.message)}});
  }
  // Opened from an earlier day in the history, the forms suggest that day with the current hour.
  function defaults(){const now=nowLocalInput();return {time:tab==="history"&&!nightOpen&&selectedDate<todayKey()?selectedDate+now.slice(10):now,note:""}}
  function historyAdd(){
    const kinds=[["bottle","🍼","Butelka"],["solid","🥣","Posiłek"],["water","💧","Woda"],["poop","💩","Wypróżnienie"],["bath","🛁","Kąpiel"],["nap","☁","Drzemka"],["night-past","☾","Sen nocny"],["medicine","💊","Lek"],["temperature","🌡","Temperatura"]];
    modal(`Dodaj: ${dateLabel(selectedDate)}`,`<div class="quick-grid history-add">${kinds.map(([action,icon,name])=>`<button class="quick-button" data-action="${action}"><span class="quick-icon">${icon}</span><strong>${name}</strong></button>`).join("")}</div>`);
  }
  // A whole night added afterwards: it starts in the evening of the chosen day.
  function pastNightForm(){
    const next=new Date(`${selectedDate}T12:00:00`);next.setDate(next.getDate()+1);
    const now=nowLocalInput(),limit=value=>value<now?value:now;
    formModal("Dodaj sen nocny",field("Początek snu","start","datetime-local",limit(`${selectedDate}T20:00`),{required:true})+field("Koniec snu","end","datetime-local",limit(`${BabyCore.localDateKey(next)}T${state.profile.nightMorning||"08:00"}`),{required:true})+`<p class="muted" style="grid-column:1/-1;margin:0;font-size:12px">Noc, która trwa teraz, rozpocznij w zakładce Dziś.</p>`,v=>{
      const start=iso(v.start),end=iso(v.end),a=Date.parse(start),b=Date.parse(end);
      if(b<=a)throw Error("Koniec snu musi być po jego początku.");if(b>Date.now())throw Error("Koniec snu nie może być w przyszłości.");if(b-a>16*3600000)throw Error("Noc nie może trwać dłużej niż 16 godzin. Sprawdź daty.");
      if(state.entries.some(e=>e.kind==="night"&&Date.parse(e.start)<b&&(e.end?Date.parse(e.end):Date.now())>a))throw Error("W tym czasie jest już zapisany sen nocny.");
      state.entries.push({id:uid(),kind:"night",start,windowStart:windowStartFor(start),end,events:[]});notify("Dodano sen nocny.");
    });
  }
  function napStartForm(){
    const running=state.timer,shown=running?toLocalInput(running.startedAt):nowLocalInput();
    formModal(running?"Popraw początek drzemki":"Od kiedy trwa drzemka?",`<div class="field full"><span class="muted" style="font-size:12px;font-weight:700">Zaczęła się</span><div class="button-row">${[5,10,15,20,30,45,60].map(m=>`<button class="secondary small-button" type="button" data-nap-ago="${m}">${m} min temu</button>`).join("")}</div></div>`+field("Albo podaj godzinę","start","datetime-local",shown,{required:true,full:true}),v=>{
      const start=Date.parse(iso(v.start)),timer=state.timer;
      if(start>Date.now())throw Error("Początek drzemki nie może być w przyszłości.");
      if(Date.now()-start>12*3600000)throw Error("To ponad 12 godzin temu. Zakończoną drzemkę dodaj w Historii.");
      if(!running){
        if(timer)throw Error("Drugi telefon już uruchomił stoper.");
        state.timer={startedAt:new Date(start).toISOString(),segmentStarted:start,accumulated:0,running:true};notify("Stoper liczy od podanej godziny.");return;
      }
      if(!timer||timer.startedAt!==running.startedAt)throw Error("Ta drzemka została już zakończona lub zmieniona.");
      if(v.start===shown)return;
      // Pauses made so far stay as they are; only the beginning moves.
      const moved=Date.parse(timer.startedAt)-start,next={...timer,startedAt:new Date(start).toISOString()};
      if(timer.running&&!timer.accumulated)next.segmentStarted=start;else next.accumulated+=moved;
      if(next.accumulated<0)throw Error("Ta godzina jest późniejsza niż pierwsza pauza.");
      state.timer=next;notify("Poprawiono początek drzemki.");
    },running?"Zapisz":"Uruchom stoper");
  }
  function actionForm(action,e=null){
    if(action==="profile"){
      const p=state.profile,referenceField=`<div class="field full"><label for="f-growthReference">Siatka referencyjna WHO (opcjonalnie)</label><select id="f-growthReference" name="growthReference"><option value="" ${!p.growthReference?"selected":""}>Nie wybrano</option><option value="girls" ${p.growthReference==="girls"?"selected":""}>Dziewczynki</option><option value="boys" ${p.growthReference==="boys"?"selected":""}>Chłopcy</option></select></div>`;
      return formModal("Profil dziecka",field("Imię","name","text",p.name,{required:true,full:true})+field("Data urodzenia","birthDate","date",p.birthDate,{required:true})+field("Poranna godzina końca okna nocnego","nightMorning","time",p.nightMorning||"08:00")+referenceField,v=>{
        if(new Date(`${v.birthDate}T00:00:00`)>new Date())throw Error("Data urodzenia nie może być w przyszłości.");
        state.profile={...state.profile,name:v.name.trim(),birthDate:v.birthDate,nightMorning:v.nightMorning||"08:00",growthReference:["girls","boys"].includes(v.growthReference)?v.growthReference:""};
        notify("Zapisano profil.");
      });
    }
    if(action==="bottle"||action==="solid"||action==="water"||action==="poop"){
      const d=e?{time:toLocalInput(e.time||new Date().toISOString()),note:e.note||""}:defaults();
      let kind=action==="bottle"||action==="solid"?"feed":action;
      let f=field("Godzina","time","datetime-local",d.time,{required:true});
      if(action==="bottle")f+=field("Ilość mleka (ml)","amount","number",e?.amount||lastBottleAmount(),{required:true,min:1,max:2000,step:"1"});
      if(action==="solid")f+=field("Nazwa lub opis posiłku","name","text",e?.name||"",{required:true,full:true});
      if(action==="water")f+=field("Ilość (ml, opcjonalnie)","amount","number",e?.amount||"",{min:1,max:2000,step:"1"});
      if(action==="poop")f+=`<div class="field"><label for="f-consistency">Konsystencja</label><select name="consistency" id="f-consistency">${["miękka","prawidłowa","twarda","inna"].map(x=>`<option ${e?.consistency===x?"selected":""}>${x}</option>`).join("")}</select></div>`;
      f+=field("Notatka (opcjonalnie)","note","textarea",e?.note||"",{full:true});
      return formModal(e?"Edytuj wpis":({bottle:"Dodaj butelkę",solid:"Dodaj posiłek",water:"Dodaj wodę",poop:"Wypróżnienie"}[action]),f,v=>{
        const time=iso(v.time),record={...(e||{}),id:e?.id||uid(),kind,time,note:v.note||""};
        if(action==="bottle"){record.type="bottle";record.amount=BabyCore.validateNumber(v.amount,1,2000,"Ilość mleka")}
        if(action==="solid"){record.type="solid";record.name=v.name.trim()}
        if(action==="water"){record.amount=v.amount?BabyCore.validateNumber(v.amount,1,2000,"Ilość wody"):null}
        if(action==="poop")record.consistency=v.consistency;
        if(e)replace(record);else state.entries.push(record);notify(e?"Zapisano zmiany.":"Dodano wpis.");
      });
    }
    if(action==="nap"){
      const now=defaults().time,start=e?.start?toLocalInput(e.start):now,end=e?.end?toLocalInput(e.end):now;
      const f=field("Początek","start","datetime-local",start,{required:true})+field("Koniec","end","datetime-local",end,{required:true})+field("Notatka (opcjonalnie)","note","textarea",e?.note||"",{full:true});
      return formModal(e?"Edytuj drzemkę":"Dodaj drzemkę",f,v=>{const s=iso(v.start),en=iso(v.end),durationMs=BabyCore.napDuration({start:s,end:en});if(durationMs<=0)throw Error("Koniec drzemki musi być po jej początku.");const r={...(e||{}),id:e?.id||uid(),kind:"nap",start:s,end:en,durationMs,note:v.note||""};if(e)replace(r);else state.entries.push(r);notify(e?"Zapisano drzemkę.":"Dodano drzemkę.")});
    }
    if(action==="measurement"){
      const val=e?.measuredAt?toLocalInput(e.measuredAt):nowLocalInput();
      const f=field("Data i godzina pomiaru","measuredAt","datetime-local",val,{required:true})+decimalField("Waga (kg)","weight",e?.weight,{placeholder:"np. 7,5"})+decimalField("Wzrost (cm)","height",e?.height,{placeholder:"np. 68,5"})+field("Notatka","note","textarea",e?.note||"",{full:true});
      return formModal(e?"Edytuj pomiar":"Dodaj pomiar",f,v=>{if(!v.weight&&!v.height)throw Error("Wpisz wagę lub wzrost.");const r={...(e||{}),id:e?.id||uid(),kind:"measurement",measuredAt:iso(v.measuredAt),weight:v.weight?BabyCore.validateNumber(v.weight,.1,100,"Waga"):null,height:v.height?BabyCore.validateNumber(v.height,1,250,"Wzrost"):null,note:v.note||""};if(e)replace(r);else state.entries.push(r);notify("Zapisano pomiar.")});
    }
    if(action==="medicine"){
      const d=e?{time:toLocalInput(e.time),note:e.note||""}:defaults(),names=[...new Set(state.entries.filter(x=>x.kind==="medicine").map(x=>x.name))].slice(-20);
      const f=medicineList()+field("Godzina","time","datetime-local",d.time,{required:true})+`<div class="field"><label for="f-name">Nazwa leku</label><input id="f-name" name="name" list="medicine-names" maxlength="100" autocomplete="off" required value="${esc(e?.name||"")}"><datalist id="medicine-names">${names.map(n=>`<option value="${esc(n)}">`).join("")}</datalist></div>`+field("Ilość, np. 2,5 ml (opcjonalnie)","dose","text",e?.dose||"")+field("Kto podał","by","text",e?e.by||"":state.settings.parentName||"")+field("Notatka (opcjonalnie)","note","textarea",d.note,{full:true});
      return formModal(e?"Edytuj podanie leku":"Zapisz podanie leku",f,v=>{
        const name=v.name.trim(),time=iso(v.time);if(!name)throw Error("Wpisz nazwę leku.");
        if(!e)confirmMedicine(name);
        const r={id:e?.id||uid(),kind:"medicine",time,name:name.slice(0,100),dose:v.dose.trim().slice(0,60),by:v.by.trim().slice(0,40),note:v.note||""};
        if(!e)state.settings={...state.settings,parentName:r.by};
        if(e)replace(r);else state.entries.push(r);notify("Zapisano lek.");
      });
    }
    if(action==="temperature"){
      const d=e?{time:toLocalInput(e.time),note:e.note||""}:defaults();
      return formModal(e?"Edytuj temperaturę":"Zapisz temperaturę",field("Godzina","time","datetime-local",d.time,{required:true})+decimalField("Temperatura (°C)","temperature",e?.temperature,{required:true,placeholder:"np. 37,5"})+field("Notatka, np. miejsce pomiaru","note","textarea",d.note,{full:true}),v=>{
        const r={id:e?.id||uid(),kind:"temperature",time:iso(v.time),temperature:BabyCore.validateNumber(v.temperature,30,45,"Temperatura"),note:v.note||""};
        if(e)replace(r);else state.entries.push(r);notify("Zapisano temperaturę.");
      });
    }
    if(action==="bath"){
      const d=e?{time:toLocalInput(e.time),note:e.note||""}:defaults();
      return formModal(e?"Edytuj kąpiel":"Dodaj kąpiel",field("Godzina","time","datetime-local",d.time,{required:true,full:true})+field("Notatka (opcjonalnie)","note","textarea",d.note,{full:true}),v=>{
        const r={id:e?.id||uid(),kind:"bath",time:iso(v.time),note:v.note||""};
        if(e)replace(r);else state.entries.push(r);notify("Zapisano kąpiel.");
      });
    }
    if(action==="milestone"){
      return formModal(e?"Edytuj pierwszy raz":"Dodaj pierwszy raz",field("Co się wydarzyło?","name","text",e?.name||"",{required:true,full:true})+field("Kiedy","time","datetime-local",e?toLocalInput(e.time):nowLocalInput(),{required:true})+field("Notatka (opcjonalnie)","note","textarea",e?.note||"",{full:true}),v=>{
        const name=v.name.trim();if(!name)throw Error("Wpisz, co się wydarzyło.");
        const r={id:e?.id||uid(),kind:"milestone",time:iso(v.time),name:name.slice(0,100),note:v.note||""};
        if(e)replace(r);else state.entries.push(r);notify("Zapisano.");
      });
    }
    if(action==="reminder"){
      const tomorrow=new Date(Date.now()+DAY_MS);tomorrow.setHours(9,0,0,0);
      const choices=[[0,"O godzinie wizyty"],[60,"Godzinę wcześniej"],[180,"3 godziny wcześniej"],[1440,"Dzień wcześniej"],[2880,"2 dni wcześniej"]],chosen=Number(e?.remindMinutes??1440);
      const f=`<div class="field full"><label for="f-name">Rodzaj</label><input id="f-name" name="name" list="reminder-names" maxlength="100" autocomplete="off" required value="${esc(e?.name||"")}"><datalist id="reminder-names"><option value="Wizyta u pediatry"><option value="Szczepienie"><option value="Bilans zdrowia"></datalist></div>`+field("Termin","time","datetime-local",toLocalInput(e?.time||tomorrow),{required:true})+`<div class="field"><label for="f-remindMinutes">Przypomnij</label><select id="f-remindMinutes" name="remindMinutes">${choices.map(([value,label])=>`<option value="${value}" ${value===chosen?"selected":""}>${label}</option>`).join("")}</select></div>`+field("Notatka, np. adres lub pytania","note","textarea",e?.note||"",{full:true});
      return formModal(e?"Edytuj wizytę":"Dodaj wizytę",f,v=>{
        const name=v.name.trim(),time=iso(v.time),remindMinutes=Number(v.remindMinutes)||0;if(!name)throw Error("Wpisz rodzaj wizyty.");
        if(!e&&Date.parse(time)<=Date.now())throw Error("Termin wizyty musi być w przyszłości.");
        const r={id:e?.id||uid(),kind:"reminder",time,name:name.slice(0,100),remindMinutes,note:v.note||"",done:Boolean(e?.done&&Date.parse(time)<=Date.now())};
        if(e)replace(r);else state.entries.push(r);
        const device=window.OliLifeDevice;if(device&&!device.notificationsAllowed())device.requestNotifications();
        notify(!r.done&&Date.parse(time)-remindMinutes*60000<=Date.now()?"Zapisano. Pora przypomnienia już minęła, więc go nie będzie.":"Zapisano wizytę.");
      });
    }
    if(action==="night"&&e){
      const start=toLocalInput(e.start),end=e.end?toLocalInput(e.end):"";
      const f=field("Początek snu","start","datetime-local",start,{required:true})+field("Koniec snu (puste = trwa)","end","datetime-local",end);
      return formModal("Edytuj sen nocny",f,v=>{const s=iso(v.start),en=v.end?iso(v.end):null;if(new Date(s)>Date.now())throw Error("Początek snu nie może być w przyszłości.");if(en&&new Date(en)<=new Date(s))throw Error("Koniec snu musi być po jego początku.");const live=state.entries.find(x=>x.id===e.id);if(!live)throw Error("Ten sen został usunięty na drugim telefonie.");const events=live.events||[];if(events.some(x=>Date.parse(x.at)<Date.parse(s)))throw Error("Początek snu nie może być później niż zapisane pobudki, karmienia lub ponowne zaśnięcia.");if(en&&events.some(x=>Date.parse(x.at)>Date.parse(en)))throw Error("Koniec snu nie może być wcześniej niż zapisane pobudki, karmienia lub ponowne zaśnięcia.");replace({...live,start:s,windowStart:windowStartFor(s),end:en});notify("Zapisano sen nocny.")});
    }
    if(action==="night"){
      const n=sorted(state.entries.filter(x=>x.kind==="night"&&!x.end))[0];
      if(n)return modal("Sen nocny",`<p>Rodzic oznaczył rozpoczęcie snu o ${timeLabel(n.start)}. Bez wpisu pobudki aplikacja nie zakłada, że dziecko spało.</p><div class="button-row"><button class="secondary" data-action="night-wake" data-id="${esc(n.id)}">Oznacz pobudkę</button><button class="secondary" data-action="night-feed" data-id="${esc(n.id)}">Zapisz karmienie nocne</button><button class="primary" data-action="night-end" data-id="${esc(n.id)}">Koniec snu rano</button></div><div class="button-row" style="margin-top:12px"><button class="secondary" data-action="night-resleep" data-id="${esc(n.id)}">Oznacz ponowne zaśnięcie</button></div>`);
      const start=nowLocalInput();return formModal("Rozpocznij sen nocny",field("Początek snu","start","datetime-local",start,{required:true})+`<p class="muted" style="font-size:12px;grid-column:1/-1">Domyślne okno podsumowania: 19:00–${esc(state.profile.nightMorning||"08:00")}. Godzinę snu, pobudki i zakończenie zapisujesz ręcznie — aplikacja nie dopowiada snu.</p>`,v=>{const s=iso(v.start);if(new Date(s)>Date.now())throw Error("Początek snu nie może być w przyszłości.");state.entries.push({id:uid(),kind:"night",start:s,windowStart:windowStartFor(s),end:null,events:[]});notify("Rozpoczęto zapis snu nocnego.")});
    }
  }
  const NIGHT_AMOUNT=value=>`<div class="field full" id="night-amount"><label for="f-amount">Ilość mleka (ml, opcjonalnie)</label><input id="f-amount" name="amount" type="number" inputmode="numeric" min="1" max="2000" step="1" value="${esc(value||"")}"></div>`;
  function nightEvent(type,at,amount){return {type,at,...(type==="feed"&&String(amount||"").trim()?{amount:BabyCore.validateNumber(amount,1,2000,"Ilość mleka")}:{})}}
  function checkNightTime(night,at){
    const t=Date.parse(at);
    if(t<Date.parse(night.start))throw Error("Godzina nie może być wcześniejsza niż początek snu.");
    if(night.end&&t>Date.parse(night.end))throw Error("Godzina nie może być późniejsza niż koniec snu.");
    if(t>Date.now())throw Error("Godzina nie może być w przyszłości.");
  }
  function nightFeedForm(night){
    const opened=new Date(),shown=nowLocalInput();
    formModal("Karmienie nocne",NIGHT_AMOUNT(lastBottleAmount())+field("Godzina","at","datetime-local",shown,{required:true,full:true})+`<p class="muted" style="grid-column:1/-1;margin:0;font-size:12px">Przy karmieniu piersią usuń ilość i zapisz puste pole.</p>`,v=>{
      const live=state.entries.find(x=>x.id===night.id);if(!live)throw Error("Ten sen został usunięty na drugim telefonie.");
      // The input has no seconds; keep them when the time was not changed, so a just started night accepts it.
      const at=v.at===shown?opened.toISOString():iso(v.at);checkNightTime(live,at);
      replace({...live,events:[...(live.events||[]),nightEvent("feed",at,v.amount)]});notify("Zapisano karmienie nocne.");
    });
  }
  function nightEventForm(entry,index){
    const current=entry?.events?.[index];if(!current)return;
    const labels={wake:"Pobudka",resleep:"Ponowne zaśnięcie",feed:"Karmienie nocne"};
    const options=Object.entries(labels).map(([value,label])=>`<option value="${value}" ${current.type===value?"selected":""}>${label}</option>`).join("");
    const fields=`<div class="field"><label for="f-type">Rodzaj zdarzenia</label><select id="f-type" name="type">${options}</select></div>`+field("Godzina","at","datetime-local",toLocalInput(current.at),{required:true})+NIGHT_AMOUNT(current.amount);
    const form= formModal("Edytuj zdarzenie snu",fields,v=>{
      if(!labels[v.type])throw Error("Wybierz prawidłowy rodzaj zdarzenia.");
      const at=v.at===toLocalInput(current.at)?current.at:iso(v.at);checkNightTime(entry,at);
      // The other phone may have added events since this form was opened.
      const live=state.entries.find(x=>x.id===entry.id),events=[...(live?.events||[])],position=events.findIndex(x=>x.type===current.type&&x.at===current.at);
      if(position<0)throw Error("To zdarzenie zostało zmienione na drugim telefonie.");
      events[position]=nightEvent(v.type,at,v.amount);
      replace({...live,events});
      notify("Zapisano zdarzenie snu.");
    });
    $("#night-amount").hidden=current.type!=="feed";
    return form;
  }
  function replace(record){const i=state.entries.findIndex(x=>x.id===record.id);if(i>=0)state.entries[i]=record}
  function deleteEntry(id){const e=state.entries.find(x=>x.id===id);if(!e)return;if(confirm(`Usunąć wpis „${kindName(e)}”? Tej operacji nie można cofnąć.`)){state.entries=state.entries.filter(x=>x.id!==id);persistRender();notify("Usunięto wpis.")}}
  function cloudStateChanged(remote){
    const user=window.OliCloud?.getStatus().user;
    if(user)saveUserBackup(user.uid,state);
    const base=emptyState(),remoteProfile=remote.profile||{},remoteIntegrations=remote.integrations||{},integrations={...base.integrations};
    for(const key of ["whatsappPhone","youtubeUrl","spotifyUrl"]){
      if(typeof remoteIntegrations[key]==="string")integrations[key]=remoteIntegrations[key];
      else if(typeof state.integrations?.[key]==="string")integrations[key]=state.integrations[key];
    }
    state={...state,profile:{name:typeof remoteProfile.name==="string"?remoteProfile.name:"",birthDate:typeof remoteProfile.birthDate==="string"?remoteProfile.birthDate:"",nightMorning:typeof remoteProfile.nightMorning==="string"&&remoteProfile.nightMorning?remoteProfile.nightMorning:"08:00",growthReference:["girls","boys"].includes(remoteProfile.growthReference)?remoteProfile.growthReference:""},integrations,entries:remote.entries||[],timer:remote.timer===undefined?state.timer:remote.timer};
    save();softRender();
  }
  function cloudStatusChanged(status){
    cloudStatus=status;
    softRender();
  }
  async function handleCloudAction(action){
    const cloud=window.OliCloud,s=cloud?.getStatus();
    if(!cloud||!s?.available){notify("Synchronizacja Firebase jest niedostępna.");return}
    try{
      if(action==="reset-password"){
        const email=$("#cloud-email")?.value.trim();if(!email){notify("Najpierw wpisz swój e-mail powyżej.");$("#cloud-email")?.focus();return}
        await cloud.resetPassword(email);notify("Jeśli to konto istnieje, wysłaliśmy link do zmiany hasła. Sprawdź też spam.");return;
      }
      if(action==="create-family"){
        const includeLocal=hasUserData(state)&&confirm("Czy przenieść profil i wszystkie obecne wpisy tego urządzenia do nowej rodziny? Jeśli wybierzesz „Anuluj”, dane pozostaną w kopii lokalnej i można je dodać później.");
        saveUserBackup(s.user.uid,state,true);
        const familyId=await cloud.createFamily(state,includeLocal);
        if(includeLocal)localStorage.setItem(`blisko-imported-v1:${s.user.uid}:${familyId}`,"yes");
        notify("Utworzono rodzinę.");
        return;
      }
      if(action==="create-invite"){
        const invite=await cloud.createInvite();
        lastInviteCode=invite.code;
        modal("Kod zaproszenia",`<p>Przekaż ten kod drugiemu rodzicowi prywatnie. Jest jednorazowy i wygaśnie ${new Intl.DateTimeFormat("pl-PL",{dateStyle:"short",timeStyle:"short"}).format(invite.expiresAt)}.</p><div class="field"><label for="invite-created-code">Kod</label><input id="invite-created-code" value="${esc(invite.code)}" readonly></div><div class="modal-actions"><button class="secondary" data-cloud-action="copy-invite">Kopiuj kod</button><button class="primary" data-close-modal>Gotowe</button></div><p class="muted" style="font-size:12px">Każdy, kto ma ten kod, może dołączyć jako rodzic. Nie publikuj go.</p>`);
        return;
      }
      if(action==="copy-invite"){
        await navigator.clipboard.writeText(lastInviteCode);
        notify("Skopiowano kod zaproszenia.");
        return;
      }
      if(action==="import-local"){
        const raw=localStorage.getItem(backupKey(s.user.uid));
        if(!raw)throw new Error("Nie znaleziono lokalnej kopii do przeniesienia.");
        const backup=JSON.parse(raw);
        if(!confirm(`Dodać ${backup.entries?.length||0} zachowanych lokalnych wpisów do wspólnego dziennika? Istniejące wpisy rodziny nie zostaną zastąpione.`))return;
        await cloud.importLocal(backup);
        localStorage.setItem(`blisko-imported-v1:${s.user.uid}:${s.familyId}`,"yes");
        notify("Dodano zachowane lokalne wpisy do rodziny.");
        return;
      }
      if(action==="sign-out"){
        saveUserBackup(s.user.uid,state,true);
        await cloud.signOut();
        localMode=false;saveLocalMode(false);
        state=emptyState();localStorage.removeItem(STORE);save(false);render();
        notify("Wylogowano. Kopia lokalnych danych została zachowana na tym urządzeniu.");
      }
    }catch(error){notify(error.message||"Nie udało się wykonać tej czynności.")}
  }
  async function handleCloudForm(ev){
    const cloud=window.OliCloud;
    if(ev.target.id==="cloud-auth-form"){
      ev.preventDefault();
      const data=Object.fromEntries(new FormData(ev.target).entries()),action=ev.submitter?.dataset.authAction;
      try{
        if(action==="register"){
          if(data.password!==data.confirmPassword)throw new Error("Hasła nie są takie same.");
          if(data.password.length<8)throw new Error("Hasło musi mieć co najmniej 8 znaków.");
          await cloud.signUp(data.email,data.password);notify("Utworzono konto.");
        }else{
          const user=await cloud.signIn(data.email,data.password);notify("Zalogowano.");
          // The number lives only on this phone, so bring it back after signing out and in again.
          if(!state.integrations.whatsappPhone)try{const phone=JSON.parse(localStorage.getItem(backupKey(user.uid)))?.integrations?.whatsappPhone;if(phone){state.integrations={...state.integrations,whatsappPhone:BabyCore.normalizePhone(phone)};save(false)}}catch{}
        }
        localMode=false;saveLocalMode(false);render();
      }catch(error){notify(error.message||"Nie udało się zalogować.")}
      return true;
    }
    if(ev.target.id==="cloud-join-form"){
      ev.preventDefault();
      const code=new FormData(ev.target).get("code");
      try{
        const s=cloud.getStatus();saveUserBackup(s.user.uid,state,true);
        await cloud.acceptInvite(code);notify("Dołączono do rodziny.");
      }catch(error){notify(error.message||"Nie udało się dołączyć.")}
      return true;
    }
    return false;
  }
  function validateBackup(parsed){
    const d=parsed?.data;if(parsed?.format!=="blisko-backup-v1"||!d?.profile||!Array.isArray(d.entries)||d.entries.length>10000)throw Error("Nieprawidłowa kopia OliLife.");
    if(typeof d.profile.name!=="string"||d.profile.name.length>100||typeof d.profile.birthDate!=="string")throw Error("Nieprawidłowy profil w kopii.");
    const validDate=v=>typeof v==="string"&&Number.isFinite(Date.parse(v));
    const allowed=["feed","water","poop","nap","measurement","night","medicine","temperature","reminder","milestone","bath"];
    for(const e of d.entries){
      if(!e||typeof e!=="object"||typeof e.id!=="string"||e.id.length>120||!allowed.includes(e.kind))throw Error("Kopia zawiera nieznany wpis.");
      if(e.kind==="feed"&&(!["bottle","solid"].includes(e.type)||!validDate(e.time)||typeof e.note!=="string"||e.note.length>2000||e.type==="bottle"&&(!Number.isFinite(Number(e.amount))||Number(e.amount)<1||Number(e.amount)>2000)||e.type==="solid"&&typeof e.name!=="string"))throw Error("Kopia zawiera nieprawidłowe karmienie.");
      if(["water","poop","medicine","temperature","reminder","milestone","bath"].includes(e.kind)&&!validDate(e.time))throw Error("Kopia zawiera nieprawidłową datę.");
      if(e.kind==="water"&&e.amount!=null&&!Number.isFinite(Number(e.amount)))throw Error("Kopia zawiera nieprawidłową ilość wody.");
      if(["medicine","reminder","milestone"].includes(e.kind)&&(typeof e.name!=="string"||e.name.length>100))throw Error("Kopia zawiera nieprawidłową nazwę.");
      if(e.kind==="temperature"&&!Number.isFinite(Number(e.temperature)))throw Error("Kopia zawiera nieprawidłową temperaturę.");
      if(e.kind==="nap"&&(!validDate(e.start)||!validDate(e.end)||!Number.isFinite(Number(e.durationMs))||Number(e.durationMs)<0))throw Error("Kopia zawiera nieprawidłową drzemkę.");
      if(e.kind==="measurement"&&(!validDate(e.measuredAt)||e.weight!=null&&(!Number.isFinite(Number(e.weight))||Number(e.weight)<.1||Number(e.weight)>100)||e.height!=null&&(!Number.isFinite(Number(e.height))||Number(e.height)<1||Number(e.height)>250)))throw Error("Kopia zawiera nieprawidłowy pomiar.");
      if(e.kind==="night"&&(!validDate(e.start)||e.end!==null&&!validDate(e.end)||e.end!==null&&Date.parse(e.end)<=Date.parse(e.start)||Date.parse(e.start)>Date.now()||e.windowStart!=null&&(!validDate(e.windowStart)||Date.parse(e.windowStart)>Date.parse(e.start))||!Array.isArray(e.events)||e.events.length>2000||e.events.some(x=>!["wake","resleep","feed"].includes(x.type)||!validDate(x.at)||x.amount!=null&&!(Number(x.amount)>=1&&Number(x.amount)<=2000))))throw Error("Kopia zawiera nieprawidłowy sen nocny.");
    }
    const integrations={...emptyState().integrations,...d.integrations},profile={...emptyState().profile,...d.profile},settings={...emptyState().settings,...d.settings};
    if(!["","girls","boys"].includes(profile.growthReference))profile.growthReference="";
    if(!["white","green","blue","black"].includes(settings.theme))settings.theme="green";
    if(integrations.whatsappPhone)integrations.whatsappPhone=BabyCore.normalizePhone(integrations.whatsappPhone);
    if(integrations.youtubeUrl){BabyCore.parseYouTubeUrl(integrations.youtubeUrl);if(integrations.youtubeUrl.length>500)throw Error("Link YouTube w kopii jest zbyt długi.")}
    if(integrations.spotifyUrl){BabyCore.parseSpotifyUrl(integrations.spotifyUrl);if(integrations.spotifyUrl.length>500)throw Error("Link Spotify w kopii jest zbyt długi.")}
    return {...emptyState(),...d,timer:null,integrations,profile,settings};
  }
  function handleAction(action,id){
    if(action.startsWith("library-"))return libraryAction(action,id);
    if(action==="home-choose"){const id=$("#home-sensor").value,label=$("#home-label").value.trim()||"pokój";window.OliLifeHome.choose(id,label.slice(0,30));homeAsked=Date.now();render();notify("Zapisano czujnik.");return}
    if(action==="home-change"){const s=homeState();window.OliLifeHome.connect(s.url,"");return}
    if(action==="home-disconnect"){if(confirm("Odłączyć Home Assistant i usunąć token z tego telefonu?")){window.OliLifeHome.disconnect();render()}return}
    if(action==="night-mode")return setNight(true);
    if(action==="voice")return openVoice("",Boolean(window.OliLifeDevice?.listen));
    if(action==="voice-listen")return listenVoice();
    if(action==="members")return openMembers();
    if(action==="stat-prev"||action==="stat-next"){const d=new Date(`${statsDay}T12:00:00`);d.setDate(d.getDate()+(action==="stat-next"?1:-1));statsDay=BabyCore.localDateKey(d);render();return}
    if(action==="night-close")return setNight(false);
    if(action==="night-lullaby"){setNight(false);changeTab("connections");return}
    if(action==="history-add")return historyAdd();
    if(action==="night-past")return pastNightForm();
    if(action==="timer-earlier")return napStartForm();
    if(action==="history-more"){historyDays+=30;render();return}
    if(action==="report")return createReport();
    if(action==="notifications"){window.OliLifeDevice?.requestNotifications();notify("Jeśli okno się nie pojawi, włącz powiadomienia w ustawieniach telefonu.");return}
    if(action==="reminder-done"){const e=state.entries.find(x=>x.id===id);if(e){replace({...e,done:true});persistRender();notify("Oznaczono wizytę jako odbytą.")}return}
    if(action==="night-start-now"){if(!openNightEntry()){startNight();persistRender();notify("Rozpoczęto sen nocny.")}return}
    if(action==="restore-erased"){
      try{const backup=JSON.parse(localStorage.getItem(ERASED_KEY)),known=new Set(state.entries.map(e=>e.id));
        state={...state,profile:state.profile.name?state.profile:backup.profile,integrations:Object.values(state.integrations).some(Boolean)?state.integrations:backup.integrations,entries:[...state.entries,...backup.entries.filter(e=>!known.has(e.id))]};
        localStorage.removeItem(ERASED_KEY);persistRender();notify("Przywrócono usunięte dane.")}catch{notify("Nie udało się odczytać kopii.")}
      return;
    }
    if(action==="torch-toggle"){const s=torchState();if(s){window.OliLifeTorch.setOn(!s.on);setTimeout(()=>{refreshTorch();renderNight()},300)}return}
    if(action==="lullaby-pick"){window.OliLifeLullaby?.pick();return}
    if(action==="lullaby-toggle"){if(lullabyState()?.playing)window.OliLifeLullaby.stop();else window.OliLifeLullaby?.play();setTimeout(()=>{refreshLullaby();renderNight()},300);return}
    if(action==="youtube-load")return openMedia("youtube");
    if(action==="spotify-load")return openMedia("spotify");
    if(["profile","bottle","solid","water","poop","nap","measurement","night","medicine","temperature","reminder","milestone","bath"].includes(action))return actionForm(action);
    if(action==="timer-start"){if(state.timer)return;state.timer={startedAt:new Date().toISOString(),segmentStarted:Date.now(),accumulated:0,running:true};persistRender();return}
    if(action==="timer-pause"&&state.timer?.running){state.timer.accumulated=timerElapsed(state.timer);state.timer.running=false;state.timer.segmentStarted=null;persistRender();return}
    if(action==="timer-resume"&&state.timer&&!state.timer.running){state.timer.running=true;state.timer.segmentStarted=Date.now();persistRender();return}
    if(action==="timer-finish"&&state.timer){try{finishNap()}catch(error){notify(error.message);return}persistRender();notify("Drzemka zapisana.");return}
    if(action==="night-feed"){const n=state.entries.find(x=>x.id===id);if(n)nightFeedForm(n);return}
    if(action==="night-wake"||action==="night-resleep"){const n=state.entries.find(x=>x.id===id);if(!n)return;n.events=n.events||[];n.events.push({type:action==="night-wake"?"wake":"resleep",at:new Date().toISOString()});$("#modal-root").innerHTML="";persistRender();notify(action==="night-wake"?"Zapisano pobudkę.":"Zapisano ponowne zaśnięcie.");return}
    if(action==="night-end"){const n=state.entries.find(x=>x.id===id);if(isStale(n))return nightEndForm(n);if(n){n.end=new Date().toISOString();$("#modal-root").innerHTML="";persistRender();notify("Zakończono zapis snu nocnego.")}return}
    if(action==="export"){const text=JSON.stringify({format:"blisko-backup-v1",exportedAt:new Date().toISOString(),data:state},null,2);if(window.OliLifeDevice?.saveFile){window.OliLifeDevice.saveFile(`olilife-kopia-${todayKey()}.json`,text);return}const blob=new Blob([text],{type:"application/json"}),a=document.createElement("a");a.href=URL.createObjectURL(blob);a.download=`olilife-kopia-${todayKey()}.json`;a.click();URL.revokeObjectURL(a.href);notify("Pobrano kopię danych.");return}
    if(action==="import"){$("#import-file")?.click();return}
    if(action==="erase"){const shared=Boolean(window.OliCloud?.getStatus().familyId);const typed=prompt(`${shared?"To usunie profil i wszystkie wpisy z telefonów całej rodziny.":"To usunie cały profil i wszystkie wpisy."} Aby potwierdzić, wpisz: USUŃ`);if(typed===null)return;if(typed.trim().toUpperCase()!=="USUŃ"){notify("Nie usunięto. Wpisane słowo się nie zgadza.");return}{
      try{localStorage.setItem(ERASED_KEY,JSON.stringify(state))}catch{notify("Nie usunięto, bo brak miejsca na kopię bezpieczeństwa. Najpierw pobierz kopię danych.");return}
      state={...emptyState(),settings:state.settings};persistRender();notify(shared?"Usunięto wspólne dane rodziny.":"Usunięto dane z tego urządzenia.")}}
  }
  document.addEventListener("click",ev=>{
    const tabBtn=ev.target.closest("[data-tab]");if(tabBtn){changeTab(tabBtn.dataset.tab);return}
    const link=ev.target.closest("[data-tab-link]");if(link){changeTab(link.dataset.tabLink);return}
    const local=ev.target.closest("[data-access-action='local']");if(local){localMode=true;saveLocalMode(true);render();return}
    const cloud=ev.target.closest("[data-cloud-action]");if(cloud){handleCloudAction(cloud.dataset.cloudAction);return}
    const spotify=ev.target.closest("[data-spotify-open]");if(spotify){const url=spotify.dataset.spotifyOpen;if(window.OliLifeUpdater?.openSpotify)window.OliLifeUpdater.openSpotify(url);else window.open(url,"_blank","noopener");return}
    const theme=ev.target.closest("[data-theme-choice]");if(theme){const value=theme.dataset.themeChoice;if(["white","green","blue","black"].includes(value)){state.settings={...state.settings,theme:value};applyTheme();persistRender()}return}
    const whoSex=ev.target.closest("[data-who-sex]");if(whoSex){const value=whoSex.dataset.whoSex;if(["girls","boys"].includes(value)){state.profile={...state.profile,growthReference:value};persistRender()}return}
    const napAgo=ev.target.closest("[data-nap-ago]");if(napAgo){$("#f-start").value=toLocalInput(Date.now()-Number(napAgo.dataset.napAgo)*60000);return}
    const statDays=ev.target.closest("[data-stat-days]");if(statDays){statsDays=Number(statDays.dataset.statDays);render();return}
    const statDay=ev.target.closest("[data-stat-day]");if(statDay){statsDay=statDay.dataset.statDay;render();return}
    const member=ev.target.closest("[data-remove-member]");if(member){if(confirm("Usunąć tę osobę z rodziny? Straci dostęp do wspólnego dziennika."))window.OliCloud.removeMember(member.dataset.removeMember).then(()=>{$("#modal-root").innerHTML="";notify("Usunięto z rodziny.")}).catch(error=>notify(error.message));return}
    const act=ev.target.closest("[data-action]");if(act){handleAction(act.dataset.action,act.dataset.id);return}
    const nightEventEdit=ev.target.closest("[data-edit-night-event]");if(nightEventEdit){const e=state.entries.find(x=>x.id===nightEventEdit.dataset.editNightEvent);if(e)nightEventForm(e,Number(nightEventEdit.dataset.eventIndex));return}
    const nightEventDelete=ev.target.closest("[data-delete-night-event]");if(nightEventDelete){const e=state.entries.find(x=>x.id===nightEventDelete.dataset.deleteNightEvent),index=Number(nightEventDelete.dataset.eventIndex);if(!e?.events?.[index])return;if(confirm("Usunąć to zdarzenie snu? Tej operacji nie można cofnąć.")){const target=e.events[index],live=state.entries.find(x=>x.id===e.id);if(live)live.events=(live.events||[]).filter(x=>x.type!==target.type||x.at!==target.at);persistRender();notify("Usunięto zdarzenie snu.")}return}
    const edit=ev.target.closest("[data-edit]");if(edit){const e=state.entries.find(x=>x.id===edit.dataset.edit);if(!e)return;if(e.kind==="feed")actionForm(e.type,e);else actionForm(e.kind,e);return}
    const del=ev.target.closest("[data-delete]");if(del){deleteEntry(del.dataset.delete);return}
    const shift=ev.target.closest("[data-day-shift]");if(shift){const d=new Date(`${selectedDate}T12:00:00`);d.setDate(d.getDate()+Number(shift.dataset.dayShift));selectedDate=BabyCore.localDateKey(d);if(selectedDate>todayKey())selectedDate=todayKey();render();return}
    const metric=ev.target.closest("[data-metric]");if(metric){growthMetric=metric.dataset.metric;render();return}
    if(ev.target.closest("[data-close-modal]")||ev.target.matches("[data-close-overlay]"))$("#modal-root").innerHTML="";
  });
  document.addEventListener("change",ev=>{if(ev.target.id==="f-type"&&$("#night-amount")){$("#night-amount").hidden=ev.target.value!=="feed";return}if(ev.target.id==="stats-days"){statsDays=Math.max(2,Math.min(180,Math.round(Number(ev.target.value))||14));render();return}if(ev.target.id==="night-brightness"){save(false);return}if(ev.target.id==="day-picker"){selectedDate=ev.target.value&&ev.target.value<=todayKey()?ev.target.value:todayKey();render();return}if(ev.target.id==="who-month-slider"){growthMonth=Number(ev.target.value);render()}});
  document.addEventListener("input",ev=>{if(ev.target.id==="voice-text")voicePreview();if(ev.target.id==="night-brightness"){state.settings={...state.settings,nightBrightness:Number(ev.target.value)};applyNightLevel()}if(ev.target.id==="lullaby-volume")window.OliLifeLullaby?.setVolume(Number(ev.target.value));if(ev.target.id==="torch-level"){window.OliLifeTorch?.setLevel(Number(ev.target.value));$("#torch-level-label").textContent=`${ev.target.value} z ${ev.target.max}`}});
  setInterval(()=>{refreshLullaby();refreshTorch();refreshHome();refreshSince();takeDeviceAction();checkNewDay()},1000);
  document.addEventListener("change",ev=>{const file=ev.target.id==="library-file"&&ev.target.files?.[0];if(file)libraryTask("Dodawanie",async progress=>{await window.OliCloud.uploadLullaby(file,library,progress);return "Dodano kołysankę do biblioteki."})});
  document.addEventListener("submit",async ev=>{
    ev.preventDefault();
    if(ev.target.id==="voice-form"){saveVoice();return}
    if(ev.target.id==="home-form"){const data=new FormData(ev.target);window.OliLifeHome?.connect(String(data.get("url")),String(data.get("token")));refreshHome();return}
    if(await handleCloudForm(ev))return;
    if(ev.target.id!=="connections-form")return;
    const values=Object.fromEntries(new FormData(ev.target).entries());
    try{
      const phone=values.whatsappPhone.trim()?BabyCore.normalizePhone(values.whatsappPhone):"";
      const youtube=values.youtubeUrl.trim();
      const spotify=values.spotifyUrl.trim();
      if(youtube){BabyCore.parseYouTubeUrl(youtube);if(youtube.length>500)throw Error("Link YouTube jest zbyt długi.")}
      if(spotify){BabyCore.parseSpotifyUrl(spotify);if(spotify.length>500)throw Error("Link Spotify jest zbyt długi.")}
      state.integrations={whatsappPhone:phone,youtubeUrl:youtube,spotifyUrl:spotify};
      youtubePlayerOpen=spotifyPlayerOpen=false;persistRender();notify("Zapisano skróty. Połączenie wykonujesz w WhatsApp.");
    }catch(error){notify(error.message)}
  });
  $("#profile-shortcut").addEventListener("click",()=>actionForm("profile"));
  $("#modal-root").addEventListener("change",()=>{});
  $("#modal-root").addEventListener("click",()=>{});
  $("#main-content").addEventListener("click",()=>{});
  document.addEventListener("change",async ev=>{if(ev.target.id!=="import-file"||!ev.target.files?.[0])return;try{if(ev.target.files[0].size>5*1024*1024)throw Error("Plik jest zbyt duży (limit 5 MB).");const parsed=JSON.parse(await ev.target.files[0].text()),incoming=validateBackup(parsed),shared=Boolean(window.OliCloud?.getStatus().familyId);if(!confirm(shared?"Import zastąpi wspólny profil i wpisy na wszystkich urządzeniach rodziny. Najpierw pobierz kopię JSON. Kontynuować?":"Import zastąpi dane obecne na tym urządzeniu. Kontynuować?"))return;state=incoming;persistRender();notify("Zaimportowano kopię.")}catch(err){notify(err.message||"Nie udało się wczytać pliku.")}finally{ev.target.value=""}});
  window.addEventListener("keydown",ev=>{if(ev.key==="Escape")$("#modal-root").innerHTML=""});
  if("serviceWorker"in navigator&&location.protocol!=="file:"&&location.hostname!=="localhost"&&!window.Capacitor?.isNativePlatform?.())window.addEventListener("load",()=>navigator.serviceWorker.register("./sw.js").catch(()=>{}));
   applyTheme();
   syncReminders();
   syncWidget();
   render();
  window.OliCloud?.init({onState:cloudStateChanged,onStatus:cloudStatusChanged,onLibrary:list=>{
    library=list;rememberLullabyNames();
    if(tab==="connections")softRender()}});
  setInterval(()=>{if(state.timer?.running&&tab==="today"){const el=$("#timer-display");if(el)el.textContent=BabyCore.formatDuration(timerElapsed(state.timer))}},1000);
})();
