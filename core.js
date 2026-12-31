(function(root){
  function durationMs(start,end){const a=new Date(start).getTime(),b=new Date(end).getTime();if(!Number.isFinite(a)||!Number.isFinite(b)||b<a)throw new Error("Nieprawidłowy zakres czasu.");return b-a}
  function formatDuration(ms){const mins=Math.floor(ms/60000);return `${Math.floor(mins/60)} godz. ${mins%60} min`}
  function napDuration(nap){return durationMs(nap.start,nap.end)}
  function nightSleepSegments(session,asOf=Date.now()){
    const end=session.end?new Date(session.end).getTime():null,start=new Date(session.start).getTime();
    const now=typeof asOf==="number"?asOf:new Date(asOf).getTime(),calculationEnd=end??now;
    if(!Number.isFinite(start)||!Number.isFinite(calculationEnd)||calculationEnd<start)throw new Error("Nieprawidłowy sen nocny.");
    const windowStart=session.windowStart?new Date(session.windowStart).getTime():start;
    if(!Number.isFinite(windowStart)||windowStart>start)throw new Error("Nieprawidłowe okno snu nocnego.");
    const events=(session.events||[]).map(e=>({...e,ms:new Date(e.at).getTime()})).filter(e=>Number.isFinite(e.ms)&&e.ms>=start&&e.ms<=calculationEnd).sort((a,b)=>a.ms-b.ms);
    let sleeping=true,segmentStart=start,total=0;const segments=[];
    for(const ev of events){if(ev.type==="wake"&&sleeping){if(ev.ms>segmentStart){segments.push({start:segmentStart,end:ev.ms,duration:ev.ms-segmentStart});total+=ev.ms-segmentStart} sleeping=false}
      else if(ev.type==="resleep"&&!sleeping){sleeping=true;segmentStart=ev.ms}}
    if(sleeping&&calculationEnd>segmentStart){segments.push({start:segmentStart,end:calculationEnd,duration:calculationEnd-segmentStart});total+=calculationEnd-segmentStart}
    return {windowMs:calculationEnd-windowStart,totalSleepMs:total,segments,wakeCount:events.filter(e=>e.type==="wake").length,active:sleeping&&end===null};
  }
  function validateNumber(value,min,max,label){const n=typeof value==="string"?Number(value.trim().replace(",",".")||NaN):Number(value);if(!Number.isFinite(n)||n<min||n>max)throw new Error(`${label}: wpisz wartość od ${min} do ${max}.`);return n}
  function normalizePhone(value){let digits=String(value||"").replace(/\D/g,"");if(digits.startsWith("00"))digits=digits.slice(2);if(digits.length<8||digits.length>15)throw new Error("Podaj numer WhatsApp z numerem kraju, np. +48 500 000 000.");return digits}
  function parseYouTubeUrl(value){
    let url;try{url=new URL(String(value||""))}catch{throw new Error("Wklej prawidłowy link do filmu lub playlisty YouTube.")}
    if(url.protocol!=="https:"||!["youtube.com","www.youtube.com","m.youtube.com","music.youtube.com","youtu.be","www.youtu.be"].includes(url.hostname.toLowerCase()))throw new Error("Dozwolone są wyłącznie linki https://youtube.com lub https://youtu.be.");
    const list=url.searchParams.get("list");
    if((url.pathname==="/playlist"||list)&&list&&/^[A-Za-z0-9_-]{10,100}$/.test(list))return {type:"playlist",id:list,embedUrl:`https://www.youtube-nocookie.com/embed/videoseries?list=${encodeURIComponent(list)}`,watchUrl:`https://www.youtube.com/playlist?list=${encodeURIComponent(list)}`};
    let id="";
    if(url.hostname.toLowerCase().includes("youtu.be"))id=url.pathname.split("/").filter(Boolean)[0]||"";
    else if(url.pathname==="/watch")id=url.searchParams.get("v")||"";
    else if(/^\/(shorts|embed)\/[A-Za-z0-9_-]{11}$/.test(url.pathname))id=url.pathname.split("/")[2];
    if(!/^[A-Za-z0-9_-]{11}$/.test(id))throw new Error("Nie udało się odczytać identyfikatora filmu lub playlisty YouTube.");
    return {type:"video",id,embedUrl:`https://www.youtube-nocookie.com/embed/${encodeURIComponent(id)}`,watchUrl:`https://www.youtube.com/watch?v=${encodeURIComponent(id)}`};
  }
  function parseSpotifyUrl(value){
    let url;try{url=new URL(String(value||""))}catch{throw new Error("Wklej prawidłowy link Spotify.")}
    if(url.protocol!=="https:"||url.hostname.toLowerCase()!=="open.spotify.com"||url.username||url.password||url.port)throw new Error("Dozwolone są wyłącznie linki https://open.spotify.com.");
    const parts=url.pathname.split("/").filter(Boolean);
    if(parts[0]?.startsWith("intl-"))parts.shift();
    const types=["track","album","playlist","artist","show","episode"];
    if(parts.length!==2||!types.includes(parts[0])||!/^[A-Za-z0-9]{22}$/.test(parts[1]))throw new Error("Wklej link Spotify do utworu, albumu lub playlisty z open.spotify.com.");
    url.hash="";
    return {type:parts[0],id:parts[1],url:url.href};
  }
  function localDateKey(value){const d=new Date(value);if(!Number.isFinite(d.getTime()))return "";return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}-${String(d.getDate()).padStart(2,"0")}`}
  // Feedings recorded during a night; amount is null when nobody entered the millilitres.
  function nightFeeds(entries){return entries.filter(e=>e.kind==="night").flatMap(n=>(n.events||[]).filter(x=>x.type==="feed").map(x=>({time:x.at,amount:Number(x.amount)>0?Number(x.amount):null})))}
  // When did the last feeding happen, and since when is the child asleep or awake? Future entries are ignored.
  function sinceInfo(entries,timer,now=Date.now()){
    const past=value=>{const t=Date.parse(value);return Number.isFinite(t)&&t<=now?t:null},latest=list=>{const known=list.filter(t=>t!==null);return known.length?Math.max(...known):null};
    const nights=entries.filter(e=>e.kind==="night"),events=type=>nights.flatMap(n=>(n.events||[]).filter(x=>type.includes(x.type)));
    const feed=latest([...entries.filter(e=>e.kind==="feed").map(e=>past(e.time)),...events(["feed"]).map(x=>past(x.at))]);
    let sleep=null;
    const open=nights.filter(n=>!n.end&&past(n.start)!==null&&now-past(n.start)<86400000).sort((a,b)=>Date.parse(b.start)-Date.parse(a.start))[0];
    if(timer)sleep={state:"nap",at:past(timer.startedAt)??now};
    else if(open){
      const last=(open.events||[]).filter(x=>x.type!=="feed"&&past(x.at)!==null).sort((a,b)=>Date.parse(b.at)-Date.parse(a.at))[0];
      sleep=last?.type==="wake"?{state:"awake",at:past(last.at)}:{state:"night",at:past(last?.at||open.start)};
    }else{
      const at=latest(entries.filter(e=>(e.kind==="nap"||e.kind==="night")&&e.end).map(e=>past(e.end)));
      if(at!==null)sleep={state:"awake",at};
    }
    return {feed,sleep};
  }
  const api={nightFeeds,sinceInfo,durationMs,formatDuration,napDuration,nightSleepSegments,validateNumber,normalizePhone,parseYouTubeUrl,parseSpotifyUrl,localDateKey};
  if(typeof module!=="undefined"&&module.exports)module.exports=api;
  root.BabyCore=api;
})(typeof globalThis!=="undefined"?globalThis:this);
