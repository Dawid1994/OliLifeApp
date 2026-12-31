(() => {
  const clone = value => JSON.parse(JSON.stringify(value));
  const emptyProfile = () => ({name:"",birthDate:"",nightMorning:"08:00",growthReference:""});
  // The WhatsApp number is not shared: each parent stores the other one's number on their own phone.
  const emptyIntegrations = () => ({youtubeUrl:"",spotifyUrl:""});
  const profileFields = ["name","birthDate","nightMorning","growthReference"];
  const integrationFields = ["youtubeUrl","spotifyUrl"];
  function normalizedProfile(source){
    const out={...emptyProfile(),...emptyIntegrations()};
    if(!source||typeof source!=="object")return out;
    for(const key of [...profileFields,...integrationFields])if(typeof source[key]==="string")out[key]=source[key];
    return out;
  }
  function profileFromState(state){
    const out=normalizedProfile(state?.profile),integrations=state?.integrations||{};
    for(const key of integrationFields)if(typeof integrations[key]==="string")out[key]=integrations[key];
    return out;
  }
  const status = {available:false,user:null,familyId:null,role:null,familyLookup:false,ready:false,error:"",persistence:"pending"};
  let auth=null, db=null, callbacks={}, stopProfile=null, stopEntries=null, stopTimer=null, stopLibrary=null, stopMember=null;
  let lastSnapshot=null, generation=0;

  function emitStatus(){callbacks.onStatus?.({...status})}
  function cleanError(error){
    const code=String(error?.code||"").replace(/^auth\/|^firestore\//,"");
    const messages={
      "email-already-in-use":"To konto e-mail jest już zarejestrowane.",
      "invalid-email":"Wpisz prawidłowy adres e-mail.",
      "weak-password":"Hasło jest zbyt słabe. Użyj co najmniej 8 znaków.",
      "invalid-credential":"Nieprawidłowy e-mail lub hasło.",
      "user-not-found":"Nie znaleziono konta dla tego adresu.",
      "wrong-password":"Nieprawidłowy e-mail lub hasło.",
      "too-many-requests":"Za dużo prób. Spróbuj ponownie później.",
      "network-request-failed":"Brak połączenia z internetem.",
      "permission-denied":"Brak dostępu. Sprawdź logowanie i wdrożone reguły Firestore.",
      "not-found":"Ten wpis został już usunięty na drugim telefonie.",
      "resource-exhausted":"Wykorzystano dzienny lub całkowity limit Firebase. Spróbuj później.",
      "unavailable":"Firebase jest chwilowo niedostępny. Zapis lokalny nadal działa."
    };
    return messages[code]||error?.message||"Nie udało się połączyć z Firebase.";
  }
  function clearFamilyListeners(){
    generation++;
    stopProfile?.();stopEntries?.();stopTimer?.();stopLibrary?.();stopMember?.();stopMember=null;stopProfile=null;stopEntries=null;stopTimer=null;stopLibrary=null;
    callbacks.onLibrary?.([],false);
    lastSnapshot=null;status.familyId=null;status.ready=false;
  }
  // The owner removed this account from the family; offer joining again instead of loading forever.
  function accessLost(){clearFamilyListeners();status.role=null;status.error="To konto nie ma już dostępu do rodziny. Poproś o nowy kod zaproszenia.";emitStatus()}
  function docPath(familyId){return db.collection("families").doc(familyId)}
  function normalizedTimer(source){
    if(!source||source.active===false||typeof source.startedAt!=="string")return null;
    return {startedAt:source.startedAt,segmentStarted:typeof source.segmentStarted==="number"?source.segmentStarted:null,accumulated:Number(source.accumulated)||0,running:source.running===true};
  }
  // timer is undefined when the family has never shared one; the device then keeps its own.
  function emitRemote(profile,integrations,entries,timer,expectedGeneration){
    if(expectedGeneration!==generation)return;
    const normalized=normalizedProfile(profile),remoteIntegrations={};
    for(const key of integrationFields)remoteIntegrations[key]=typeof integrations?.[key]==="string"?integrations[key]:null;
    const snapshot={profile:normalized,integrations:remoteIntegrations,entries:entries||[],timer};
    lastSnapshot=clone({profile:normalized,entries:entries||[],timer:timer??null});
    status.ready=true;status.error="";
    emitStatus();
    callbacks.onState?.(snapshot);
  }
  function watchFamily(familyId){
    clearFamilyListeners();
    const currentGeneration=generation;
    status.familyId=familyId;status.ready=false;emitStatus();
    let profile=emptyProfile(),integrations={},entries=[],timer,profileReady=false,entriesReady=false,timerReady=false;
    const publish=()=>{if(profileReady&&entriesReady&&timerReady)emitRemote(profile,integrations,entries,timer,currentGeneration)};
    stopProfile=docPath(familyId).collection("shared").doc("profile").onSnapshot(
      snapshot=>{
        const data=snapshot.exists?snapshot.data():{};
        profile={...emptyProfile(),...data};integrations={};
        for(const key of integrationFields)integrations[key]=typeof data[key]==="string"?data[key]:null;
        profileReady=true;publish();
      },
      error=>{status.error=cleanError(error);emitStatus()}
    );
    stopEntries=docPath(familyId).collection("entries").onSnapshot(
      snapshot=>{
        entries=snapshot.docs.map(doc=>({...doc.data(),id:doc.id})).filter(entry=>entry.deleted!==true);
        entriesReady=true;publish();
      },
      error=>{if(currentGeneration!==generation)return;if(error.code==="permission-denied"){accessLost();return}status.error=cleanError(error);emitStatus()}
    );
    stopTimer=docPath(familyId).collection("shared").doc("timer").onSnapshot(
      snapshot=>{timer=snapshot.exists?normalizedTimer(snapshot.data()):undefined;timerReady=true;publish()},
      error=>{timerReady=true;status.error=cleanError(error);publish();emitStatus()}
    );
    stopMember=docPath(familyId).collection("members").doc(status.user.uid).onSnapshot({includeMetadataChanges:true},
      snapshot=>{if(currentGeneration===generation&&!snapshot.exists&&!snapshot.metadata.fromCache)accessLost()},
      error=>{if(currentGeneration===generation&&error.code==="permission-denied")accessLost()}
    );
    stopLibrary=docPath(familyId).collection("lullabies").onSnapshot({includeMetadataChanges:true},
      snapshot=>{if(currentGeneration===generation)callbacks.onLibrary?.(snapshot.docs.map(doc=>({...doc.data(),id:doc.id})),!snapshot.metadata.fromCache)},
      error=>{status.error=cleanError(error);emitStatus()}
    );
  }
  async function loadFamilyForUser(user){
    clearFamilyListeners();
    status.user=user;status.role=null;status.familyLookup=Boolean(user);status.error="";emitStatus();
    if(!user)return;
    try{
      const membership=await db.collection("users").doc(user.uid).get();
      if(!status.user||status.user.uid!==user.uid)return;
      const familyId=membership.exists?membership.data().familyId:null;
      status.familyLookup=false;
      if(familyId){
        status.familyId=familyId;
        const member=await docPath(familyId).collection("members").doc(user.uid).get();
        if(!status.user||status.user.uid!==user.uid)return;
        status.role=member.exists?member.data().role:null;
        watchFamily(familyId);
      }else emitStatus();
    }catch(error){status.familyLookup=false;if(error?.code==="permission-denied"){accessLost();return}status.error=cleanError(error);emitStatus()}
  }
  async function listMembers(){
    if(!status.familyId)throw new Error("Najpierw połącz konto z rodziną.");
    const snapshot=await docPath(status.familyId).collection("members").get();
    return snapshot.docs.map(doc=>({uid:doc.id,role:doc.data().role,joinedAt:doc.data().joinedAt?.toDate?.()||null}));
  }
  async function removeMember(uid){
    if(status.role!=="owner"||uid===status.user?.uid)throw new Error("Tylko osoba, która utworzyła rodzinę, może usuwać innych.");
    await docPath(status.familyId).collection("members").doc(uid).delete();
  }
  function init(handlers={}){
    callbacks=handlers;
    if(!window.firebase||!window.OLILIFE_FIREBASE_CONFIG){
      status.error="Firebase nie został załadowany. Aplikacja lokalna nadal działa.";
      emitStatus();return;
    }
    try{
      if(!firebase.apps.length)firebase.initializeApp(window.OLILIFE_FIREBASE_CONFIG);
      auth=firebase.auth();db=firebase.firestore();status.available=true;
      db.enablePersistence({synchronizeTabs:true}).then(
        ()=>{status.persistence="enabled";emitStatus()},
        error=>{status.persistence=error.code==="failed-precondition"?"another-tab":"unavailable";emitStatus()}
      );
      auth.onAuthStateChanged(user=>{loadFamilyForUser(user)});
      window.addEventListener("online",()=>{status.error="";emitStatus()});
      window.addEventListener("offline",()=>emitStatus());
      emitStatus();
    }catch(error){status.error=cleanError(error);emitStatus()}
  }
  async function signUp(email,password){
    const result=await auth.createUserWithEmailAndPassword(email.trim(),password);
    return result.user;
  }
  async function signIn(email,password){
    const result=await auth.signInWithEmailAndPassword(email.trim(),password);
    return result.user;
  }
  async function signOut(){await auth.signOut()}
  async function resetPassword(email){auth.languageCode="pl";await auth.sendPasswordResetEmail(email.trim())}
  async function createFamily(snapshot,includeLocal){
    if(!status.user)throw new Error("Najpierw zaloguj się.");
    if(status.familyId)throw new Error("To konto jest już połączone z rodziną.");
    const familyRef=db.collection("families").doc(),uid=status.user.uid;
    const profile=includeLocal?profileFromState(snapshot):normalizedProfile(null);
    const base=db.batch();
    base.set(familyRef,{ownerUid:uid,createdAt:firebase.firestore.FieldValue.serverTimestamp()});
    base.set(familyRef.collection("members").doc(uid),{uid,role:"owner",joinedAt:firebase.firestore.FieldValue.serverTimestamp()});
    base.set(db.collection("users").doc(uid),{familyId:familyRef.id});
    await base.commit();
    await familyRef.collection("shared").doc("profile").set(profile);
    if(includeLocal){
      if(snapshot.entries?.length)await importEntries(familyRef.id,snapshot.entries);
      await familyRef.collection("migrations").doc(uid).set({
        entryCount:(snapshot.entries||[]).length,
        importedAt:firebase.firestore.FieldValue.serverTimestamp()
      });
    }
    status.role="owner";
    watchFamily(familyRef.id);
    return familyRef.id;
  }
  async function acceptInvite(code){
    if(!status.user)throw new Error("Najpierw zaloguj się.");
    if(status.familyId)throw new Error("To konto jest już połączone z rodziną.");
    const inviteId=String(code||"").trim().toLowerCase();
    if(!/^[a-f0-9]{48}$/.test(inviteId))throw new Error("Kod zaproszenia ma nieprawidłowy format.");
    const uid=status.user.uid,inviteRef=db.collection("invites").doc(inviteId);
    await db.runTransaction(async transaction=>{
      const invite=await transaction.get(inviteRef);
      if(!invite.exists)throw new Error("Nie znaleziono zaproszenia.");
      const data=invite.data();
      if(data.usedBy)throw new Error("To zaproszenie zostało już wykorzystane.");
      if(!data.expiresAt||data.expiresAt.toMillis()<=Date.now())throw new Error("Zaproszenie wygasło.");
      const familyRef=docPath(data.familyId);
      transaction.update(inviteRef,{usedBy:uid});
      transaction.set(familyRef.collection("members").doc(uid),{
        uid,role:"parent",inviteId,joinedAt:firebase.firestore.FieldValue.serverTimestamp()
      });
      transaction.set(db.collection("users").doc(uid),{familyId:data.familyId});
    });
    const membership=await db.collection("users").doc(uid).get();
    status.role="parent";
    watchFamily(membership.data().familyId);
  }
  async function createInvite(){
    if(!status.user||!status.familyId)throw new Error("Najpierw utwórz rodzinę.");
    const bytes=crypto.getRandomValues(new Uint8Array(24));
    const code=Array.from(bytes,b=>b.toString(16).padStart(2,"0")).join("");
    const expiresAt=new Date(Date.now()+24*60*60*1000);
    await db.collection("invites").doc(code).set({
      familyId:status.familyId,createdBy:status.user.uid,usedBy:null,
      createdAt:firebase.firestore.FieldValue.serverTimestamp(),
      expiresAt:firebase.firestore.Timestamp.fromDate(expiresAt)
    });
    return {code,expiresAt};
  }
  async function importEntries(familyId,entries){
    const collection=docPath(familyId).collection("entries");
    for(let offset=0;offset<entries.length;offset+=250){
      const chunk=entries.slice(offset,offset+250);
      const existing=await Promise.all(chunk.map(entry=>collection.doc(entry.id).get()));
      const batch=db.batch();let count=0;
      chunk.forEach((entry,index)=>{
        if(existing[index].exists)return;
        const {deleted,...safeEntry}=entry;
        batch.set(collection.doc(entry.id),safeEntry);count++;
      });
      if(count)await batch.commit();
    }
  }
  async function importLocal(snapshot){
    if(!status.familyId||!status.user)throw new Error("Najpierw połącz konto z rodziną.");
    const familyRef=docPath(status.familyId),migrationRef=familyRef.collection("migrations").doc(status.user.uid);
    const marker=await migrationRef.get();
    if(marker.exists)throw new Error("Dane z tego konta zostały już przeniesione do tej rodziny.");
    await importEntries(status.familyId,snapshot.entries||[]);
    const profileRef=familyRef.collection("shared").doc("profile");
    await db.runTransaction(async transaction=>{
      const [currentProfile,currentMarker]=await Promise.all([transaction.get(profileRef),transaction.get(migrationRef)]);
      if(currentMarker.exists)throw new Error("Dane z tego konta zostały już przeniesione do tej rodziny.");
      const current=normalizedProfile(currentProfile.exists?currentProfile.data():null);
      const local=profileFromState(snapshot);
      if(!current.name&&!current.birthDate&&(local.name||local.birthDate))transaction.set(profileRef,local);
      else {
        const merged={...current};let changed=false;
        for(const key of integrationFields)if(!merged[key]&&local[key]){merged[key]=local[key];changed=true}
        if(changed)transaction.set(profileRef,merged);
      }
      transaction.set(migrationRef,{entryCount:(snapshot.entries||[]).length,importedAt:firebase.firestore.FieldValue.serverTimestamp()});
    });
  }
  function same(a,b){return JSON.stringify(a)===JSON.stringify(b)}
  const eventKey=event=>`${event.type}|${event.at}|${event.amount??""}`;
  // Sends only the changed fields. Night events are added and removed one by one, so both
  // parents can record something at the same time without overwriting each other.
  function updateEntry(ref,before,after){
    const field=firebase.firestore.FieldValue,patch={},batch=db.batch();let added=[],removed=[];
    for(const key of new Set([...Object.keys(before),...Object.keys(after)])){
      if(key==="id"||key==="deleted"||same(before[key],after[key]))continue;
      if(key==="events"&&Array.isArray(before.events)&&Array.isArray(after.events)){
        const oldKeys=new Set(before.events.map(eventKey)),newKeys=new Set(after.events.map(eventKey));
        added=after.events.filter(event=>!oldKeys.has(eventKey(event)));
        removed=before.events.filter(event=>!newKeys.has(eventKey(event)));
      }else patch[key]=after[key]===undefined?field.delete():after[key];
    }
    if(removed.length)patch.events=field.arrayRemove(...removed);
    else if(added.length)patch.events=field.arrayUnion(...added);
    if(!Object.keys(patch).length)return null;
    batch.update(ref,patch);
    if(removed.length&&added.length)batch.update(ref,{events:field.arrayUnion(...added)});
    return batch.commit();
  }
  function saveState(state){
    if(!status.ready||!status.familyId||!lastSnapshot)return;
    const current={profile:profileFromState(state),entries:state.entries||[],timer:normalizedTimer(state.timer)};
    const previous=lastSnapshot,changedTimer=!same(current.timer,previous.timer);
    const changedProfile=!same(current.profile,previous.profile);
    const before=new Map(previous.entries.map(entry=>[entry.id,entry]));
    const after=new Map(current.entries.map(entry=>[entry.id,entry]));
    const created=[...after.values()].filter(entry=>!before.has(entry.id));
    const changed=[...after.values()].filter(entry=>before.has(entry.id)&&!same(entry,before.get(entry.id)));
    const removed=[...before.keys()].filter(id=>!after.has(id));
    lastSnapshot=clone(current);
    const familyRef=docPath(status.familyId),entriesRef=familyRef.collection("entries");
    // Hand every write to Firestore at once. Offline its promise stays pending until the server
    // answers, so waiting for one write before the next would keep the rest only in memory.
    const track=promise=>promise?.catch(error=>{status.error=cleanError(error);emitStatus()});
    if(changedProfile)track(familyRef.collection("shared").doc("profile").set(current.profile));
    if(changedTimer)track(familyRef.collection("shared").doc("timer").set(current.timer?{active:true,...current.timer}:{active:false}));
    for(let offset=0;offset<created.length;offset+=400){
      const batch=db.batch();
      created.slice(offset,offset+400).forEach(entry=>{const {deleted,...safeEntry}=entry;batch.set(entriesRef.doc(entry.id),safeEntry)});
      track(batch.commit());
    }
    for(const entry of changed)track(updateEntry(entriesRef.doc(entry.id),before.get(entry.id),entry));
    for(let offset=0;offset<removed.length;offset+=400){
      const batch=db.batch();
      removed.slice(offset,offset+400).forEach(id=>batch.delete(entriesRef.doc(id)));
      track(batch.commit());
    }
  }

  // ---- Family lullaby library ----
  // Files are split into documents below Firestore's 1 MiB limit. Chunks go through the REST API
  // (same security rules) so that tens of megabytes do not end up in the SDK's offline cache.
  const CHUNK_BYTES=900000,MAX_FILE_BYTES=60*1024*1024,MAX_LIBRARY_BYTES=500*1024*1024;
  const REST_ROOT="https://firestore.googleapis.com/v1";
  function libraryRef(){
    if(!status.user||!status.familyId||!status.ready)throw new Error("Najpierw połącz konto z rodziną.");
    return docPath(status.familyId).collection("lullabies");
  }
  async function chunkRequest(ref,index,options={}){
    const url=`${REST_ROOT}/projects/${window.OLILIFE_FIREBASE_CONFIG.projectId}/databases/(default)/documents/${ref.path}/chunks/${index}`;
    for(let attempt=1;;attempt++){
      let response=null;
      try{response=await fetch(url,{...options,headers:{"Content-Type":"application/json",Authorization:`Bearer ${await auth.currentUser.getIdToken()}`}})}catch{}
      if(response?.ok)return response.json();
      if(response&&[400,403,404].includes(response.status))throw new Error(response.status===404?"Plik w bibliotece jest niekompletny.":"Firebase odrzucił dostęp do pliku.");
      if(attempt===4)throw new Error(response?.status===429?"Wykorzystano limit Firebase. Spróbuj później.":"Przerwane połączenie. Spróbuj ponownie.");
      await new Promise(resolve=>setTimeout(resolve,attempt*1500));
    }
  }
  function toBase64(blob){return new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(reader.result.split(",")[1]);reader.onerror=()=>reject(new Error("Nie udało się odczytać pliku."));reader.readAsDataURL(blob)})}
  async function uploadLullaby(file,library,onProgress){
    const collection=libraryRef();
    if(!/\.(mp3|m4a|aac|ogg|opus|wav)$/i.test(file.name))throw new Error("Wybierz plik audio, np. MP3 lub M4A.");
    if(!file.size||file.size>MAX_FILE_BYTES)throw new Error("Plik może mieć najwyżej 60 MB.");
    if(library.reduce((sum,item)=>sum+(Number(item.size)||0),0)+file.size>MAX_LIBRARY_BYTES)throw new Error("Biblioteka może mieć łącznie najwyżej 500 MB. Usuń coś najpierw.");
    const ref=collection.doc(),chunks=Math.ceil(file.size/CHUNK_BYTES);
    await ref.set({name:file.name.replace(/\.[^.]+$/,"").slice(0,120)||"Kołysanka",size:file.size,chunks,complete:false,createdBy:status.user.uid,createdAt:firebase.firestore.FieldValue.serverTimestamp()});
    for(let index=0;index<chunks;index++){
      const bytesValue=await toBase64(file.slice(index*CHUNK_BYTES,(index+1)*CHUNK_BYTES));
      await chunkRequest(ref,index,{method:"PATCH",body:JSON.stringify({fields:{data:{bytesValue}}})});
      onProgress?.(index+1,chunks);
    }
    await ref.update({complete:true});
  }
  async function downloadLullaby(item,onChunk,onProgress){
    const ref=libraryRef().doc(item.id);
    for(let index=0;index<item.chunks;index++){
      const document=await chunkRequest(ref,index);
      onChunk(document.fields.data.bytesValue);
      onProgress?.(index+1,item.chunks);
    }
  }
  async function deleteLullaby(item){
    const ref=libraryRef().doc(item.id),batch=db.batch();
    for(let index=0;index<item.chunks;index++)batch.delete(ref.collection("chunks").doc(String(index)));
    batch.delete(ref);
    await batch.commit();
  }
  function getStatus(){return {...status,online:navigator.onLine}}
  window.OliCloud={init,signUp,signIn,signOut,resetPassword,listMembers,removeMember,uploadLullaby,downloadLullaby,deleteLullaby,createFamily,acceptInvite,createInvite,importLocal,saveState,getStatus};
})();
