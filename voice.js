// Turns a spoken or typed Polish sentence into journal entries. It never saves anything itself.
(function(root){
  const PLAIN={"ą":"a","ć":"c","ę":"e","ł":"l","ń":"n","ó":"o","ś":"s","ź":"z","ż":"z"};
  // Length is preserved, so positions found here can be used on the original text.
  const plain=text=>text.toLowerCase().replace(/[ąćęłńóśźż]/g,c=>PLAIN[c]);
  const NUMBERS={
    jeden:1,jedna:1,jedno:1,dwa:2,dwie:2,trzy:3,cztery:4,piec:5,szesc:6,siedem:7,osiem:8,dziewiec:9,dziesiec:10,jedenascie:11,dwanascie:12,trzynascie:13,czternascie:14,pietnascie:15,szesnascie:16,siedemnascie:17,osiemnascie:18,dziewietnascie:19,
    dwadziescia:20,trzydziesci:30,czterdziesci:40,piecdziesiat:50,szescdziesiat:60,siedemdziesiat:70,osiemdziesiat:80,dziewiecdziesiat:90,sto:100,dwiescie:200,trzysta:300,czterysta:400,piecset:500,
    pierwszej:1,drugiej:2,trzeciej:3,czwartej:4,piatej:5,szostej:6,siodmej:7,osmej:8,dziewiatej:9,dziesiatej:10,jedenastej:11,dwunastej:12,trzynastej:13,czternastej:14,pietnastej:15,szesnastej:16,siedemnastej:17,osiemnastej:18,dziewietnastej:19,dwudziestej:20
  };
  const size=n=>n>=100?100:n>=20?10:1;
  function digits(text){
    const out=[];let sum=null,last=0;
    const flush=()=>{if(sum!==null){out.push(String(sum));sum=null}};
    for(const word of text.trim().split(/\s+/)){
      const match=/^(.*?)([.,!?]*)$/.exec(word),value=NUMBERS[plain(match[1])];
      if(value===undefined){flush();out.push(word);continue}
      // "sto dwadzieścia" adds up; "czternastej dwadzieścia" is an hour followed by minutes.
      if(sum!==null&&size(value)<size(last)&&!(size(last)===10&&value>9))sum+=value;else{flush();sum=value}
      last=value;if(match[2]){out.push(sum+match[2]);sum=null}
    }
    flush();
    return out.join(" ").replace(/(\d+) i p[oó][lł](?![a-ząćęłńóśźż])/gi,"$1,5");
  }
  const number=text=>Number(text.replace(",","."));

  function clock(hour,minute,now,yesterday){
    const h=Number(hour),m=Number(minute||0);if(h>23||m>59)return null;
    const date=new Date(now);date.setHours(h,m,0,0);
    if(yesterday||date.getTime()>now+60000)date.setDate(date.getDate()-1);
    return date.getTime();
  }
  // Returns the time and the sentence with the time words removed.
  function takeTime(text,now){
    const source=plain(text),rules=[
      [/\b(?:pol godziny|polgodziny) temu\b/,()=>now-30*60000],
      [/\b(?:poltorej|1,5) godziny temu\b/,()=>now-90*60000],
      [/\bgodzine temu\b/,()=>now-3600000],
      [/\b(\d{1,2}) godzin\w* temu\b/,m=>now-Number(m[1])*3600000],
      [/\b(\d{1,3}) ?min\w* temu\b/,m=>now-Number(m[1])*60000],
      [/\b(?:przed chwila|teraz)\b/,()=>now],
      [/\b(wczoraj )?o(?: godzinie)? (\d{1,2})(?:[:. ]([0-5]\d))?(?![\d,])(?! ?(?:ml|mg|kg|cm|mililit\w*|stop\w*)\b)/,m=>clock(m[2],m[3],now,m[1])]
    ];
    for(const [pattern,at] of rules){
      const match=pattern.exec(source);if(!match)continue;
      const time=at(match);if(time===null)continue;
      return {time,text:(text.slice(0,match.index)+" "+text.slice(match.index+match[0].length)).replace(/\s+/g," ").trim(),given:true};
    }
    return {time:now,text,given:false};
  }
  const capital=text=>text.charAt(0).toUpperCase()+text.slice(1);
  // Removes the words matched on the plain text from the original, keeping Polish letters elsewhere.
  function without(text,pattern){
    let result=text;
    for(let match;(match=pattern.exec(plain(result)));)result=result.slice(0,match.index)+" "+result.slice(match.index+match[0].length);
    return result.replace(/\s+/g," ").replace(/^[\s,.:–-]+|[\s,.:–-]+$/g,"");
  }
  const entry=(kind,data)=>({type:"entry",entry:{kind,...data}});
  const need=message=>({type:"error",message});

  function parseOne(input,now){
    const text=input.trim(),all=plain(text);if(!text)return null;
    const command=(name,time=null)=>({type:"command",command:name,time});

    if(/\bkolysank/.test(all))return command(/\b(wylacz|zatrzym|stop|koniec)/.test(all)?"lullaby-off":"lullaby-on");
    if(/\blatark/.test(all))return command(/\b(wylacz|zgas|stop)/.test(all)?"torch-off":"torch-on");
    if(/\btryb nocny\b/.test(all))return command("night-mode");

    const range=/\bod (\d{1,2})(?:[:. ]([0-5]\d))? do (\d{1,2})(?:[:. ]([0-5]\d))?\b/.exec(all);
    if(range&&/\b(drzemk|spal|spi)/.test(all)){
      const end=clock(range[3],range[4],now,/\bwczoraj\b/.test(all));let start=end===null?null:clock(range[1],range[2],end);
      if(start===null||end===null||start>=end)return need("Nie rozumiem godzin drzemki. Powiedz np. „drzemka od 10 do 11:30”.");
      return entry("nap",{start:new Date(start).toISOString(),end:new Date(end).toISOString(),durationMs:end-start,note:""});
    }

    const taken=takeTime(text,now),rest=taken.text,words=plain(rest),time=new Date(taken.time).toISOString(),at=taken.given?taken.time:null;
    if(/\bpierwszy raz\b/.test(words))return entry("milestone",{time,name:capital(rest).slice(0,100),note:""});
    if(/\bkoniec (nocy|snu)\b/.test(words))return command("night-end",at);
    if(/\b(sen nocny|na noc|zaczyna noc|poczatek nocy|dobranoc)\b/.test(words))return command("night-start",at);
    if(/\b(pobudka|obudzil\w*|wstal\w*|koniec drzemki)\b/.test(words))return command("woke",at);

    if(/\b(temperatur|goraczk|stopni)/.test(words)){
      const match=/(\d{2})(?:[.,]| i | )?(\d)?\b/.exec(words),value=match?Number(`${match[1]}.${match[2]||0}`):0;
      return value>=30&&value<=45?entry("temperature",{time,temperature:value,note:""}):need("Podaj temperaturę, np. „temperatura 37,5”.");
    }
    const weight=/(\d+(?:[.,]\d+)?) ?(?:kg|kilo\w*)/.exec(words)||/\b(?:waga|wazy) (\d+(?:[.,]\d+)?)/.exec(words);
    const height=/(\d+(?:[.,]\d+)?) ?(?:cm|centymetr\w*)/.exec(words)||/\b(?:wzrost|mierzy) (\d+(?:[.,]\d+)?)/.exec(words);
    if(weight||height){
      const kg=weight?number(weight[1]):null,cm=height?number(height[1]):null;
      if(kg!==null&&(kg<.1||kg>100)||cm!==null&&(cm<1||cm>250))return need("Ten pomiar wygląda na pomyłkę. Powiedz np. „waga 7,5 kg”.");
      return entry("measurement",{measuredAt:time,weight:kg,height:cm,note:""});
    }

    if(/\b(kapiel\w*|kapal\w*|wykapa\w*)\b/.test(words))return entry("bath",{time,note:""});
    const bottle=/\b(butel\w*|mlek\w*|mieszank\w*|karmieni\w*|nakarm\w*)\b/.test(words),medicine=/\b(lek|leki|lekarstw\w*|syrop\w*|czopek|czopki|witamin\w*|ibuprofen\w*|paracetamol\w*|nurofen\w*|ibufen\w*|pedicetamol\w*|espumisan\w*)\b/.test(words);
    if(medicine&&!bottle){
      const dose=/(\d+(?:[.,]\d+)?) ?(ml|mg|g|krop\w*|tablet\w*|czop\w*|saszet\w*|sztuk\w*)\b/.exec(words);
      let name=dose?rest.slice(0,dose.index)+" "+rest.slice(dose.index+dose[0].length):rest;
      name=without(name,/\b(lek|leki|lekarstwo|podal\w*|dal[ae]m|dostal\w*|wzi[ea]l\w*)\b/);
      return name?entry("medicine",{time,name:capital(name).slice(0,100),dose:dose?rest.slice(dose.index,dose.index+dose[0].length):"",by:"",note:""}):need("Podaj nazwę leku, np. „lek ibuprofen 2,5 ml”.");
    }
    if(/\b(kup[aeyk]\w*|wyproznieni\w*)\b/.test(words)&&!/\bkupi\w*/.test(words)){
      const consistency=/\bmiekk/.test(words)?"miękka":/\btward/.test(words)?"twarda":/\bprawidlow/.test(words)?"prawidłowa":"inna";
      return entry("poop",{time,consistency,note:""});
    }
    const amount=/(\d{1,4}) ?(?:ml|mililit\w*)?\b/.exec(words),ml=amount?Number(amount[1]):null;
    if(/\b(wod[aeyk]\w*)\b/.test(words)&&!bottle)return ml!==null&&(ml<1||ml>2000)?need("Podaj ilość wody od 1 do 2000 ml."):entry("water",{time,amount:ml,note:""});
    if(/\b(posilek|zjadl\w*|sniadani\w*|obiad\w*|kolacj\w*|deser\w*|podwieczor\w*|kaszk\w*|sloicz\w*|zup\w*)\b/.test(words)){
      const name=without(rest,/\b(posilek|zjadl\w*)\b/);
      return name?entry("feed",{type:"solid",time,name:capital(name).slice(0,200),note:""}):need("Powiedz, co dziecko zjadło, np. „posiłek kaszka z bananem”.");
    }
    if(bottle||/\d ?ml\b/.test(words)){
      if(ml!==null)return ml>=1&&ml<=2000?entry("feed",{type:"bottle",time,amount:ml,note:""}):need("Podaj ilość mleka od 1 do 2000 ml.");
      return /\b(karmieni\w*|nakarm\w*)\b/.test(words)?command("night-feed",at):need("Podaj ilość, np. „butelka 120”.");
    }
    if(/\b(drzemk\w*|zasnel\w*|zasnal\w*|usnel\w*|usnal\w*|spi)\b/.test(words))return command("asleep",at);
    return null;
  }

  function parse(input,now=Date.now()){
    const text=digits(String(input||"").replace(/[„”"!?]/g," "));if(!text.trim())return [];
    // Split only when every part makes sense by itself, so "kaszka i banan" stays one meal.
    const parts=text.split(/,\s+|\s+(?:oraz|a potem|potem|i)\s+/i).filter(part=>part.trim());
    if(parts.length>1){const items=parts.map(part=>parseOne(part,now));if(items.every(item=>item&&item.type!=="error"))return items}
    const item=parseOne(text,now);return item?[item]:[need("Nie rozumiem. Spróbuj np. „butelka 120 o 14:20”.")];
  }
  const api={parse,digits};
  if(typeof module!=="undefined"&&module.exports)module.exports=api;
  root.OliVoice=api;
})(typeof globalThis!=="undefined"?globalThis:this);
