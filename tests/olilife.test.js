// Run with: node --test tests/olilife.test.js
const test=require("node:test"),assert=require("node:assert/strict");
const core=require("../core.js"),report=require("../report.js"),voice=require("../voice.js"),stats=require("../stats.js");

const NOW=new Date(2026,11,30,15,0).getTime();
const at=(day,hour,minute=0)=>new Date(2026,11,day,hour,minute).toISOString();
const one=text=>{const items=voice.parse(text,NOW);assert.equal(items.length,1,text);return items[0]};
const entry=(text,expected)=>{const item=one(text);assert.equal(item.type,"entry",`${text}: ${item.message||item.command}`);for(const key in expected)assert.deepEqual(item.entry[key],expected[key],`${text}: ${key}`)};
const command=(text,name)=>assert.equal(one(text).command,name,text);

test("voice: bottles, amounts and times",()=>{
  entry("butelka 120",{kind:"feed",type:"bottle",amount:120,time:at(30,15)});
  entry("Butelka 120 ml o 14:20",{amount:120,time:at(30,14,20)});
  entry("butelka sto dwadzieścia o czternastej dwadzieścia",{amount:120,time:at(30,14,20)});
  entry("o 14 mleko 90 ml",{amount:90,time:at(30,14)});
  entry("karmienie 150 ml pół godziny temu",{amount:150,time:at(30,14,30)});
  entry("butelka 100 o 22",{amount:100,time:at(29,22)});
  entry("wczoraj o 9:15 butelka 80",{amount:80,time:at(29,9,15)});
  entry("woda 50 mililitrów 10 minut temu",{kind:"water",amount:50,time:at(30,14,50)});
});
test("voice: health and other entries",()=>{
  entry("temperatura 37,5",{kind:"temperature",temperature:37.5});
  entry("temperatura trzydzieści siedem i pięć",{temperature:37.5});
  entry("gorączka 38 i pół",{temperature:38.5});
  entry("podałam ibuprofen 2,5 ml o 13:10",{kind:"medicine",name:"Ibuprofen",dose:"2,5 ml",time:at(30,13,10)});
  entry("lek witamina D 1 kropla",{name:"Witamina D",dose:"1 kropla"});
  entry("waga 7,5 kg wzrost 68 cm",{kind:"measurement",weight:7.5,height:68});
  assert.equal(voice.parse("waga 7,5 kg i wzrost 68 cm",NOW).length,2);
  entry("butelka o 14 120 ml",{amount:120,time:at(30,14)});
  entry("butelka o 14:50 90 ml",{amount:90,time:at(30,14,50)});
  entry("kąpiel o 14:10",{kind:"bath",time:at(30,14,10)});
  entry("wykąpana wczoraj o 19",{kind:"bath",time:at(29,19)});
  entry("kupa miękka",{kind:"poop",consistency:"miękka"});
  entry("zjadła kaszkę z bananem",{type:"solid",name:"Kaszkę z bananem"});
  entry("posiłek kaszka i banan",{name:"Kaszka i banan"});
  entry("drzemka od 10 do 11:30",{kind:"nap",start:at(30,10),end:at(30,11,30),durationMs:5400000});
  entry("pierwszy raz usiadła sama",{kind:"milestone",name:"Pierwszy raz usiadła sama"});
});
test("voice: commands, several entries and refusals",()=>{
  command("zasnęła","asleep");command("obudził się","woke");command("koniec nocy","night-end");command("zasnęła na noc","night-start");
  command("włącz kołysankę","lullaby-on");command("zatrzymaj kołysankę","lullaby-off");command("wyłącz latarkę","torch-off");command("karmienie","night-feed");
  assert.equal(one("obudził się o 14:40").time,Date.parse(at(30,14,40)));
  assert.deepEqual(voice.parse("butelka 120 i kupa",NOW).map(i=>i.entry.kind),["feed","poop"]);
  for(const text of ["butelka","lek","temperatura 12","jaka jest pogoda","waga 700 kg"])assert.equal(one(text).type,"error",text);
  assert.deepEqual(voice.parse("  ",NOW),[]);
});

const nap=(day,from,to)=>({id:`n${day}${from}`,kind:"nap",start:at(day,from),end:at(day,to),durationMs:(to-from)*3600000,note:""});
const night=(day,from,to,events=[])=>({id:`s${day}`,kind:"night",start:at(day,from),windowStart:at(day,19),end:at(day+1,to),events});
const bottle=(day,hour)=>({id:`b${day}${hour}`,kind:"feed",type:"bottle",amount:100,time:at(day,hour),note:""});
const data=[25,26,27,28,29].flatMap(d=>[nap(d,10,11),nap(d,14,15),night(d,20,6,[{type:"wake",at:at(d+1,2)},{type:"feed",at:at(d+1,2)},{type:"resleep",at:at(d+1,3)}]),bottle(d,7),bottle(d,12),bottle(d,18)]);

test("stats: totals agree with the report and averages skip today",()=>{
  const rows=stats.totals(data,7,NOW);
  assert.equal(rows[0].key,"2026-12-30");assert.equal(rows[0].nightMs,9*3600000);assert.equal(rows[0].wakes,1);
  assert.equal(rows[1].bottleMl,300);assert.equal(rows[1].napMs,2*3600000);
  assert.equal(stats.averages(rows).bottleMl,300);assert.equal(stats.averages(rows).nightMs,9*3600000);
});
test("night bottles count once, on the day they were given",()=>{
  const night={id:"x",kind:"night",start:at(28,20),end:at(29,6),events:[{type:"feed",at:at(28,23),amount:90},{type:"feed",at:at(29,3),amount:110},{type:"feed",at:at(29,5)}]};
  const rows=stats.totals([night,bottle(29,12)],3,NOW);
  assert.deepEqual([rows[1].bottles,rows[1].bottleMl,rows[1].nightFeeds,rows[1].feeds],[2,210,2,3]);
  assert.deepEqual([rows[2].bottles,rows[2].bottleMl,rows[2].feeds],[1,90,1]);
});
test("stats: rhythm splits a night at midnight",()=>{
  const rows=stats.rhythm(data,2,NOW);
  assert.deepEqual(rows[1].sleep.filter(s=>s.type==="night").map(s=>[s.from,s.to]),[[0,120],[180,360],[1200,1440]]);
  assert.deepEqual(rows[1].feeds,[120,420,720,1080]);
});
test("stats: usual times need enough days and a forgotten night is ignored",()=>{
  const p=stats.patterns(data,7,NOW);
  assert.equal(p.bedtime,1200);assert.equal(p.wakeTime,360);assert.deepEqual(p.napHours.map(g=>g.minute),[600,840]);
  assert.equal(stats.patterns(data.slice(0,6),7,NOW).bedtime,null);
  assert.deepEqual(stats.sleepIntervals([{kind:"night",start:at(28,20),end:null,events:[]}],NOW),[]);
});
test("core: decimals accept a comma or a dot",()=>{
  assert.equal(core.validateNumber("7,5",.1,100,"Waga"),7.5);assert.equal(core.validateNumber(" 7.45 ",.1,100,"Waga"),7.45);assert.equal(core.validateNumber("120",1,2000,"Ilość"),120);
  for(const bad of ["","7,5,5","abc","0"])assert.throws(()=>core.validateNumber(bad,.1,100,"Waga"),undefined,bad);
});
test("core: since info",()=>{
  const info=core.sinceInfo([bottle(30,12),nap(30,13,14)],null,NOW);
  assert.equal(info.feed,Date.parse(at(30,12)));assert.deepEqual(info.sleep,{state:"awake",at:Date.parse(at(30,14))});
});
test("report: escapes text and leaves reminders out",()=>{
  const html=report.build({profile:{name:"<b>"},entries:[{id:"m",kind:"medicine",name:"<script>",time:at(30,10)},{id:"r",kind:"reminder",name:"SEKRET",time:at(30,10)}]},7,NOW);
  assert.ok(!html.includes("<script>"));assert.ok(html.includes("&lt;script&gt;"));assert.ok(!html.includes("SEKRET"));
});
