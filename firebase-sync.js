(() => {
  const clone = value => JSON.parse(JSON.stringify(value));
  const emptyProfile = () => ({name:"",birthDate:"",nightMorning:"08:00",growthReference:""});
  const emptyIntegrations = () => ({whatsappPhone:"",youtubeUrl:"",spotifyUrl:""});
  const profileFields = ["name","birthDate","nightMorning","growthReference"];
  const integrationFields = ["whatsappPhone","youtubeUrl","spotifyUrl"];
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
  let auth=null, db=null, callbacks={}, stopProfile=null, stopEntries=null;
  let lastSnapshot=null, generation=0, writeQueue=Promise.resolve();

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
      "unavailable":"Firebase jest chwilowo niedostępny. Zapis lokalny nadal działa."
    };
    return messages[code]||error?.message||"Nie udało się połączyć z Firebase.";
  }
  function clearFamilyListeners(){
    generation++;
    stopProfile?.();stopEntries?.();stopProfile=null;stopEntries=null;
    lastSnapshot=null;status.familyId=null;status.ready=false;
  }
  function docPath(familyId){return db.collection("families").doc(familyId)}
  function emitRemote(profile,integrations,entries,expectedGeneration){
    if(expectedGeneration!==generation)return;
    const normalized=normalizedProfile(profile),remoteIntegrations={};
    for(const key of integrationFields)remoteIntegrations[key]=typeof integrations?.[key]==="string"?integrations[key]:null;
    const snapshot={profile:normalized,integrations:remoteIntegrations,entries:entries||[]};
    lastSnapshot=clone({profile:normalized,entries:entries||[]});
    status.ready=true;status.error="";
    emitStatus();
    callbacks.onState?.(snapshot);
  }
  function watchFamily(familyId){
    clearFamilyListeners();
    const currentGeneration=generation;
    status.familyId=familyId;status.ready=false;emitStatus();
    let profile=emptyProfile(),integrations={},entries=[],profileReady=false,entriesReady=false;
    const publish=()=>{if(profileReady&&entriesReady)emitRemote(profile,integrations,entries,currentGeneration)};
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
    }catch(error){status.familyLookup=false;status.error=cleanError(error);emitStatus()}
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
  function saveState(state){
    if(!status.ready||!status.familyId||!lastSnapshot)return;
    const current={profile:profileFromState(state),entries:state.entries||[]};
    const previous=lastSnapshot;
    const changedProfile=!same(current.profile,previous.profile);
    const before=new Map(previous.entries.map(entry=>[entry.id,entry]));
    const after=new Map(current.entries.map(entry=>[entry.id,entry]));
    const changed=[...after.values()].filter(entry=>!before.has(entry.id)||!same(entry,before.get(entry.id)));
    const removed=[...before.keys()].filter(id=>!after.has(id));
    lastSnapshot=clone(current);
    if(!changedProfile&&!changed.length&&!removed.length)return;
    const familyRef=docPath(status.familyId),userId=status.user.uid;
    writeQueue=writeQueue.then(async()=>{
      if(changedProfile)await familyRef.collection("shared").doc("profile").set(current.profile);
      for(let offset=0;offset<changed.length;offset+=400){
        const batch=db.batch();
        changed.slice(offset,offset+400).forEach(entry=>{
          const {deleted,...safeEntry}=entry;
          batch.set(familyRef.collection("entries").doc(entry.id),safeEntry);
        });
        await batch.commit();
      }
      for(let offset=0;offset<removed.length;offset+=400){
        const batch=db.batch();
        removed.slice(offset,offset+400).forEach(id=>batch.delete(familyRef.collection("entries").doc(id)));
        await batch.commit();
      }
    }).catch(error=>{status.error=cleanError(error);emitStatus()});
  }
  function getStatus(){return {...status,online:navigator.onLine}}
  window.OliCloud={init,signUp,signIn,signOut,createFamily,acceptInvite,createInvite,importLocal,saveState,getStatus};
})();
