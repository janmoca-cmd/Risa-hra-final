(() => {
  'use strict';

  const VERSION='1.3.5';
  const WORLD_HEIGHT=720, WORLD_WIDTH=28200, FLOOR_Y=560;
  const PLAYER_W=48, PLAYER_H=72, RESPAWN_Y=FLOOR_Y-PLAYER_H;
  const TARGET_DIAMONDS=10, FIXED_STEP=1/120, MAX_FRAME=0.05;
  const NORMAL_JUMP_VY=-585, SUPER_JUMP_VY=-820, DOUBLE_TAP_WINDOW=.40;
  const $=(id)=>document.getElementById(id);

  const canvas=$('game');
  if(!(canvas instanceof HTMLCanvasElement)) throw new Error('Canvas element nebyl nalezen.');
  const ctx=canvas.getContext('2d',{alpha:false});
  if(!ctx) throw new Error('Prohlížeč nepodporuje Canvas 2D.');

  const ui={
    diamonds:$('diamonds'),lives:$('lives'),questText:$('questText'),toast:$('toast'),
    startOverlay:$('startOverlay'),errorOverlay:$('errorOverlay'),errorText:$('errorText'),
    winOverlay:$('winOverlay'),startBtn:$('startBtn'),restartBtn:$('restartBtn'),reloadBtn:$('reloadBtn'),
    loadStatus:$('loadStatus'),voiceStatus:$('voiceStatus'),voiceTestBtn:$('voiceTestBtn'),chapterBanner:$('chapterBanner'),chapterTitle:$('chapterTitle'),chapterText:$('chapterText'),musicBtn:$('musicBtn'),musicTrack:$('musicTrack'),lyricBar:$('lyricBar')
  };
  for(const [name,el] of Object.entries(ui)) if(!el) throw new Error(`Chybí UI element: ${name}`);

  let fatalErrorShown=false;
  function showFatalError(message){
    if(fatalErrorShown)return;
    fatalErrorShown=true;
    document.documentElement.dataset.gameStatus='error';
    ui.errorText.textContent=message||'Neočekávaná chyba hry.';
    ui.startOverlay.classList.add('hidden');ui.winOverlay.classList.add('hidden');ui.errorOverlay.classList.remove('hidden');
    console.error('[Ríša Game]',message);
  }
  window.addEventListener('error',(e)=>showFatalError(e.message||'Chyba JavaScriptu.'));
  window.addEventListener('unhandledrejection',(e)=>showFatalError(String(e.reason||'Neošetřená chyba.')));

  const assetSources={risa:'assets/risa.png',mole:'assets/mole.png',yellow:'assets/yellow_friend.png',diamond:'assets/diamond.png',chest:'assets/chest.png',burger:'assets/burger.png',flag:'assets/flag.png',trophy:'assets/trophy.png'};
  const images={};
  function loadImage(src){return new Promise((resolve,reject)=>{const im=new Image();im.decoding='async';im.onload=()=>resolve(im);im.onerror=()=>reject(new Error(`Nelze načíst ${src}`));im.src=src;});}

  // Dlouhý svět: 23 pozemních úseků, mezi nimi krátké lávové mezery.
  const platforms=[];
  const lava=[];
  const SECTION=760, GROUND_W=640;
  for(let i=0;i<37;i++){
    const x=i*SECTION;
    platforms.push({x,y:FLOOR_Y,w:GROUND_W,h:160});
    if(i<36) lava.push({x:x+GROUND_W,y:FLOOR_Y+10,w:SECTION-GROUND_W,h:150});
    // Střídání vysokých plošin. Některé jsou záměrně na super skok.
    if(i%2===0) platforms.push({x:x+210,y:448,w:145,h:28});
    if(i%3===1) platforms.push({x:x+405,y:365,w:135,h:28});
    if(i%5===3) platforms.push({x:x+300,y:295,w:120,h:28});
  }

  const diamondSpawns=[
    [1300,330],[3500,400],[5800,300],[7800,385],[10100,330],
    [12600,390],[14700,315],[17800,400],[20200,330],[21800,450]
  ];

  const npcZones={
    jirichu:{x:3100,y:400,w:90,h:160},
    mole:{x:8000,y:400,w:110,h:160},
    jirkochu:{x:15300,y:395,w:100,h:165},
    chest:{x:22100,y:420,w:135,h:140},
    yellow:{x:26200,y:390,w:165,h:170},
    finish:{x:27600,y:400,w:150,h:170}
  };

  const enemyDefs=[
    {x:4870,range:145,speed:72},{x:7150,range:150,speed:82},{x:9440,range:150,speed:76},
    {x:11720,range:150,speed:90},{x:14000,range:145,speed:83},{x:17020,range:150,speed:94},
    {x:19320,range:150,speed:88},{x:20820,range:145,speed:86},{x:23100,range:150,speed:92},{x:24600,range:150,speed:96}
  ];

  function validateLevel(){
    const errors=[];
    if(diamondSpawns.length!==TARGET_DIAMONDS)errors.push(`Level musí mít ${TARGET_DIAMONDS} diamantů.`);
    if(WORLD_WIDTH<27500)errors.push('Svět je příliš krátký.');
    if(!platforms.length)errors.push('Chybí platformy.');
    platforms.forEach((p,i)=>{if(![p.x,p.y,p.w,p.h].every(Number.isFinite)||p.w<=0||p.h<=0)errors.push(`Vadná platforma ${i}.`);});
    enemyDefs.forEach((e,i)=>{if(![e.x,e.range,e.speed].every(Number.isFinite))errors.push(`Vadný nepřítel ${i}.`);});
    if(errors.length)throw new Error(errors.join(' '));
  }
  validateLevel();

  const input={left:false,right:false,jumpHeld:false,jumpPresses:0};
  function clearInput(){input.left=input.right=input.jumpHeld=false;input.jumpPresses=0;document.querySelectorAll('.controls button').forEach((b)=>b.classList.remove('pressed'));}
  function setDirection(key,pressed,button){input[key]=pressed;if(button)button.classList.toggle('pressed',pressed);}
  function registerJumpPress(){input.jumpPresses=Math.min(3,input.jumpPresses+1);}
  function bindHold(id,key){
    const el=$(id);if(!el)throw new Error(`Chybí ovládací tlačítko ${id}.`);
    el.addEventListener('pointerdown',(e)=>{
      e.preventDefault();try{el.setPointerCapture(e.pointerId);}catch(_){}
      if(key==='jump'){if(!input.jumpHeld)registerJumpPress();input.jumpHeld=true;el.classList.add('pressed');}
      else setDirection(key,true,el);
    });
    const release=(e)=>{e.preventDefault();if(key==='jump'){input.jumpHeld=false;el.classList.remove('pressed');}else setDirection(key,false,el);};
    el.addEventListener('pointerup',release);el.addEventListener('pointercancel',release);
    el.addEventListener('lostpointercapture',()=>{if(key==='jump'){input.jumpHeld=false;el.classList.remove('pressed');}else setDirection(key,false,el);});
  }
  bindHold('leftBtn','left');bindHold('rightBtn','right');bindHold('jumpBtn','jump');

  window.addEventListener('keydown',(e)=>{
    if(['ArrowLeft','a','A'].includes(e.key)){input.left=true;e.preventDefault();}
    if(['ArrowRight','d','D'].includes(e.key)){input.right=true;e.preventDefault();}
    if(['ArrowUp','w','W',' '].includes(e.key)){if(!input.jumpHeld&&!e.repeat)registerJumpPress();input.jumpHeld=true;e.preventDefault();}
  },{passive:false});
  window.addEventListener('keyup',(e)=>{
    if(['ArrowLeft','a','A'].includes(e.key))input.left=false;
    if(['ArrowRight','d','D'].includes(e.key))input.right=false;
    if(['ArrowUp','w','W',' '].includes(e.key))input.jumpHeld=false;
  });
  window.addEventListener('blur',clearInput);
  document.addEventListener('visibilitychange',()=>{
    if(document.hidden){clearInput();cancelDialogues();pauseMusic('hidden');}
    else if(state?.started&&!state?.won&&sound.enabled){sound.pausedByOtherTab=false;void startMusic('visible');}
  });
  window.addEventListener('pagehide',()=>pauseMusic('hidden'));

  let viewW=1280,scale=1,dpr=1;
  function resize(){
    const rect=canvas.getBoundingClientRect(),cssW=Math.max(1,rect.width),cssH=Math.max(1,rect.height);
    dpr=Math.min(2,Math.max(1,window.devicePixelRatio||1));
    canvas.width=Math.max(1,Math.round(cssW*dpr));canvas.height=Math.max(1,Math.round(cssH*dpr));
    scale=cssH/WORLD_HEIGHT;viewW=cssW/scale;
  }
  window.addEventListener('resize',resize,{passive:true});resize();

  let state;
  function reset(){
    clearInput();
    state={
      started:false,won:false,cameraX:0,lives:3,diamonds:0,moleFound:false,burger:false,delivered:false,
      metJirichu:false,metJirkochu:false,chapterSeen:{},checkpoint:{x:80,y:RESPAWN_Y},
      player:{x:90,y:RESPAWN_Y,w:PLAYER_W,h:PLAYER_H,vx:0,vy:0,onGround:true,dir:1,coyote:.1,jumpBuffer:0,superJumpUsed:false,lastJumpTap:-99},
      diamondsList:diamondSpawns.map((p,i)=>({x:p[0],y:p[1],collected:false,i})),
      enemies:enemyDefs.map((e,i)=>({...e,i,phase:i*.73,defeated:false,y:FLOOR_Y-48,w:54,h:48})),
      t:0,lastToastKey:'',lastToastAt:-999
    };
    ui.diamonds.textContent='0';ui.lives.textContent='3';ui.questText.textContent='Vydej se za Jirichu a sbírej diamanty.';
    ui.toast.classList.add('hidden');ui.chapterBanner.classList.add('hidden');ui.winOverlay.classList.add('hidden');
  }
  reset();

  function toast(message,key=message,cooldown=.8,speaker='narrator',speak=true){
    if(!state)return;if(state.lastToastKey===key&&state.t-state.lastToastAt<cooldown)return;
    state.lastToastKey=key;state.lastToastAt=state.t;ui.toast.textContent=message;ui.toast.classList.remove('hidden');
    clearTimeout(toast.timer);toast.timer=window.setTimeout(()=>ui.toast.classList.add('hidden'),3600);
    if(speak)queueDialogue(message,speaker,3600,ui.toast);
  }
  function showChapter(key,title,text,speaker='narrator'){
    if(state.chapterSeen[key])return;state.chapterSeen[key]=true;
    ui.chapterTitle.textContent=title;ui.chapterText.textContent=text;ui.chapterBanner.classList.remove('hidden');
    clearTimeout(showChapter.timer);showChapter.timer=window.setTimeout(()=>ui.chapterBanner.classList.add('hidden'),6200);
    queueDialogue(text,speaker,6200,ui.chapterBanner);
  }
  function rectsOverlap(a,b){return a.x<b.x+b.w&&a.x+a.w>b.x&&a.y<b.y+b.h&&a.y+a.h>b.y;}
  function updateQuest(){
    let text;
    if(state.delivered) text='Poslední sprint: doběhni k cílové vlajce!';
    else if(state.burger) text='Utíkej s hamburgerem k žlutému kamarádovi.';
    else if(state.metJirkochu&&state.moleFound&&state.diamonds===TARGET_DIAMONDS) text='Najdi diamantovou truhlu.';
    else if(state.metJirkochu) text=`Pokračuj k truhle. Diamanty ${state.diamonds}/${TARGET_DIAMONDS}.`;
    else if(state.moleFound) text='Dostaň Krtečka bezpečně k Jirkochu.';
    else if(state.metJirichu) text=`Najdi Krtečka. Diamanty ${state.diamonds}/${TARGET_DIAMONDS}.`;
    else text='Najdi Jirichu a po cestě sbírej diamanty.';
    if(ui.questText.textContent!==text)ui.questText.textContent=text;
  }
  function respawn(){const p=state.player;p.x=state.checkpoint.x;p.y=state.checkpoint.y;p.vx=0;p.vy=0;p.onGround=true;p.coyote=.1;p.jumpBuffer=0;p.superJumpUsed=false;p.lastJumpTap=-99;}
  function die(reason='Pozor!'){state.lives-=1;if(state.lives<=0){state.lives=3;toast('Ríša dostal tři nové životy! ❤️','new-life',0);}else toast(reason,'damage',.2);ui.lives.textContent=String(state.lives);respawn();}

  // --- Audio v1.3.4: jediná hudební stopa + krátké SFX --------------------
  // Hudba pochází VÝHRADNĚ z <audio id="musicTrack"> (Ricardo Na Pláži).
  // Žádný syntetický hudební scheduler ani druhý hudební fallback neexistuje.
  // Tlačítko 🔊/🔇 vypíná zároveň hudbu i krátké herní zvuky.
  let sfxCtx=null;
  const sound={enabled:true,musicRunning:false,pausedByOtherTab:false,lastPauseReason:'none'};
  const instanceId=(globalThis.crypto&&crypto.randomUUID)?crypto.randomUUID():`${Date.now()}-${Math.random()}`;
  const audioChannel=typeof BroadcastChannel==='function'?new BroadcastChannel('risa-block-adventure-audio-v135'):null;

  // --- Přirozené hlasové dialogy v1.3.5 -------------------------------------
  // Použijeme jen český hlas, který podle názvu vypadá jako kvalitní
  // Google/Microsoft/Natural/Neural/Premium voice. Pokud takový hlas zařízení
  // nemá, záměrně NEMLUVÍME – hudba se pouze na dobu hlášky pozastaví.
  const dialogue={
    queue:[],active:false,current:null,voices:[],voiceReady:false,naturalAvailable:false,
    resumeWanted:false,resumeTimer:0
  };
  const voiceProfiles={
    narrator:{rate:.96,pitch:1.00,volume:1.0,voiceIndex:0},
    jirichu:{rate:1.03,pitch:1.10,volume:1.0,voiceIndex:1},
    mole:{rate:1.06,pitch:1.22,volume:.98,voiceIndex:2},
    jirkochu:{rate:.91,pitch:.82,volume:1.0,voiceIndex:3},
    yellow:{rate:1.02,pitch:1.16,volume:1.0,voiceIndex:4}
  };
  function voiceQualityScore(v){
    const n=(v?.name||'').toLowerCase(),l=(v?.lang||'').toLowerCase();
    if(!(l.startsWith('cs')||n.includes('czech')||n.includes('češt')))return -999;
    let s=0;
    if(/natural|neural|premium|enhanced/.test(n))s+=8;
    if(n.includes('google'))s+=6;
    if(n.includes('microsoft'))s+=4;
    if(/online|cloud/.test(n))s+=3;
    if(/jakub|anton|antonín|vlasta|zuzana|czech|češt/.test(n))s+=2;
    if(v.localService===false)s+=1;
    return s;
  }
  function refreshVoices(){
    if(!('speechSynthesis' in window)||typeof SpeechSynthesisUtterance!=='function'){
      dialogue.voiceReady=true;dialogue.naturalAvailable=false;ui.voiceTestBtn.disabled=true;
      ui.voiceStatus.textContent='🔇 Přirozený český hlas není v tomto prohlížeči dostupný – dialogy zůstanou jen jako text.';
      ui.voiceStatus.classList.add('off');return;
    }
    const all=speechSynthesis.getVoices()||[];
    dialogue.voices=all.filter(v=>voiceQualityScore(v)>=4).sort((a,b)=>voiceQualityScore(b)-voiceQualityScore(a));
    dialogue.voiceReady=all.length>0;
    dialogue.naturalAvailable=dialogue.voices.length>0;
    ui.voiceTestBtn.disabled=!dialogue.naturalAvailable;
    ui.voiceStatus.classList.toggle('good',dialogue.naturalAvailable);
    ui.voiceStatus.classList.toggle('off',dialogue.voiceReady&&!dialogue.naturalAvailable);
    if(dialogue.naturalAvailable){
      const names=[...new Set(dialogue.voices.slice(0,3).map(v=>v.name))].join(', ');
      ui.voiceStatus.textContent=`🎙️ Přirozené české dialogy připraveny: ${names}`;
    }else if(dialogue.voiceReady){
      ui.voiceStatus.textContent='🔇 Nenašel jsem dost kvalitní český hlas – robotický hlas je schválně vypnutý.';
    }
  }
  refreshVoices();
  if('speechSynthesis' in window)speechSynthesis.addEventListener?.('voiceschanged',refreshVoices);
  // Některé Chrome/Android prohlížeče dodají seznam hlasů až chvíli po startu.
  setTimeout(refreshVoices,350);setTimeout(refreshVoices,1200);

  function cleanSpeechText(text){
    return String(text||'')
      .replace(/[„“"«»]/g,'')
      .replace(/[💎❤️🔥👾🐾🍔🏁⬆🚀]/g,'')
      .replace(/\+ODRAZ/gi,'a odraz')
      .replace(/SUPER SKOK/gi,'super skok')
      .replace(/\s+/g,' ').trim();
  }
  function pickVoice(speaker){
    if(!dialogue.naturalAvailable)return null;
    const profile=voiceProfiles[speaker]||voiceProfiles.narrator;
    return dialogue.voices[profile.voiceIndex%dialogue.voices.length]||dialogue.voices[0]||null;
  }
  function estimateSpeechMs(text){
    const words=cleanSpeechText(text).split(/\s+/).filter(Boolean).length;
    return Math.max(1500,Math.min(6500,700+words*360));
  }
  function pauseForDialogue(){
    clearTimeout(dialogue.resumeTimer);
    if(!dialogue.active){
      dialogue.resumeWanted=!!(sound.enabled&&state?.started&&!state?.won);
    }
    if(!ui.musicTrack.paused){
      ui.musicTrack.pause();sound.musicRunning=false;sound.lastPauseReason='dialogue';updateSoundButton();
    }
  }
  function queueDialogue(text,speaker='narrator',fallbackMs=3000,visualEl=null){
    if(!sound.enabled)return;
    const clean=cleanSpeechText(text);if(!clean)return;
    dialogue.queue.push({text:clean,speaker,fallbackMs,visualEl});
    if(!dialogue.active)void playNextDialogue();
  }
  async function playNextDialogue(){
    if(!dialogue.queue.length){
      dialogue.active=false;dialogue.current=null;
      clearTimeout(dialogue.resumeTimer);
      dialogue.resumeTimer=setTimeout(()=>{
        if(dialogue.resumeWanted&&sound.enabled&&state?.started&&!state?.won&&!document.hidden){
          dialogue.resumeWanted=false;void startMusic('dialogue-end');
        }
      },220);
      return;
    }
    dialogue.active=true;pauseForDialogue();
    const item=dialogue.queue.shift();dialogue.current=item;
    item.visualEl?.classList.add('speaking');
    const finish=()=>{
      item.visualEl?.classList.remove('speaking');
      if(dialogue.current===item)dialogue.current=null;
      void playNextDialogue();
    };
    const voice=pickVoice(item.speaker);
    if(!voice||!('speechSynthesis' in window)){
      // "Radši nic než robot": pouze ticho po dobu, kdy je text na obrazovce.
      setTimeout(finish,Math.min(item.fallbackMs,estimateSpeechMs(item.text)));
      return;
    }
    try{
      const u=new SpeechSynthesisUtterance(item.text);
      const profile=voiceProfiles[item.speaker]||voiceProfiles.narrator;
      u.lang=voice.lang||'cs-CZ';u.voice=voice;u.rate=profile.rate;u.pitch=profile.pitch;u.volume=profile.volume;
      let done=false;
      const end=()=>{if(done)return;done=true;clearTimeout(watchdog);finish();};
      u.onend=end;u.onerror=end;
      const watchdog=setTimeout(end,Math.max(item.fallbackMs,estimateSpeechMs(item.text)+2200));
      speechSynthesis.speak(u);
    }catch(_){
      setTimeout(finish,Math.min(item.fallbackMs,estimateSpeechMs(item.text)));
    }
  }
  function cancelDialogues(){
    dialogue.queue.length=0;dialogue.active=false;dialogue.current?.visualEl?.classList.remove('speaking');dialogue.current=null;
    clearTimeout(dialogue.resumeTimer);dialogue.resumeWanted=false;
    try{window.speechSynthesis?.cancel();}catch(_){}
  }

  function ensureSfxAudio(){
    if(!sound.enabled)return null;
    try{
      const AudioCtor=window.AudioContext||window.webkitAudioContext;
      if(!AudioCtor)return null;
      if(!sfxCtx)sfxCtx=new AudioCtor();
      if(sfxCtx.state==='suspended')void sfxCtx.resume();
      return sfxCtx;
    }catch(_){return null;}
  }
  function updateSoundButton(){
    if(ui.voiceTestBtn)ui.voiceTestBtn.disabled=!dialogue?.naturalAvailable||!sound.enabled;
    if(!sound.enabled){
      ui.musicBtn.textContent='🔇';ui.musicBtn.setAttribute('aria-pressed','false');
      ui.musicBtn.setAttribute('aria-label','Zvuk vypnutý. Klepnutím zapnout.');
      ui.musicBtn.title='Zvuk vypnutý – klepnutím zapnout';
      return;
    }
    if(sound.pausedByOtherTab&&!sound.musicRunning){
      ui.musicBtn.textContent='🔈';ui.musicBtn.setAttribute('aria-pressed','true');
      ui.musicBtn.setAttribute('aria-label','Zvuk je povolený, ale hudba hraje v jiné otevřené kopii hry. Klepnutím převzít zvuk.');
      ui.musicBtn.title='Jiná otevřená hra právě používá hudbu – klepnutím ji převzít';
      return;
    }
    ui.musicBtn.textContent=sound.musicRunning?'🔊':'🔈';ui.musicBtn.setAttribute('aria-pressed','true');
    ui.musicBtn.setAttribute('aria-label',sound.musicRunning?'Zvuk zapnutý. Klepnutím vypnout.':'Zvuk zapnutý.');
    ui.musicBtn.title=sound.musicRunning?'Zvuk zapnutý – klepnutím vypnout':'Zvuk zapnutý';
  }
  function claimAudio(){
    try{audioChannel?.postMessage({type:'claim-audio',id:instanceId,at:Date.now()});}catch(_){}
  }
  if(audioChannel){
    audioChannel.addEventListener('message',(event)=>{
      const msg=event.data;
      if(!msg||msg.type!=='claim-audio'||msg.id===instanceId)return;
      if(!ui.musicTrack.paused)ui.musicTrack.pause();
      sound.musicRunning=false;sound.pausedByOtherTab=true;sound.lastPauseReason='other-tab';
      updateSoundButton();
    });
  }

  async function startMusic(reason='user'){
    if(!sound.enabled||!state?.started||state?.won||document.hidden||dialogue.active)return false;
    try{
      claimAudio();
      sound.pausedByOtherTab=false;
      ui.musicTrack.volume=.62;ui.musicTrack.muted=false;
      // play() musí na mobilu následovat po skutečném uživatelském gestu; START a zvukové tlačítko ho poskytují.
      await ui.musicTrack.play();
      sound.musicRunning=!ui.musicTrack.paused;sound.lastPauseReason='none';updateSoundButton();
      return sound.musicRunning;
    }catch(err){
      console.warn('[Ríša Game] MP3 soundtrack se nepodařilo spustit:',err);
      sound.musicRunning=false;updateSoundButton();return false;
    }
  }
  function pauseMusic(reason='user'){
    if(!ui.musicTrack.paused)ui.musicTrack.pause();
    sound.musicRunning=false;sound.lastPauseReason=reason;
    if(reason!=='other-tab')sound.pausedByOtherTab=false;
    ui.lyricBar.classList.add('hidden');updateSoundButton();
  }
  function stopMusic(){pauseMusic('stop');}
  function rewindMusic(){try{ui.musicTrack.currentTime=0;}catch(_){} }

  async function toggleSound(){
    // Když jiná kopie hry převzala audio, jedno klepnutí ho převezme zpět místo vypnutí.
    if(sound.enabled&&sound.pausedByOtherTab){sound.pausedByOtherTab=false;await startMusic('reclaim');return;}
    sound.enabled=!sound.enabled;
    if(!sound.enabled){
      cancelDialogues();pauseMusic('muted');
      if(sfxCtx&&sfxCtx.state==='running')void sfxCtx.suspend();
    }else{
      if(sfxCtx&&sfxCtx.state==='suspended')void sfxCtx.resume();
      if(state?.started&&!state?.won)await startMusic('unmute');
      else updateSoundButton();
    }
  }
  const lyricTimeline=[];
  function updateLyrics(){ui.lyricBar.classList.add('hidden');}
  function beep(freq,duration){
    if(!sound.enabled||dialogue.active)return;
    try{
      const ac=ensureSfxAudio();if(!ac)return;
      const o=ac.createOscillator(),g=ac.createGain();o.frequency.value=freq;o.type='square';
      g.gain.setValueAtTime(.022,ac.currentTime);g.gain.exponentialRampToValueAtTime(.0001,ac.currentTime+duration);
      o.connect(g);g.connect(ac.destination);o.start();o.stop(ac.currentTime+duration+.01);
    }catch(_){}
  }
  function victoryFanfare(){
    if(!sound.enabled||dialogue.active)return;
    const ac=ensureSfxAudio();if(!ac)return;
    const notes=[440,554.37,659.25,880];
    notes.forEach((freq,i)=>{
      const when=ac.currentTime+.03+i*.12,o=ac.createOscillator(),g=ac.createGain();
      o.type='triangle';o.frequency.value=freq;g.gain.setValueAtTime(.0001,when);g.gain.exponentialRampToValueAtTime(.05,when+.01);g.gain.exponentialRampToValueAtTime(.0001,when+.28);
      o.connect(g);g.connect(ac.destination);o.start(when);o.stop(when+.31);
    });
  }

  updateSoundButton();

  function processJumpPress(p){
    const grounded=p.onGround||p.coyote>0;
    if(grounded){
      p.vy=NORMAL_JUMP_VY;p.onGround=false;p.coyote=0;p.jumpBuffer=0;p.superJumpUsed=false;p.lastJumpTap=state.t;beep(520,.055);return;
    }
    // Druhé rychlé zmáčknutí: super skok. Výška je zhruba dvojnásobná proti běžnému skoku.
    if(!p.superJumpUsed&&state.t-p.lastJumpTap<=DOUBLE_TAP_WINDOW){
      p.vy=SUPER_JUMP_VY;p.superJumpUsed=true;p.lastJumpTap=-99;toast('SUPER SKOK! ⬆⬆','super-jump',.18);beep(820,.08);return;
    }
    // Když druhý stisk přišel o trochu později, dovolíme klasický air-jump jednou; pro malé dítě je hra méně frustrující.
    if(!p.superJumpUsed&&p.vy>80){p.vy=-610;p.superJumpUsed=true;toast('Vzdušný skok!','air-jump',.25);beep(700,.06);}
  }

  function fixedUpdate(dt){
    if(!state.started||state.won)return;
    state.t+=dt;const p=state.player;

    while(input.jumpPresses>0){processJumpPress(p);input.jumpPresses--;}
    if(p.onGround){p.coyote=.11;p.superJumpUsed=false;}else p.coyote=Math.max(0,p.coyote-dt);

    const speed=280,accel=1900,friction=1850;
    if(input.left&&!input.right){p.vx=Math.max(p.vx-accel*dt,-speed);p.dir=-1;}
    else if(input.right&&!input.left){p.vx=Math.min(p.vx+accel*dt,speed);p.dir=1;}
    else{if(p.vx>0)p.vx=Math.max(0,p.vx-friction*dt);if(p.vx<0)p.vx=Math.min(0,p.vx+friction*dt);}
    p.vy=Math.min(p.vy+1450*dt,900);

    p.x+=p.vx*dt;p.x=Math.max(0,Math.min(WORLD_WIDTH-p.w,p.x));
    for(const pl of platforms){if(!rectsOverlap(p,pl))continue;if(p.vx>0)p.x=pl.x-p.w;else if(p.vx<0)p.x=pl.x+pl.w;p.vx=0;}

    const oldBottom=p.y+p.h;p.y+=p.vy*dt;p.onGround=false;
    for(const pl of platforms){
      if(!rectsOverlap(p,pl))continue;const newBottom=p.y+p.h;
      if(p.vy>=0&&oldBottom<=pl.y+2&&newBottom>=pl.y){p.y=pl.y-p.h;p.vy=0;p.onGround=true;p.superJumpUsed=false;}
      else if(p.vy<0){p.y=pl.y+pl.h;p.vy=0;}
    }

    if(p.y>WORLD_HEIGHT+170){die('Ríša spadl mimo cestu!');return;}
    for(const hz of lava){if(rectsOverlap(p,hz)){die('Pozor na lávu! 🔥');return;}}

    // Nepřátelé patrolují. Ze strany bolí, shora je lze "přeskočit/zašlápnout".
    for(const enemy of state.enemies){
      if(enemy.defeated)continue;
      enemy.currentX=enemy.x+Math.sin(state.t*enemy.speed/100+enemy.phase)*enemy.range;
      const er={x:enemy.currentX,y:enemy.y,w:enemy.w,h:enemy.h};
      if(!rectsOverlap(p,er))continue;
      const playerBottom=p.y+p.h;
      if(p.vy>80&&oldBottom<=enemy.y+16&&playerBottom>=enemy.y){enemy.defeated=true;p.vy=-430;toast('Slizoun přeskočen! +ODRAZ 👾','enemy-'+enemy.i,0);beep(940,.08);}
      else{die('Slizoun tě chytil! Přeskoč ho. 👾');return;}
    }

    // Checkpointy s bezpečným respawnem.
    if(p.x>3300)state.checkpoint={x:3360,y:RESPAWN_Y};
    if(p.x>8300)state.checkpoint={x:8360,y:RESPAWN_Y};
    if(p.x>15880)state.checkpoint={x:15960,y:RESPAWN_Y};
    if(p.x>22900)state.checkpoint={x:22920,y:RESPAWN_Y};
    if(p.x>25880)state.checkpoint={x:25920,y:RESPAWN_Y};

    for(const d of state.diamondsList){
      if(d.collected)continue;const dx=(p.x+p.w/2)-d.x,dy=(p.y+p.h/2)-d.y;
      if(dx*dx+dy*dy<48*48){d.collected=true;state.diamonds++;ui.diamonds.textContent=String(state.diamonds);toast(`Diamant ${state.diamonds}/${TARGET_DIAMONDS}! 💎`,`diamond-${state.diamonds}`,0);beep(760,.07);}
    }

    if(!state.metJirichu&&rectsOverlap(p,npcZones.jirichu)){
      state.metJirichu=true;showChapter('jirichu','Kapitola 2 – Jirichu','Ahoj Ríšo! Krteček běžel doprava. A pamatuj: dvakrát rychle zmáčkni skok a uděláš super skok!','jirichu');
      toast('Jirichu: „Sparta! A teď za Krtečkem!“','jirichu',0,'jirichu',false);beep(650,.12);
    }
    if(!state.moleFound&&rectsOverlap(p,npcZones.mole)){
      state.moleFound=true;showChapter('mole','Kapitola 3 – Krteček nalezen','Ahoj méďo! Konečně jsi mě našel. Poběžím s tebou, ale pozor, před námi je Slizouní údolí!','mole');
      toast('Krteček nalezen! Teď běží s tebou. 🐾','mole-found',0,'mole',false);beep(720,.12);
    }
    if(!state.metJirkochu&&rectsOverlap(p,npcZones.jirkochu)){
      state.metJirkochu=true;showChapter('jirkochu','Kapitola 4 – Baníkovská brána','Ahoj Ríšo. Tak co, méďo? Kdo přeskáče Slizouny, dostává plus sto rodinného respektu. Truhla je dál. A Baník!','jirkochu');
      toast('Jirkochu: „Truhla je dál. A hlavně klid!“','jirkochu',0,'jirkochu',false);beep(560,.13);
    }
    if(!state.burger&&rectsOverlap(p,npcZones.chest)){
      if(state.diamonds<TARGET_DIAMONDS)toast(`Truhla chce všech ${TARGET_DIAMONDS} diamantů! 💎`,'chest-diamonds');
      else if(!state.moleFound)toast('Bez Krtečka se zámek neotevře!','chest-mole');
      else{state.burger=true;showChapter('burger','Kapitola 5 – Legendární hamburger','Paráda, Ríšo! Truhla cvakla a hamburger je tvůj. Teď ho dones žlutému kamarádovi přes poslední úsek světa.','narrator');toast('HAMBURGER ZÍSKÁN! 🍔','burger-found',0,'narrator',false);beep(880,.16);}
    }
    if(!state.delivered&&rectsOverlap(p,npcZones.yellow)){
      if(!state.burger)toast('Ahoj Ríšo! Můj hamburger je ještě v truhle. Prosím, najdi ho!','yellow-no-burger',.8,'yellow',true);
      else{state.delivered=true;showChapter('final','FINÁLE – Poslední sprint','Ahoj Ríšo! Ty jsi ho opravdu našel! Děkuju! Teď už jen doběhni k cílové vlajce pro diamantový pohár.','yellow');toast('Hamburger doručen! Teď k vlajce! 🏁','delivered',0,'yellow',false);beep(990,.2);}
    }
    if(state.delivered&&rectsOverlap(p,npcZones.finish)){
      state.won=true;updateQuest();stopMusic();queueDialogue('Ríšo, zvládl jsi to! Diamantový pohár je tvůj. Velká výprava je dokončena!','narrator',5000,ui.winOverlay);window.setTimeout(()=>{ui.winOverlay.classList.remove('hidden');},520);
    }

    updateQuest();
    const targetCam=p.x-viewW*.34,maxCam=Math.max(0,WORLD_WIDTH-viewW),desired=Math.max(0,Math.min(maxCam,targetCam));
    state.cameraX+=(desired-state.cameraX)*Math.min(1,dt*5.6);
  }

  function safeDrawImage(im,x,y,w,h,alpha=1,sourceCrop=null){if(!(im instanceof HTMLImageElement)||!im.complete||!im.naturalWidth)return false;ctx.save();ctx.globalAlpha=alpha;if(sourceCrop)ctx.drawImage(im,sourceCrop.sx,sourceCrop.sy,sourceCrop.sw,sourceCrop.sh,x,y,w,h);else ctx.drawImage(im,x,y,w,h);ctx.restore();return true;}
  function drawBlock(x,y,w,h,top='#63b34e',side='#83552f'){ctx.fillStyle=side;ctx.fillRect(x,y,w,h);ctx.fillStyle=top;ctx.fillRect(x,y,w,Math.min(18,h));ctx.fillStyle='rgba(0,0,0,.08)';for(let xx=x;xx<x+w;xx+=32)ctx.fillRect(xx,y,1,h);for(let yy=y;yy<y+h;yy+=32)ctx.fillRect(x,yy,w,1);}
  function label(x,y,text){if(x<-250||x>viewW+250)return;ctx.font='900 16px system-ui';const width=ctx.measureText(text).width+18;ctx.fillStyle='rgba(5,20,35,.8)';ctx.fillRect(x,y,width,28);ctx.fillStyle='#fff';ctx.fillText(text,x+9,y+19);}

  function drawPlayer(px,py,p){
    ctx.save();if(p.dir<0){ctx.translate(px+p.w/2,0);ctx.scale(-1,1);ctx.translate(-(px+p.w/2),0);}
    ctx.fillStyle='#163b77';ctx.fillRect(px+5,py+48,15,24);ctx.fillRect(px+28,py+48,15,24);
    ctx.fillStyle='#f2f2f2';ctx.fillRect(px+2,py+66,18,6);ctx.fillRect(px+29,py+66,18,6);
    ctx.fillStyle='#1673c9';ctx.fillRect(px+3,py+22,42,32);
    ctx.fillStyle='#f1b47d';ctx.fillRect(px-4,py+25,8,27);ctx.fillRect(px+44,py+25,8,27);ctx.fillRect(px+8,py,32,27);
    ctx.fillStyle='#f1c23e';ctx.fillRect(px+6,py-3,36,9);ctx.fillRect(px+8,py-7,8,8);ctx.fillRect(px+25,py-6,10,8);
    ctx.fillStyle='#5d7043';ctx.fillRect(px+16,py+10,4,4);ctx.fillRect(px+30,py+10,4,4);
    ctx.fillStyle='#642f2f';ctx.fillRect(px+21,py+20,10,2);ctx.fillStyle='#fff';ctx.font='bold 13px monospace';ctx.fillText('RÍŠA',px+7,py+44);ctx.restore();
  }
  function drawHumanNPC(x,y,kind){
    const dad=kind==='jirkochu';ctx.save();
    const shirt=dad?'#174d72':'#7f1725',hair=dad?'#c6b697':'#5b3726';
    ctx.fillStyle='#19304b';ctx.fillRect(x+15,y+105,22,45);ctx.fillRect(x+46,y+105,22,45);
    ctx.fillStyle=shirt;ctx.fillRect(x+10,y+48,64,62);ctx.fillStyle='#efb17f';ctx.fillRect(x,y+55,12,50);ctx.fillRect(x+73,y+55,12,50);ctx.fillRect(x+17,y+8,50,44);
    ctx.fillStyle=hair;ctx.fillRect(x+14,y+2,57,15);ctx.fillRect(x+17,y-4,15,10);ctx.fillRect(x+47,y-3,19,10);
    ctx.fillStyle='#52704d';ctx.fillRect(x+29,y+24,5,5);ctx.fillRect(x+51,y+24,5,5);ctx.fillStyle='#693d30';ctx.fillRect(x+34,y+39,17,3);
    ctx.fillStyle='#fff';ctx.font='900 18px system-ui';ctx.fillText(dad?'B':'S',x+34,y+85);ctx.restore();
  }
  function drawEnemy(enemy,cam){
    if(enemy.defeated)return;const x=(enemy.currentX??enemy.x)-cam,y=enemy.y;if(x<-80||x>viewW+80)return;
    ctx.save();ctx.fillStyle='#7bd145';ctx.fillRect(x,y+8,54,40);ctx.fillStyle='#9bf36a';ctx.fillRect(x+6,y,42,18);ctx.fillStyle='#10221b';ctx.fillRect(x+12,y+15,8,10);ctx.fillRect(x+35,y+15,8,10);ctx.fillStyle='#f5f5f5';ctx.fillRect(x+14,y+17,3,4);ctx.fillRect(x+37,y+17,3,4);ctx.fillStyle='#4c1f42';ctx.fillRect(x+19,y+34,17,5);ctx.restore();
  }

  function draw(){
    ctx.setTransform(dpr*scale,0,0,dpr*scale,0,0);ctx.clearRect(0,0,viewW,WORLD_HEIGHT);
    const gradient=ctx.createLinearGradient(0,0,0,WORLD_HEIGHT);gradient.addColorStop(0,'#4ec4ff');gradient.addColorStop(.48,'#1489cf');gradient.addColorStop(1,'#0b4f84');ctx.fillStyle=gradient;ctx.fillRect(0,0,viewW,WORLD_HEIGHT);
    ctx.save();ctx.globalAlpha=.25;ctx.strokeStyle='#fff';for(let i=0;i<34;i++){const x=((i*173-state.t*35)%(viewW+140))-70,y=((i*91+state.t*45)%(WORLD_HEIGHT+100))-50;ctx.beginPath();ctx.arc(x,y,5+(i%4)*3,0,Math.PI*2);ctx.stroke();}ctx.restore();
    const cam=state.cameraX;

    // Vzdálené kulisy se periodicky opakují, aby dlouhý svět nebyl prázdný.
    for(let i=0;i<20;i++){
      const bx=400+i*1500-cam*.28;if(bx<-250||bx>viewW+250)continue;ctx.save();ctx.globalAlpha=.22;ctx.fillStyle=i%2?'#6b6078':'#da7b30';ctx.fillRect(bx,300+(i%3)*35,120+(i%2)*45,260);ctx.fillStyle='rgba(255,255,255,.22)';for(let wy=340;wy<520;wy+=50)ctx.fillRect(bx+22,wy,20,22);ctx.restore();
    }

    for(const pl of platforms){const x=pl.x-cam;if(x+pl.w>=0&&x<=viewW)drawBlock(x,pl.y,pl.w,pl.h);}
    for(const hz of lava){const x=hz.x-cam;if(x+hz.w<0||x>viewW)continue;ctx.fillStyle='#3a2724';ctx.fillRect(x,hz.y,hz.w,hz.h);ctx.fillStyle='#ff6a00';ctx.fillRect(x+5,hz.y+6,hz.w-10,hz.h-6);ctx.fillStyle='#ffcf38';for(let i=0;i<5;i++)ctx.fillRect(x+8+i*22,hz.y+13+(i%2)*12,13,10);}

    label(80-cam,500,'START');label(2860-cam,335,'JIRICHU →');label(7720-cam,335,'KRTEČEK →');label(15020-cam,330,'JIRKOCHU →');label(21700-cam,320,'TRUHLA →');label(25820-cam,330,'HAMBURGER SEM →');

    for(const d of state.diamondsList){if(d.collected)continue;const x=d.x-cam;if(x<-40||x>viewW+40)continue;const bob=Math.sin(state.t*4+d.i)*7;ctx.save();ctx.translate(x,d.y+bob);ctx.rotate(Math.PI/4);ctx.fillStyle='#65e7ff';ctx.fillRect(-13,-13,26,26);ctx.fillStyle='#d6fbff';ctx.fillRect(-6,-10,10,10);ctx.restore();}
    for(const enemy of state.enemies)drawEnemy(enemy,cam);

    // Jirichu, Krteček, Jirkochu, truhla, cílový kamarád.
    drawHumanNPC(npcZones.jirichu.x-cam,397,'jirichu');label(npcZones.jirichu.x-cam-5,365,'JIRICHU');
    const portraitCrop=(im)=>im&&im.naturalWidth?{sx:0,sy:Math.round(im.naturalHeight*.12),sw:im.naturalWidth,sh:Math.round(im.naturalHeight*.88)}:null;
    if(!state.moleFound)safeDrawImage(images.mole,npcZones.mole.x-cam,390,110,155,.96,portraitCrop(images.mole));
    drawHumanNPC(npcZones.jirkochu.x-cam,392,'jirkochu');label(npcZones.jirkochu.x-cam-8,360,'JIRKOCHU');
    const chestX=npcZones.chest.x-cam;safeDrawImage(images.chest,chestX,410,140,140,1,portraitCrop(images.chest));if(state.burger){ctx.fillStyle='rgba(0,0,0,.48)';ctx.fillRect(chestX,410,140,140);label(chestX+10,382,'OTEVŘENO');}
    safeDrawImage(images.yellow,npcZones.yellow.x-cam,385,160,170,1,portraitCrop(images.yellow));safeDrawImage(images.flag,npcZones.finish.x-cam,425,125,125,1,portraitCrop(images.flag));

    const p=state.player,px=p.x-cam,py=p.y;drawPlayer(px,py,p);
    if(state.moleFound)safeDrawImage(images.mole,px-48,py+16,46,56,.92,portraitCrop(images.mole));
    if(state.burger&&!state.delivered){const bx=px+49,by=py+18;ctx.fillStyle='#d78b32';ctx.fillRect(bx,by,25,8);ctx.fillStyle='#63b34e';ctx.fillRect(bx,by+8,25,5);ctx.fillStyle='#6f3b23';ctx.fillRect(bx,by+13,25,7);ctx.fillStyle='#e4a13f';ctx.fillRect(bx,by+20,25,6);}

    const prog=Math.max(0,Math.min(1,p.x/(WORLD_WIDTH-250))),barW=Math.min(180,Math.max(95,viewW*.22)),barX=viewW-barW-24;ctx.fillStyle='rgba(0,0,0,.35)';ctx.fillRect(barX,18,barW,10);ctx.fillStyle='#ffe167';ctx.fillRect(barX,18,barW*prog,10);
  }

  ui.voiceTestBtn.addEventListener('click',()=>{
    if(!dialogue.naturalAvailable)return;
    cancelDialogues();
    const tests=[
      ['Ahoj Ríšo! Tady Jirichu. Dvakrát skok a letíš!','jirichu'],
      ['Ahoj méďo! Tady Krteček. Poběžím s tebou!','mole'],
      ['Ahoj Ríšo. Jirkochu hlásí: hlavně klid, méďo.','jirkochu'],
      ['Ahoj Ríšo! Jsem tvůj žlutý kamarád. Jdeme pro hamburger!','yellow']
    ];
    for(const [text,speaker] of tests)dialogue.queue.push({text,speaker,fallbackMs:3500,visualEl:null});
    if(!dialogue.active)void playNextDialogue();
  });

  ui.startBtn.addEventListener('click',async()=>{
    cancelDialogues();ui.startOverlay.classList.add('hidden');state.started=true;rewindMusic();
    // Odemknout HTML audio přímo v uživatelském gestu, pak jej dialog bezpečně pauzne.
    await startMusic('start-unlock');
    showChapter('start','Kapitola 1 – Ztracený hamburger','Ahoj Ríšo! Velká výprava začíná. Najdi Jirichu, sbírej diamanty a vyzkoušej dvojitý super skok.','narrator');
  });
  ui.restartBtn.addEventListener('click',async()=>{
    cancelDialogues();stopMusic();rewindMusic();reset();state.started=true;
    await startMusic('restart-unlock');
    showChapter('start','Kapitola 1 – Ztracený hamburger','Ahoj Ríšo! Jdeme na to znovu. Tentokrát už víš, co tě čeká!','narrator');
  });
  ui.reloadBtn.addEventListener('click',()=>location.reload());
  // Mobil: pointerup je spolehlivější než čekat na syntetický click po touch gestu.
  // Klávesnice používá standardní click s detail === 0, takže zůstává přístupná.
  let lastSoundPointerAt=0;
  ui.musicBtn.addEventListener('pointerup',(e)=>{
    e.preventDefault();e.stopPropagation();lastSoundPointerAt=performance.now();void toggleSound();
  },{passive:false});
  ui.musicBtn.addEventListener('click',(e)=>{
    if(e.detail===0||performance.now()-lastSoundPointerAt>700)void toggleSound();
  });

  let accumulator=0,lastTime=performance.now();
  function frame(now){const frameTime=Math.min(MAX_FRAME,Math.max(0,(now-lastTime)/1000));lastTime=now;accumulator+=frameTime;let guard=0;while(accumulator>=FIXED_STEP&&guard<12){fixedUpdate(FIXED_STEP);accumulator-=FIXED_STEP;guard++;}draw();updateLyrics();requestAnimationFrame(frame);}

  async function boot(){
    try{
      const entries=Object.entries(assetSources),results=await Promise.allSettled(entries.map(async([key,src])=>[key,await loadImage(src)]));
      let loadedCount=0,failedCount=0;for(const result of results){if(result.status==='fulfilled'){const [key,im]=result.value;images[key]=im;loadedCount++;}else{failedCount++;console.warn('[Ríša Game] Asset fallback:',result.reason);}}resize();
      document.documentElement.dataset.gameStatus='ok';document.documentElement.dataset.gameVersion=VERSION;document.documentElement.dataset.assetsLoaded=String(loadedCount);document.documentElement.dataset.naturalVoice=String(dialogue.naturalAvailable);
      ui.loadStatus.textContent=failedCount?`Hotovo. ${loadedCount}/8 obrázků načteno; hra použije náhradní kresbu tam, kde obrázek chybí.`:'Hotovo. Velká výprava i hudba čekají!';ui.startBtn.disabled=false;ui.startBtn.textContent='▶ HRÁT VELKOU VÝPRAVU';
      const params=new URLSearchParams(location.search);if(params.get('autostart')==='1'){ui.startOverlay.classList.add('hidden');state.started=true;}
      if(params.get('smoketest')==='1'){draw();document.documentElement.dataset.smokeTest='passed';return;}
      requestAnimationFrame(frame);
    }catch(error){showFatalError(error instanceof Error?error.message:String(error));}
  }

  window.__RISA_GAME__={
    version:VERSION,getState:()=>JSON.parse(JSON.stringify(state)),getVoiceInfo:()=>({ready:dialogue.voiceReady,naturalAvailable:dialogue.naturalAvailable,voices:dialogue.voices.map(v=>({name:v.name,lang:v.lang,score:voiceQualityScore(v)}))}),
    level:{worldWidth:WORLD_WIDTH,worldHeight:WORLD_HEIGHT,targetDiamonds:TARGET_DIAMONDS,diamondCount:diamondSpawns.length,enemyCount:enemyDefs.length,doubleTapWindow:DOUBLE_TAP_WINDOW,normalJumpVy:NORMAL_JUMP_VY,superJumpVy:SUPER_JUMP_VY,singleMp3Soundtrack:true,ricardoVocalTrack:true,mobileSoundButton:'pointerup',crossTabAudioGuard:true,naturalVoiceDialogues:true,musicPausesForText:true,robotVoiceFallback:false}
  };
  boot();
})();
