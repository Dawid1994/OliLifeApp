// Numbers behind the "Rytm" tab. Everything is computed on the phone from the parents' own entries.
(function(root){
  const DAY=86400000,ms=value=>Date.parse(value);
  const median=list=>{if(!list.length)return null;const s=[...list].sort((a,b)=>a-b),m=s.length>>1;return s.length%2?s[m]:(s[m-1]+s[m])/2};
  const mean=list=>list.length?list.reduce((a,b)=>a+b,0)/list.length:null;

  function feedTimes(entries,now){
    return entries.flatMap(e=>e.kind==="feed"?[ms(e.time)]:e.kind==="night"?(e.events||[]).filter(x=>x.type==="feed").map(x=>ms(x.at)):[]).filter(t=>Number.isFinite(t)&&t<=now).sort((a,b)=>a-b);
  }
  function sleepIntervals(entries,now){
    const list=[];
    for(const e of entries){
      if(e.kind==="nap"&&ms(e.end)>ms(e.start))list.push({type:"nap",start:ms(e.start),end:ms(e.end)});
      // A night left open for more than a day was forgotten; guessing its end would distort the chart.
      if(e.kind==="night"&&ms(e.start)<=now&&(e.end||now-ms(e.start)<DAY))for(const s of BabyCore.nightSleepSegments(e,now).segments)list.push({type:"night",start:s.start,end:s.end});
    }
    return list;
  }
  // One row per calendar day, newest first, with minutes counted from local midnight.
  function rhythm(entries,days,now=Date.now()){
    const sleep=sleepIntervals(entries,now),feeds=feedTimes(entries,now),rows=[];
    for(let i=0;i<days;i++){
      const from=new Date(now);from.setHours(0,0,0,0);from.setDate(from.getDate()-i);
      const to=new Date(from);to.setDate(to.getDate()+1);
      const a=from.getTime(),b=to.getTime(),minute=t=>Math.min(1440,(t-a)/60000);
      rows.push({
        key:BabyCore.localDateKey(from),
        sleep:sleep.filter(s=>s.end>a&&s.start<b).map(s=>({type:s.type,from:minute(Math.max(a,s.start)),to:minute(Math.min(b,s.end))})),
        feeds:feeds.filter(t=>t>=a&&t<b).map(minute)
      });
    }
    return rows;
  }
  // Daily totals reuse the report's rules, so both screens always show the same numbers.
  function totals(entries,days,now=Date.now()){
    return OliReport.dailyRows(entries,days,now).map(r=>({...r,feeds:r.bottles+r.solids+r.nightFeeds-r.nightBottles,sleepMs:r.napMs+r.nightMs,sleepKnown:r.naps>0||r.nights>0}));
  }
  function averages(rows){
    const past=rows.slice(1),fed=past.filter(r=>r.feeds),bottle=past.filter(r=>r.bottles),slept=past.filter(r=>r.nights),naps=past.filter(r=>r.naps);
    return {days:past.filter(r=>!r.empty).length,feeds:mean(fed.map(r=>r.feeds)),bottleMl:mean(bottle.map(r=>r.bottleMl)),nightMs:mean(slept.map(r=>r.nightMs)),napMs:mean(naps.map(r=>r.napMs)),naps:mean(naps.map(r=>r.naps)),wakes:mean(slept.map(r=>r.wakes))};
  }
  function clockMedian(times,shift=0){
    const minutes=times.map(t=>{const d=new Date(t);return (d.getHours()*60+d.getMinutes()-shift+1440)%1440}),m=median(minutes);
    return m===null?null:Math.round(m+shift)%1440;
  }
  // Usual nap hours: starts closer than 90 minutes belong together; a group needs three days.
  function napHours(entries,since,now){
    const starts=entries.filter(e=>e.kind==="nap"&&ms(e.start)>=since&&ms(e.start)<=now).map(e=>{const d=new Date(e.start);return {minute:d.getHours()*60+d.getMinutes(),day:BabyCore.localDateKey(d)}}).sort((a,b)=>a.minute-b.minute);
    const groups=[];
    for(const s of starts){const g=groups.at(-1);if(g&&s.minute-median(g.map(x=>x.minute))<=90)g.push(s);else groups.push([s])}
    return groups.map(g=>({minute:Math.round(median(g.map(x=>x.minute))),days:new Set(g.map(x=>x.day)).size})).filter(g=>g.days>=3);
  }
  function patterns(entries,days,now=Date.now()){
    const start=new Date(now);start.setHours(0,0,0,0);start.setDate(start.getDate()-days+1);
    const since=start.getTime(),feeds=feedTimes(entries,now).filter(t=>t>=since),gaps=[];
    // Longer gaps usually mean a missing entry rather than a real break.
    for(let i=1;i<feeds.length;i++){const gap=feeds[i]-feeds[i-1];if(gap>=600000&&gap<=8*3600000)gaps.push(gap)}
    const nights=entries.filter(e=>e.kind==="night"&&e.end&&ms(e.start)>=since&&ms(e.end)-ms(e.start)<=16*3600000);
    return {
      feedGapMs:gaps.length>=5?median(gaps):null,
      bedtime:nights.length>=3?clockMedian(nights.map(n=>ms(n.start)),720):null,
      wakeTime:nights.length>=3?clockMedian(nights.map(n=>ms(n.end))):null,
      napHours:napHours(entries,since,now)
    };
  }
  const api={rhythm,totals,averages,patterns,feedTimes,sleepIntervals};
  if(typeof module!=="undefined"&&module.exports)module.exports=api;
  root.OliStats=api;
})(typeof globalThis!=="undefined"?globalThis:this);
