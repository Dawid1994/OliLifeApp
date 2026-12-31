// Builds the printable paediatrician report as a standalone HTML document without scripts.
(function(root){
  const DAY=86400000,OUTSIDE=["reminder","milestone"];
  const esc=value=>String(value??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
  const num=value=>Number.isFinite(Number(value))?Number(value):0;
  const when=value=>new Intl.DateTimeFormat("pl-PL",{day:"2-digit",month:"2-digit",hour:"2-digit",minute:"2-digit"}).format(new Date(value));
  const dayLabel=key=>new Intl.DateTimeFormat("pl-PL",{weekday:"short",day:"2-digit",month:"2-digit"}).format(new Date(`${key}T12:00:00`));

  // Naps and nights count towards the day they ended, the same as in the journal.
  function dayOf(entry){return BabyCore.localDateKey(entry.kind==="night"||entry.kind==="nap"?entry.end||entry.start:entry.time||entry.measuredAt)}

  function dailyRows(entries,days,now){
    const rows=[],fed=BabyCore.nightFeeds(entries).filter(f=>Date.parse(f.time)<=now);
    for(let i=0;i<days;i++){
      const date=new Date(now);date.setHours(12,0,0,0);date.setDate(date.getDate()-i);
      const key=BabyCore.localDateKey(date),list=entries.filter(e=>!OUTSIDE.includes(e.kind)&&dayOf(e)===key),of=kind=>list.filter(e=>e.kind===kind);
      // A feeding is a single moment, so it belongs to its own day even when the night ends later.
      const nightFed=fed.filter(f=>BabyCore.localDateKey(f.time)===key),nightBottles=nightFed.filter(f=>f.amount!==null);
      const bottles=[...of("feed").filter(e=>e.type==="bottle"),...nightBottles],nights=of("night").filter(e=>e.end);
      const nightMath=nights.map(n=>BabyCore.nightSleepSegments(n));
      rows.push({
        key,empty:!list.length&&!nightFed.length,
        bottles:bottles.length,bottleMl:bottles.reduce((sum,e)=>sum+num(e.amount),0),
        solids:of("feed").filter(e=>e.type==="solid").length,
        nightFeeds:nightFed.length,nightBottles:nightBottles.length,
        waterMl:of("water").reduce((sum,e)=>sum+num(e.amount),0),water:of("water").length,
        poop:of("poop").length,
        naps:of("nap").length,napMs:of("nap").reduce((sum,e)=>sum+num(e.durationMs),0),
        nights:nights.length,nightMs:nightMath.reduce((sum,m)=>sum+m.totalSleepMs,0),wakes:nightMath.reduce((sum,m)=>sum+m.wakeCount,0)
      });
    }
    return rows;
  }

  function table(head,rows,empty){
    if(!rows.length)return `<p class="empty">${empty}</p>`;
    return `<table><thead><tr>${head.map(h=>`<th>${h}</th>`).join("")}</tr></thead><tbody>${rows.map(r=>`<tr>${r.map(c=>`<td>${c}</td>`).join("")}</tr>`).join("")}</tbody></table>`;
  }

  function build(state,days,now=Date.now()){
    const start=new Date(now);start.setHours(0,0,0,0);start.setDate(start.getDate()-days+1);
    const at=e=>Date.parse(e.time||e.measuredAt||e.end||e.start);
    const entries=(state.entries||[]).filter(e=>!OUTSIDE.includes(e.kind)&&at(e)<=now);
    const recent=entries.filter(e=>at(e)>=start.getTime()).sort((a,b)=>at(b)-at(a));
    const of=kind=>recent.filter(e=>e.kind===kind);
    const daily=dailyRows(entries,days,now).map(r=>r.empty?[dayLabel(r.key),"—","—","—","—","—","—"]:[
      dayLabel(r.key),
      r.bottles?`${r.bottles} · ${r.bottleMl} ml`:"—",
      [r.solids?`${r.solids} stałe`:"",r.nightFeeds?`${r.nightFeeds} nocne`:""].filter(Boolean).join(", ")||"—",
      r.water?`${r.water}${r.waterMl?` · ${r.waterMl} ml`:""}`:"—",
      r.poop||"—",
      r.naps?`${r.naps} · ${BabyCore.formatDuration(r.napMs)}`:"—",
      r.nights?`${BabyCore.formatDuration(r.nightMs)} · pobudki: ${r.wakes}`:"—"
    ]);
    const birth=state.profile?.birthDate;
    const measurements=entries.filter(e=>e.kind==="measurement").sort((a,b)=>at(b)-at(a)).slice(0,12);
    const notes=recent.filter(e=>e.note&&!["medicine","temperature","measurement"].includes(e.kind));
    const kind={feed:"Karmienie",water:"Woda",poop:"Wypróżnienie",nap:"Drzemka",night:"Sen nocny",bath:"Kąpiel"};
    const date=value=>new Intl.DateTimeFormat("pl-PL",{dateStyle:"long"}).format(new Date(value));
    return `<!doctype html><html lang="pl"><head><meta charset="utf-8"><title>Raport OliLife</title><style>
      @page{size:A4;margin:14mm}body{font:11px/1.45 system-ui,sans-serif;color:#1d2b27;margin:0}h1{font-size:20px;margin:0 0 4px}h2{font-size:14px;margin:18px 0 6px;break-after:avoid}
      p{margin:3px 0}table{width:100%;border-collapse:collapse}th,td{border:1px solid #c9d3ce;padding:4px 6px;text-align:left;vertical-align:top}th{background:#eef3f0}tr{break-inside:avoid}thead{display:table-header-group}.empty,.small{color:#5d6b65}.small{font-size:10px;margin-top:16px}
    </style></head><body>
      <h1>Raport dla pediatry${state.profile?.name?` — ${esc(state.profile.name)}`:""}</h1>
      <p>${birth?`Data urodzenia: ${esc(date(`${birth}T12:00:00`))} · `:""}Okres: ${esc(date(start))} – ${esc(date(now))}</p>
      <h2>Dzień po dniu</h2>${table(["Dzień","Butelki","Posiłki i karmienia nocne","Woda","Wypróżnienia","Drzemki","Sen nocny"],daily,"")}
      <h2>Temperatura</h2>${table(["Data","Temperatura","Uwagi"],of("temperature").map(e=>[esc(when(e.time)),`${esc(num(e.temperature).toLocaleString("pl-PL"))} °C`,esc(e.note)||"—"]),"Brak zapisów w tym okresie.")}
      <h2>Podane leki</h2>${table(["Data","Lek","Ilość","Kto podał","Uwagi"],of("medicine").map(e=>[esc(when(e.time)),esc(e.name),esc(e.dose)||"—",esc(e.by)||"—",esc(e.note)||"—"]),"Brak zapisów w tym okresie.")}
      <h2>Ostatnie pomiary</h2>${table(["Data","Waga","Wzrost","Uwagi"],measurements.map(e=>[esc(when(e.measuredAt)),e.weight?`${esc(num(e.weight).toLocaleString("pl-PL",{maximumFractionDigits:3}))} kg`:"—",e.height?`${esc(num(e.height).toLocaleString("pl-PL",{maximumFractionDigits:3}))} cm`:"—",esc(e.note)||"—"]),"Brak pomiarów.")}
      ${notes.length?`<h2>Notatki rodziców</h2>${table(["Data","Dotyczy","Notatka"],notes.map(e=>[esc(when(at(e))),esc(kind[e.kind]||"Wpis"),esc(e.note)]),"")}`:""}
      <p class="small">Dane wpisane ręcznie przez rodziców w aplikacji OliLife. „—” oznacza brak zapisu, a niekoniecznie brak zdarzenia. Butelki nocne z podaną ilością są wliczone w kolumnę „Butelki”. Drzemki i sen nocny są przypisane do dnia, w którym się zakończyły. Raport nie jest oceną medyczną. Wygenerowano: ${esc(when(now))}.</p>
    </body></html>`;
  }
  const api={build,dailyRows,DAY};
  if(typeof module!=="undefined"&&module.exports)module.exports=api;
  root.OliReport=api;
})(typeof globalThis!=="undefined"?globalThis:this);
