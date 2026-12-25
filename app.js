'use strict';
(() => {
  const $ = id => document.getElementById(id);
  const APP_VERSION = '3.1';
  const MODELS = ['gemini-3.5-flash-lite','gemini-3.8-flash'];
  const ic = name => `<svg class="icon" aria-hidden="true"><use href="#i-${name}"/></svg>`;
  const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const num = (v, max=20000) => Math.min(max, Math.max(0, Math.round(Number(v) || 0)));
  const safeGet = key => { try { return localStorage.getItem(key); } catch { return null; } };
  const safeSet = (key, value) => { try { localStorage.setItem(key, value); return true; } catch { return false; } };
  const safeSessionGet = key => { try { return sessionStorage.getItem(key); } catch { return null; } };
  const safeSessionSet = (key, value) => { try { sessionStorage.setItem(key, value); } catch {} };
  const safeSessionDelete = key => { try { sessionStorage.removeItem(key); } catch {} };
  const todayKey = () => dateKey(new Date());
  const dateKey = d => `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
  const parseDate = key => new Date(`${key}T12:00:00`);
  const dateLong = key => parseDate(key).toLocaleDateString('en-GB',{weekday:'short',day:'numeric',month:'short'});
  const timeStr = iso => new Date(iso).toLocaleTimeString('en-GB',{hour:'2-digit',minute:'2-digit'});
  const makeId = () => (crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2)}`);
  const DEFAULT_MACROS={protein:90,carbs:140,fat:50,fiber:25};
  const CALORIES_PER_GRAM={protein:4,carbs:4,fat:9};
  const LINKED_GOALS_KEY='melo-linked-goals-v31';
  const roundGram=value=>Math.round((value+Number.EPSILON)*10)/10;
  const fmtGram=value=>String(Math.round(Number(value)*10)/10);
  function parsedGram(value,fallback){
    const n=Number(value);
    return value!==null&&value!==undefined&&value!==''&&Number.isFinite(n)&&n>=0&&n<=1000?roundGram(n):fallback;
  }
  function readMacroGoals(){try{
    const stored=JSON.parse(safeGet('melo-macro-goals')||'null');
    if(!stored||typeof stored!=='object')return {...DEFAULT_MACROS};
    return Object.fromEntries(Object.keys(DEFAULT_MACROS).map(k=>[k,parsedGram(stored[k],DEFAULT_MACROS[k])]));
  }catch{return {...DEFAULT_MACROS};}}
  function caloriesFromMacros(macros){return (Number(macros.protein)||0)*4+(Number(macros.carbs)||0)*4+(Number(macros.fat)||0)*9;}
  // 0.1 g precision keeps the kcal total within about 0.5 kcal of its displayed integer.
  // Protein + carbs retain their relative share, fat takes the small rounding difference.
  function scaleMacrosToCalories(target,macros){
    const previous=caloriesFromMacros(macros);
    const base=previous>0?macros:{...DEFAULT_MACROS};
    const factor=target/caloriesFromMacros(base);
    const p0=Math.max(0,Math.min(1000,roundGram(base.protein*factor)));
    const c0=Math.max(0,Math.min(1000,roundGram(base.carbs*factor)));
    const candidates=[];
    for(let pi=-3;pi<=3;pi++)for(let ci=-3;ci<=3;ci++){
      const protein=roundGram(p0+pi/10), carbs=roundGram(c0+ci/10);
      if(protein<0||carbs<0||protein>1000||carbs>1000)continue;
      const fat=roundGram((target-protein*4-carbs*4)/9);
      if(fat<0||fat>1000)continue;
      const total=caloriesFromMacros({protein,carbs,fat});
      if(Math.round(total)===target) candidates.push({protein,carbs,fat,score:Math.abs(total-target)*10+Math.abs(pi)+Math.abs(ci)});
    }
    if(candidates.length){candidates.sort((a,b)=>a.score-b.score);const {protein,carbs,fat}=candidates[0];return {...macros,protein,carbs,fat};}
    // Unusual cases (e.g. all three initial macros zero): produce the closest sensible approximation.
    return {...macros,protein:p0,carbs:c0,fat:Math.max(0,roundGram((target-p0*4-c0*4)/9))};
  }
  function reconcileStoredGoals(){
    // One-time migration: preserve the old selected calorie goal and rebalance macros.
    // Old releases stored macros and calories independently (default 1,370 versus 1,400).
    if(safeGet(LINKED_GOALS_KEY)==='1')return;
    const target=state.goal>=500&&state.goal<=8000?state.goal:1400;
    const original=state.macroGoals;
    const difference=target-caloriesFromMacros(original);
    // For small differences change fat alone, preserving previously selected protein/carbs.
    const fatOnly=roundGram((target-original.protein*4-original.carbs*4)/9);
    let next=(Math.abs(difference)<=Math.max(60,target*.10)&&fatOnly>=0&&fatOnly<=1000)
      ?{...original,fat:fatOnly}:scaleMacrosToCalories(target,original);
    if(Math.round(caloriesFromMacros(next))!==target)next=scaleMacrosToCalories(target,original);
    state.goal=target;state.macroGoals=next;
    safeSet('melo-goal',String(target));
    safeSet('melo-macro-goals',JSON.stringify(next));
    safeSet(LINKED_GOALS_KEY,'1');
  }
  function getSettingsMacros(){
    const obj={};for(const k of Object.keys(DEFAULT_MACROS)){
      const el=$(`goal-${k}`); const raw=el?.value?.trim(); const v=Number(raw);
      if(!raw||!Number.isFinite(v)||v<0||v>1000||Math.abs(v-roundGram(v))>1e-6)return null;
      obj[k]=roundGram(v);
    }
    return obj;
  }
  function updateLinkedSettings(source){
    const calorieInput=$('goalInput');if(!calorieInput)return;
    const status=$('linkedEnergyStatus'), detail=$('linkedEnergyMath'), save=$('saveSettingsButton');
    let macros=getSettingsMacros();let calories=Number(calorieInput.value);
    let message='';let valid=false;
    if(!macros)message='Enter each macro between 0 and 1,000 g (up to 1 decimal place).';
    else if(source==='calories'){
      if(!calorieInput.value.trim()||!Number.isInteger(calories)||calories<500||calories>8000)message='Enter a daily calorie goal between 500 and 8,000 kcal.';
      else{
        macros=scaleMacrosToCalories(calories,macros);
        for(const k of ['protein','carbs','fat'])$(`goal-${k}`).value=fmtGram(macros[k]);
        valid=Math.round(caloriesFromMacros(macros))===calories;
      }
    }else{
      const exact=caloriesFromMacros(macros);
      calories=Math.round(exact);
      if(calories<500||calories>8000)message='These macros add up to '+calories.toLocaleString('en-GB')+' kcal. Choose a total between 500 and 8,000 kcal.';
      else {calorieInput.value=String(calories);valid=true;}
    }
    if(macros){
      const exact=caloriesFromMacros(macros);
      detail.textContent=`${fmtGram(macros.protein)} × 4 + ${fmtGram(macros.carbs)} × 4 + ${fmtGram(macros.fat)} × 9 = ${exact.toFixed(1)} kcal ≈ ${Math.round(exact).toLocaleString('en-GB')} kcal`;
    }else detail.textContent='Protein × 4 + carbs × 4 + fat × 9 = calories';
    status.textContent=valid?'✓ Linked — calorie and macro targets match.':(message||'Please correct the targets before saving.');
    status.classList.toggle('is-error',!valid);
    if(save)save.disabled=!valid;
    return valid;
  }

  let toastTimer;
  const state = {
    date:todayKey(), view:'today', goal:num(safeGet('melo-goal')||1400,8000), meals:[], macroGoals:readMacroGoals(), goalDescription:safeGet('melo-food-goal')||'',
    apiKey:safeGet('melo-key')||safeSessionGet('melo-session-key')||'',
    model:MODELS.includes(safeGet('melo-model'))?safeGet('melo-model'):MODELS[0],
    rememberKey:!!safeGet('melo-key'),
    draft:null, modal:null, busy:false, coachBusy:false, ideasBusy:false, voice:null, recorder:null, recording:false, recordingStream:null, voiceStart:0,
    editorOpen:false, message:'', abort:null,
  };
  reconcileStoredGoals();
  const dbPromise = new Promise(resolve => {
    if (!window.indexedDB) { resolve(null); return; }
    let r;
    try { r=indexedDB.open('melo-journal-v2', 1); } catch { resolve(null); return; }
    r.onupgradeneeded=()=>{ if(!r.result.objectStoreNames.contains('meals')) r.result.createObjectStore('meals',{keyPath:'id'}); };
    r.onsuccess=()=>resolve(r.result);
    r.onerror=()=>resolve(null);
    r.onblocked=()=>resolve(null);
  });
  async function stored(action, item=null) {
    const db=await dbPromise;
    if (!db) {
      let items=[];
      try {items=JSON.parse(safeGet('melo-fallback-meals')||'[]');} catch {}
      if(action==='all') return items;
      if(action==='put') items=items.filter(m=>m.id!==item.id).concat(item);
      if(action==='delete') items=items.filter(m=>m.id!==item);
      // Text-only fallback when browser storage is limited.
      if(!safeSet('melo-fallback-meals',JSON.stringify(items))) {
        items=items.map(m=>({...m,image:''}));
        if(!safeSet('melo-fallback-meals',JSON.stringify(items))) throw new Error('Storage is full. Export your log from Settings before adding more.');
      }
      return;
    }
    return new Promise((resolve,reject)=>{
      const tx=db.transaction('meals',action==='all'?'readonly':'readwrite');
      const store=tx.objectStore('meals');
      const r=action==='all'?store.getAll():action==='put'?store.put(item):store.delete(item);
      r.onsuccess=()=>resolve(r.result);
      r.onerror=()=>reject(r.error || new Error('Could not access saved meals.'));
    });
  }
  function toast(msg){const el=$('toast');el.textContent=msg;el.classList.add('visible');clearTimeout(toastTimer);toastTimer=setTimeout(()=>el.classList.remove('visible'),3500);}
  function getDay(date=state.date){return state.meals.filter(m=>m.date===date).sort((a,b)=>b.createdAt.localeCompare(a.createdAt));}
  function summary(meals){return meals.reduce((a,m)=>{a.calories+=num(m.result?.calories);a.protein+=num(m.result?.protein);a.carbs+=num(m.result?.carbs);a.fat+=num(m.result?.fat);a.fiber+=num(m.result?.fiber);return a;},{calories:0,protein:0,carbs:0,fat:0,fiber:0});}
  function coachSignature(meals){return meals.map(m=>`${m.id}:${m.updatedAt}`).sort().join('|');}
  function goalSignature(meals){return `${coachSignature(meals)}|${state.goal}|${JSON.stringify(state.macroGoals)}|${state.goalDescription}`;}
  function getIdeas(meals){try{const ideas=JSON.parse(safeGet(`melo-ideas-${state.date}`)||'null');return ideas?.signature===goalSignature(meals)?ideas:null;}catch{return null;}}
  const macroProgress=(name, value) => Math.min(100,Math.round(value/Math.max(1,state.macroGoals[name])*100));

  function getCoach(meals){try{const data=JSON.parse(safeGet(`melo-coach-${state.date}`)||'null');return data && data.signature===goalSignature(meals)?data:null;}catch{return null;}}
  function localTip(meals){
    if(!meals.length) return {head:'No pressure, just a picture',body:'Snap a meal and Melo will do the estimating. No food scales or database searching.'};
    const totals=summary(meals);
    if(meals.length===1) return {head:'One meal at a time',body:meals[0].result.tip || 'Great start. Try describing hidden extras like oils, spreads or sauce for a more useful estimate.'};
    if(meals.some(m=>m.result.confidence==='low')) return {head:'A small detail could help',body:'Some portions are uncertain today. Telling Melo about oils, sauces or serving sizes can improve the estimate.'};
    if(meals.length>=2 && totals.protein < meals.length*15) return {head:'A little more protein?',body:'Today’s logged meals look relatively light in protein. Consider yogurt, beans, eggs or another protein you enjoy.'};
    if(meals.length>=2 && totals.fiber<meals.length*4) return {head:'Think about fiber',body:'Your logged meals may be on the low-fiber side. Fruit, vegetables, lentils or whole grains are easy additions.'};
    return {head:'A little daily perspective',body:meals.find(m=>m.result.tip)?.result.tip || 'Good variety takes time. Focus on portions that feel satisfying and on gentle consistency.'};
  }
  function render(){
    $('mainContent').innerHTML=state.view==='history'?renderHistory():state.view==='settings'?renderSettings():renderToday();
    document.querySelectorAll('.nav-item[data-view]').forEach(n=>n.classList.toggle('active',n.dataset.view===state.view));
    $('openSettings').setAttribute('aria-pressed',String(state.view==='settings'));
    if(state.view==='settings')updateLinkedSettings('initial');
    renderModal();
  }
  function renderToday(){
    const meals=getDay();const s=summary(meals);const today=state.date===todayKey();const pct=Math.min(100,Math.round(s.calories/state.goal*100));
    const shareTotal=Math.max(1,s.protein*4+s.carbs*4+s.fat*9);
    const tip=getCoach(meals);const fallback=localTip(meals);
    const balance=s.calories>state.goal ? `${(s.calories-state.goal).toLocaleString('en-GB')} kcal above your chosen goal · estimates vary` : `${(state.goal-s.calories).toLocaleString('en-GB')} kcal to your chosen goal`;
    return `<section class="heading-row"><div><div class="eyebrow">YOUR GENTLE FOOD JOURNAL</div><h1 class="page-title">${today?'Hello, sunshine ☀️':'Your food diary'}</h1><p class="subtitle">${today?'Make it simple, one meal at a time.':'A look back at what you logged.'}</p></div><div><div class="date-picker"><button data-action="prev-day" aria-label="Previous day">${ic('back')}</button><button data-action="next-day" aria-label="Next day" ${today?'disabled':''}>${ic('next')}</button></div><div class="date-small">${esc(dateLong(state.date))}</div></div></section>
    <section class="goal-card"><div class="goal-top"><span>${today?'Today’s energy':'Energy logged'}</span><button class="mini-button" data-action="settings">Goal ${state.goal.toLocaleString('en-GB')} ${ic('edit')}</button></div><div class="calorie-row"><div><div class="calorie-value">${s.calories.toLocaleString('en-GB')}<span class="calorie-unit">kcal</span></div><div class="calorie-sub">${esc(balance)}</div></div><div class="ring" style="--progress:${pct}%"><div class="ring-inside"><div><strong>${Math.round(s.calories/state.goal*100)}%</strong><span>of daily goal</span></div></div></div></div><div class="macro-grid">${[['Protein',s.protein,'protein'],['Carbs',s.carbs,'carbs'],['Fat',s.fat,'fat']].map(([name,value,color])=>`<div class="macro-stat"><div class="macro-name">${name}</div><span class="macro-quantity">${value}<small> / ${state.macroGoals[color]} g</small></span><div class="progress-track" role="progressbar" aria-label="${name} target" aria-valuenow="${value}" aria-valuemin="0" aria-valuemax="${state.macroGoals[color]}"><span class="progress-fill progress-${color}" style="width:${macroProgress(color,value)}%"></span></div></div>`).join('')}</div><div class="fiber-info">Fiber: <b>${s.fiber} / ${state.macroGoals.fiber} g</b> <span>· Your macros and calories are linked in Settings</span></div></section>
    <section class="snap-panel"><button class="snap-button" data-action="new"><span class="snap-icon">${ic('camera')}</span> Snap your meal <span aria-hidden="true">↗</span></button><div class="snap-footer"><span>Photo + a few words. Done.</span><button data-action="new-text" class="text-action">No photo?</button></div></section>
    <section class="insight-card"><span class="insight-icon">${ic('sparkles')}</span><div><div class="insight-title">${esc(tip?'Melo’s daily reflection':fallback.head)}</div><div class="insight-body">${esc(tip?`${tip.positive} ${tip.suggestion}`:fallback.body)}</div>${meals.length?`<button data-action="coach" class="insight-ai" ${state.coachBusy?'disabled':''}>${state.coachBusy?'Thinking…':'✨ Get AI daily feedback'}</button>`:''}</div></section>
    ${renderIdeas(meals)}
    <section><div class="list-header"><h2>${today?'Today’s bites':'Meals logged'}</h2><span class="list-count">${meals.length} ${meals.length===1?'meal':'meals'}</span></div><div class="meal-list">${meals.length?meals.map(mealCard).join(''):`<div class="empty-card"><div class="empty-art">${ic('camera')}</div><strong>Nothing logged yet</strong><p>A food photo is enough to get started. Add what you know, and Melo estimates the rest.</p><button class="secondary-pill" data-action="sample">Explore a sample meal</button></div>`}</div></section>
    <p class="footnote">Estimates only. AI cannot see hidden oils or measure portions precisely. This journal isn't medical advice.</p>`;
  }
  function renderIdeas(meals){
    const saved=getIdeas(meals);const list=saved?.ideas||[];
    return `<section class="ideas-card"><div class="ideas-head"><div><div class="eyebrow">A LITTLE INSPIRATION</div><h2>What could I eat next?</h2><p>Meal ideas shaped by your goals and today's diary.</p></div><span class="idea-emoji" aria-hidden="true">🥑</span></div>
      ${state.goalDescription?`<div class="goal-pill">Your goal: ${esc(state.goalDescription.slice(0,160))}</div>`:'<p class="ideas-note">Add a food goal in Settings to personalize these ideas.</p>'}
      ${list.length?`<div class="ideas-list">${list.map(i=>`<article class="idea-item"><div class="idea-item-top"><h3>${esc(i.name)}</h3><span>${num(i.calories)} kcal*</span></div><div class="idea-macro">${num(i.protein)}g protein · ${num(i.carbs)}g carbs · ${num(i.fat)}g fat</div><p>${esc(i.why)}</p><details><summary>Ingredients & how to make it</summary><div class="idea-detail"><b>Ingredients:</b> ${esc(i.ingredients.join(' · '))}<p>${esc(i.prep)}</p></div></details></article>`).join('')}</div><p class="ideas-note">*Approximate values for a proposed serving, not a meal you've logged.</p>`:''}
      <button class="btn btn-soft btn-block ideas-action" data-action="ideas" ${state.ideasBusy?'disabled':''}>${ic('sparkles')} ${state.ideasBusy?'Finding ideas…':list.length?'Refresh meal ideas':'Suggest 3 healthy meals'}</button>
      ${!list.length?'<p class="ideas-note">Suggestions need your connected Gemini key. They are never automatically added to your diary.</p>':''}</section>`;
  }
  function mealCard(m){const r=m.result||{};return `<button class="meal-card" data-action="open-meal" data-id="${esc(m.id)}">${m.image?`<img class="meal-photo" alt="Logged meal photo" src="${esc(m.image)}"/>`:`<span class="meal-photo meal-placeholder">🥗</span>`}<span class="meal-card-middle"><span class="meal-card-name">${esc(r.name||'Meal')}${m.source==='sample'?'<span class="sample-label">Sample</span>':''}</span><span class="meal-card-meta">${num(r.protein)}g protein · ${num(r.carbs)}g carbs · ${num(r.fat)}g fat</span><span class="meal-card-time">${timeStr(m.createdAt)}</span></span><span class="meal-card-right"><span class="meal-card-kcal">${num(r.calories)} <small>kcal</small></span><br/>${ic('next')}</span></button>`;}
  function renderHistory(){
    const days=[...new Set(state.meals.map(m=>m.date))].sort().reverse();
    return `<div class="eyebrow">YOUR DAYS, AT A GLANCE</div><h1 class="page-title">Your history</h1><p class="subtitle">Every day counts as useful information, not a scorecard.</p>${days.length?days.map(day=>{const meals=getDay(day),total=summary(meals);return `<button class="history-day" data-action="history-day" data-day="${esc(day)}"><span><strong>${esc(dateLong(day))}</strong><small>${meals.length} logged ${meals.length===1?'item':'items'} · Tap to open</small></span><span class="history-day-right"><b>${total.calories}</b><small>kcal</small></span></button>`;}).join(''):`<div class="empty-card" style="margin-top:24px"><div class="empty-art">${ic('history')}</div><strong>Future memories start here</strong><p>As you log meals, each day's summary will appear here.</p><button class="secondary-pill" data-action="today">Back to today</button></div>`}`;
  }
  function renderSettings(){
    return `<div class="eyebrow">PERSONALIZE MELO</div><h1 class="page-title">Make it yours</h1><p class="subtitle">A few preferences, then you're ready to snap.</p>
      <section class="settings-card"><h2 class="settings-title">Daily energy & macros <span class="linked-pill">Linked</span></h2>
      <p class="field-hint">Change your calorie target to scale protein, carbs and fat together. Change any macro to recalculate calories automatically.</p>
      <label class="field-label" for="goalInput">Calories per day</label><input id="goalInput" class="field" type="number" min="500" max="8000" step="1" inputmode="numeric" value="${state.goal}"/>
      <div class="macro-settings-grid">
      ${[['protein','Protein'],['carbs','Carbs'],['fat','Fat'],['fiber','Fiber']].map(([key,label])=>`<label class="field-label" for="goal-${key}">${label} (g)<input id="goal-${key}" class="field" type="number" min="0" max="1000" step="0.1" inputmode="decimal" value="${fmtGram(state.macroGoals[key])}"/></label>`).join('')}</div>
      <div class="linked-calculation"><div class="linked-calc-title">How your energy target is calculated</div><div class="linked-calc-formula" id="linkedEnergyMath" aria-live="polite">${fmtGram(state.macroGoals.protein)} × 4 + ${fmtGram(state.macroGoals.carbs)} × 4 + ${fmtGram(state.macroGoals.fat)} × 9 ≈ ${state.goal} kcal</div><div class="linked-calc-status" id="linkedEnergyStatus" role="status">✓ Linked — calorie and macro targets match.</div></div>
      <p class="field-hint">Fiber is a separate goal and isn't added again: it overlaps with carbohydrate. This 4/4/9 calculation is a planning approximation; actual food calories can differ. These targets are user-selected, not personalized medical advice.</p></section>
      <section class="settings-card"><h2 class="settings-title">Your food goals & preferences</h2><p class="field-hint">Tell Melo what matters to you: satisfying meals, more protein, less dairy, quick cooking, allergies, budget, anything you like. Meal ideas and AI feedback will use this.</p><label class="field-label" for="foodGoalInput">My goal (optional)</label><textarea class="field textarea" id="foodGoalInput" maxlength="900" rows="4" placeholder="e.g. I want filling, high-fiber meals with plenty of protein; soy milk instead of dairy; easy dinners.">${esc(state.goalDescription)}</textarea><p class="field-hint">Your goal is saved on this device. It is sent to Gemini when you request meal suggestions or AI daily feedback.</p></section>
      <section class="settings-card"><h2 class="settings-title">${ic('sparkles')} AI meal analysis</h2><p class="field-hint">Paste your key below. Test the connection before trying a food photo. Never upload the key to GitHub.</p>
      <label class="field-label" for="apiInput">Gemini API key</label>
      <input id="apiInput" type="password" class="field key-input" placeholder="Paste your AI Studio key" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false" enterkeyhint="done" value="${esc(state.apiKey)}" aria-describedby="keyHelp" />
      <div class="key-actions"><button type="button" class="btn btn-soft" data-action="paste-key">${ic('download')} Paste key</button><button type="button" class="btn btn-soft" data-action="toggle-key" aria-pressed="false">${ic('edit')} Show key</button></div>
      <p class="field-hint" id="keyHelp">Copy the key from AI Studio, then tap <b>Paste key</b>. If iPhone asks to allow pasting, tap Allow. You can also tap/hold inside the box and choose Paste. Do not type the key manually.</p>
      <label class="field-label" for="modelInput">AI model</label>
      <select id="modelInput" class="field"><option value="gemini-3.5-flash-lite" ${state.model===MODELS[0]?'selected':''}>Gemini 3.5 Flash-Lite · default</option><option value="gemini-3.8-flash" ${state.model===MODELS[1]?'selected':''}>Gemini 3.8 Flash · alternative</option></select>
      <label style="display:flex;align-items:center;gap:8px;font-size:12px;color:#6b816e;margin-top:12px"><input type="checkbox" id="rememberKey" ${state.rememberKey?'checked':''} style="accent-color:#305c40;width:18px;height:18px"/> Remember the key on this device (less secure)</label>
      <div class="key-actions"><button type="button" class="btn btn-soft btn-block" data-action="test-key">${ic('sparkles')} Test AI connection</button></div>
      <div id="keyTestResult" class="connection-status" role="status" aria-live="polite">No test yet. This checks both the key and selected AI model.</div>
      <p class="field-hint">Need a key? <a href="https://aistudio.google.com/apikey" target="_blank" rel="noopener noreferrer" style="color:#3f7849">Open Google AI Studio</a>. A valid key can still fail if the project is restricted, has no quota, or needs billing. The connection test will show the problem.</p>
      <button id="saveSettingsButton" class="btn btn-main btn-block" style="margin-top:17px" data-action="save-settings">${ic('check')} Save settings</button>
      <p class="field-hint">Privacy: this GitHub Pages prototype sends requests directly from the phone to Google. A key saved on the device is not production-grade security. API usage may cost money.</p></section>
      <section class="settings-card"><h2 class="settings-title">Your data</h2><p class="field-hint">Meals and small photos are saved on this device, not synced to an account. Export a backup before changing phones or clearing browser data.</p><div class="btn-row"><button class="btn btn-soft" data-action="export">${ic('download')} Export backup</button><button class="btn btn-soft" data-action="import">${ic('upload')} Import</button></div><div class="divider"></div><button class="btn btn-danger btn-block" data-action="clear-data">${ic('trash')} Delete all logged meals</button></section>
      <p class="field-hint" style="text-align:center">Melo v${APP_VERSION} · linked calorie + macro goals</p>
      <p class="settings-notice">${ic('lock')} <b>Privacy:</b> AI analysis sends your photo, description and any recorded voice clip to Google's Gemini API. Saved meal logs normally remain in this browser. Installed web apps may have separate storage from Safari; start logging in the installed app.</p>`;
  }
  function newDraft(opts={}){releaseVoice();state.draft={id:null,date:state.date,createdAt:new Date().toISOString(),image:'',description:'',result:null,source:'ai',chat:[],...opts};state.editorOpen=false;state.message='';state.modal='compose';renderModal();}
  function renderModal(){
    const root=$('modalRoot');
    if (!state.modal){root.innerHTML='';document.body.style.overflow='';return;}
    document.body.style.overflow='hidden';
    let inner='';
    if(state.modal==='compose')inner=renderCompose();
    else if(state.modal==='loading')inner=`<div class="sheet-handle"></div><div class="sheet-heading"><h2>Melo is thinking…</h2><button class="x-button" data-action="cancel" aria-label="Cancel">${ic('close')}</button></div><div class="loading-state"><div class="loader"></div><strong>Looking at your plate</strong><p>Estimating portions, ingredients and macros. This may take a little while.</p></div>`;
    else if(state.modal==='meal')inner=renderMealEditor();
    root.innerHTML=`<div class="overlay" id="overlay"><section class="sheet" role="dialog" aria-modal="true" aria-label="${state.modal==='meal'?'Edit meal':'Add a meal'}">${inner}</section></div>`;
  }
  function renderCompose(){const d=state.draft||{};return `<div class="sheet-handle"></div><div class="sheet-heading"><h2>What's on your plate?</h2><button class="x-button" data-action="close-modal" aria-label="Close">${ic('close')}</button></div><div class="photo-choice">${d.image?`<img alt="Your food photo preview" src="${esc(d.image)}"/>`:`<div class="photo-choice-empty">${ic('image')}<span>Snap or upload a food photo</span></div>`}</div><div class="photo-choice-actions"><button class="btn btn-soft" data-action="capture">${ic('camera')} Camera</button><button class="btn btn-soft" data-action="gallery">${ic('image')} Gallery</button></div>
    <label class="field-label" for="mealDescription">Add a few details <span style="font-weight:500;color:#9aa99b">(optional)</span></label><textarea class="field textarea" id="mealDescription" placeholder="e.g. Chicken with rice. The sauce is Greek yogurt, not mayo.">${esc(d.description)}</textarea>
    <div class="voice-box"><div class="voice-info"><strong>Or describe it with your voice</strong><small>Speak naturally about sauces, oils and portions (up to 30 seconds).</small></div>
      ${state.recording?`<button class="btn voice-btn voice-recording" data-action="voice-stop">${ic('check')} Stop recording</button><div class="voice-status" role="status">● Recording… tap Stop when finished</div>`:state.voice?`<div class="voice-playback"><audio controls preload="metadata" src="${esc(state.voice.url)}" aria-label="Your voice description"></audio><button class="tiny-link" data-action="voice-discard">Remove</button></div><button class="btn voice-btn" data-action="voice-start">${ic('mic')} Record again</button><div class="voice-status">Recording ready (${state.voice.seconds}s). Melo will use it with your photo.</div>`:`<button class="btn voice-btn" data-action="voice-start">${ic('mic')} Record voice note</button><div class="voice-status">Requires microphone permission. Voice is sent to Gemini only when analyzing.</div>`}
    </div><p class="field-hint">Photo, text and voice can be combined. You can also log a text-only or voice-only meal.</p><div id="composeError"></div><div class="btn-row"><button class="btn btn-main btn-block" data-action="analyze" ${state.recording?'disabled':''}>${ic('sparkles')} Analyze my meal ${ic('arrow')}</button></div><p class="meter-caption" style="text-align:center;margin:14px 0 0">Melo stores your meal photo and details, but not the original voice recording.</p>`;}
  function renderMealEditor(){
    const d=state.draft||{};const r=d.result||{};
    const ingredients=Array.isArray(r.ingredients)?r.ingredients:[];
    return `<div class="sheet-handle"></div><div class="sheet-heading"><h2>${d.id?'Your logged meal':'Melo’s estimate'}${d.source==='sample'?'<span class="sample-label">Demo</span>':''}</h2><button class="x-button" data-action="close-modal" aria-label="Close">${ic('close')}</button></div>
      <div class="result-preview">${d.image?`<img src="${esc(d.image)}" alt="Meal photo"/>`:'<div class="result-preview-placeholder">🥗</div>'}<div><div class="result-name">${esc(r.name||'Your meal')}</div><div class="result-sub">${esc(d.description||'Based on your meal details')} ${r.confidence?`· ${esc(r.confidence)} confidence`:''}</div></div></div>
      <div class="nutrition-box"><div class="nutrition-main"><b>${num(r.calories)}</b><span>kcal</span><small>${num(r.low)}–${num(r.high)} estimate</small></div><div class="nutrition-macros">${[['Protein',r.protein],['Carbs',r.carbs],['Fat',r.fat]].map(([label,value])=>`<div class="nutrition-macro"><b>${num(value)}g</b><span>${label}</span></div>`).join('')}</div></div>
      <div class="micro-head"><span>What Melo counted</span><span class="badge">Approximate</span></div>
      <div class="ingredients">${ingredients.length?ingredients.map(i=>`<div class="ingredient-row"><div><strong>${esc(i.name)}</strong><small>${esc(i.portion)}</small></div><div class="ingredient-total">${num(i.calories)} kcal</div></div>`).join(''):'<div class="field-hint">Individual ingredients could not be separated reliably.</div>'}</div>
      <div class="note-box"><strong>💡 Melo’s thought:</strong> ${esc(r.tip||'Portion sizes and sauces can change the estimate.')}${r.explanation?`<br><span style="color:#8f836d">${esc(r.explanation)}</span>`:''}</div>
      <div class="micro-head"><span>Does it look right?</span><button class="tiny-link" data-action="toggle-manual">${state.editorOpen?'Hide manual edits':'Edit numbers manually'}</button></div>
      <div class="quick-chips"><button class="chip" data-action="scale" data-mult="0.85">−15% calories</button><button class="chip" data-action="scale" data-mult="1.15">+15% calories</button><button class="chip" data-action="quick-chat" data-message="I ate only half the food shown. Please recalculate for the amount eaten.">I ate half</button></div>
      ${state.editorOpen?`<div class="adjust-fields"><label><span class="field-label">Meal name</span><input id="manualName" class="field" value="${esc(r.name)}"/></label><label><span class="field-label">Calories</span><input id="manualCalories" class="field" type="number" min="0" inputmode="numeric" value="${num(r.calories)}"/></label><label><span class="field-label">Protein (g)</span><input id="manualProtein" class="field" type="number" min="0" inputmode="numeric" value="${num(r.protein)}"/></label><label><span class="field-label">Carbs (g)</span><input id="manualCarbs" class="field" type="number" min="0" inputmode="numeric" value="${num(r.carbs)}"/></label><label><span class="field-label">Fat (g)</span><input id="manualFat" class="field" type="number" min="0" inputmode="numeric" value="${num(r.fat)}"/></label><label><span class="field-label">Fiber (g)</span><input id="manualFiber" class="field" type="number" min="0" inputmode="numeric" value="${num(r.fiber)}"/></label></div><button class="btn btn-soft btn-block" style="margin-top:11px" data-action="manual-save">${ic('check')} Apply my numbers</button>`:''}
      <div class="chat-section"><div class="chat-title">${ic('message')} Tell Melo what to change</div><div class="chat-log" aria-live="polite">${d.chat.length?d.chat.map(m=>`<div class="chat-message ${m.role==='user'?'chat-user':'chat-ai'}">${esc(m.text)}</div>`).join(''):'<div class="chat-message chat-ai">Not quite right? Tell me what you know. For example: “That’s Greek yogurt sauce, not mayonnaise” or “It was 2 tablespoons of olive oil.”</div>'}</div><div class="chat-form"><textarea id="correctionInput" placeholder="What should I correct?" aria-label="Correction for AI">${esc(state.message)}</textarea><button class="send-btn" data-action="send-correction" aria-label="Send correction">${ic('send')}</button></div></div>
      <div class="savebar">${d.id?`<button class="btn btn-danger" data-action="delete-meal" aria-label="Delete meal">${ic('trash')}</button>`:''}<button class="btn btn-main" data-action="save-meal">${ic('check')} ${d.id?'Save changes':'Add meal to day'}</button></div>`;
  }
  function closeModal(){if(state.busy){toast('Still processing. Tap cancel to stop.');return;}releaseVoice();state.modal=null;state.draft=null;state.editorOpen=false;renderModal();}
  function setView(view){releaseVoice();state.view=view;state.modal=null;state.draft=null;render();window.scrollTo({top:0,behavior:'instant'});}
  function changeDay(delta){const d=parseDate(state.date);d.setDate(d.getDate()+delta);if(dateKey(d)>todayKey())return;state.date=dateKey(d);render();}
  function releaseVoice(){
    if(state.recorder?.state==='recording'){try{state.recorder.stop();}catch{}}
    state.recordingStream?.getTracks().forEach(t=>t.stop());state.recordingStream=null;state.recorder=null;state.recording=false;
    if(state.voice?.url){URL.revokeObjectURL(state.voice.url);}state.voice=null;
  }
  async function startVoice(){
    if(state.recording)return;
    if(!navigator.mediaDevices?.getUserMedia||!window.MediaRecorder){toast('This browser does not support microphone recording. You can still type or use keyboard dictation.');return;}
    try{
      const stream=await navigator.mediaDevices.getUserMedia({audio:{echoCancellation:true,noiseSuppression:true}});
      if(!state.draft||state.modal!=='compose'){stream.getTracks().forEach(t=>t.stop());return;}
      const types=['audio/mp4','audio/webm;codecs=opus','audio/webm','audio/ogg'];
      const supported=types.find(t=>MediaRecorder.isTypeSupported?.(t));
      const recorder=new MediaRecorder(stream,supported?{mimeType:supported,audioBitsPerSecond:56000}:{audioBitsPerSecond:56000});
      const chunks=[];
      if(state.voice?.url)URL.revokeObjectURL(state.voice.url);state.voice=null;
      state.recorder=recorder;state.recordingStream=stream;state.voiceStart=Date.now();state.recording=true;
      const fallbackMime=(recorder.mimeType||supported||'audio/mp4').split(';')[0];
      recorder.ondataavailable=e=>{if(e.data?.size)chunks.push(e.data);};
      recorder.onerror=()=>{toast('Recording failed. Try again or type your description.');finishVoice(true);};
      recorder.onstop=()=>{
        stream.getTracks().forEach(t=>t.stop());
        if(state.recorder!==recorder)return;
        state.recordingStream=null;state.recorder=null;state.recording=false;
        const blob=new Blob(chunks,{type:fallbackMime});
        if(blob.size>0&&blob.size<5_000_000){state.voice={blob,mime:fallbackMime,url:URL.createObjectURL(blob),seconds:Math.max(1,Math.round((Date.now()-state.voiceStart)/1000))};}
        else if(blob.size>=5_000_000)toast('Recording was too large. Try a shorter note.');
        else toast('Nothing was recorded. Try again.');
        if(state.modal==='compose')renderModal();
      };
      recorder.start();renderModal();
      const recorded=recorder;
      setTimeout(()=>{if(state.recorder===recorded&&recorded.state==='recording'){stopVoice();toast('Voice note reached 30 seconds.');}},30000);
    }catch(err){state.recordingStream?.getTracks().forEach(t=>t.stop());state.recordingStream=null;state.recorder=null;state.recording=false;
      toast(err?.name==='NotAllowedError'?'Microphone permission blocked. Allow access in the browser or use text.':'Microphone unavailable. Try text instead.');if(state.modal==='compose')renderModal();}
  }
  function stopVoice(){if(state.recorder?.state==='recording'){try{state.recorder.stop();}catch{}}}
  function finishVoice(discard){if(discard){releaseVoice();if(state.modal==='compose')renderModal();}else stopVoice();}
  async function voiceDataURL(blob){return new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(reader.result);reader.onerror=()=>reject(new Error('Could not read the voice recording.'));reader.readAsDataURL(blob);});}
  async function handlePhoto(file){
    if(!file)return;
    if(!file.type.startsWith('image/') && !/\.(heic|heif|jpg|jpeg|png|webp)$/i.test(file.name)){toast('Choose a food photo, please.');return;}
    if(file.size>35*1024*1024){toast('This image is too large. Try a smaller one.');return;}
    try{const img=await new Promise((resolve,reject)=>{const u=URL.createObjectURL(file),im=new Image();im.onload=()=>{URL.revokeObjectURL(u);resolve(im)};im.onerror=()=>{URL.revokeObjectURL(u);reject(new Error('Could not open this image.'))};im.src=u;});const width=img.naturalWidth,height=img.naturalHeight;const max=1150;const ratio=Math.min(1,max/Math.max(width,height));const c=document.createElement('canvas');c.width=Math.max(1,Math.round(width*ratio));c.height=Math.max(1,Math.round(height*ratio));const ctx=c.getContext('2d');ctx.fillStyle='#fff';ctx.fillRect(0,0,c.width,c.height);ctx.drawImage(img,0,0,c.width,c.height);state.draft.image=c.toDataURL('image/jpeg',.72);renderModal();toast('Photo ready. Add details or analyze.');}catch(e){toast(e.message||'Sorry, that photo could not be loaded.');}
  }
  function buildMealPrompt(d, correction=''){
    const previous=correction?JSON.stringify(d.result):'none';
    return `You are Melo, a friendly practical nutrition ESTIMATOR, not a diet coach enforcing restrictions. Analyze a food/drink photo with the user's details. Do NOT invent certainty or imply you weighed food. Use the user's words as the authority for ingredients, sauces, consumed portion and hidden oils. If a nutrition label is readable, prioritize it. Estimate total CALORIES and macros for what was ACTUALLY CONSUMED, not necessarily everything visible. If an ingredient is unknown, explain assumptions. Output numeric kcal and whole grams, plausible uncertainty low/high around total, give one gentle actionable nutrition suggestion based on this specific meal. Never shame foods, reward restriction or prescribe 1,400 kcal as universally appropriate.
    ${correction?`This is a CORRECTION to a previous estimate. Preserve all known user details. User correction: ${correction}. Previous estimate JSON: ${previous}. Previous photo and initial description are supplied; revise affected ingredients and totals, not just verbal reassurance.`:`This is the INITIAL estimate.`}
    User's typed meal description: ${d.description||'(none)'}. The photo ${d.image?'is included':'is not available'}. ${!correction&&state.voice?'A short AUDIO voice description is also included. Transcribe it in the voice_transcript field. Treat it as user-supplied ingredient/portion information.':'No audio is attached.'} Be concise and use English.
    Return ONLY one valid JSON object, no markdown, with EXACT keys: "name" (short string), "calories" (positive integer kcal), "protein" (integer grams), "carbs" (integer grams), "fat" (integer grams), "fiber" (integer grams), "low" (integer kcal plausible lower bound), "high" (integer kcal upper bound), "confidence" (one of low/medium/high), "tip" (one short friendly specific sentence), "explanation" (one short sentence saying key assumption or correction), "ingredients" (array of objects each with "name" string, "portion" string like 'about 120 g' or '1 tbsp', "calories" integer), "voice_transcript" (short faithful transcription of audio if supplied, otherwise empty string). Ingredient calories should approximately sum to total. Include oil, sauces and drinks when described. No other keys. If there is no recognizable food and no adequate description, return a valid estimate with low confidence and explain it needs better input.`;
  }
  function buildDailyPrompt(meals){return `You are Melo, a supportive nonjudgmental food diary assistant. Given a day's logged meals with ESTIMATED calories and macros, reflect on patterns WITHOUT diagnosing conditions, suggesting severe calorie restriction, or shaming food choices. Avoid presenting 1400 kcal as a recommended daily intake. If incomplete logging, do not assume foods weren't eaten. Give a genuinely specific positive observation AND one easy change for next time, informed by meals and macros. User's personal goals/preferences: ${state.goalDescription||'(not given)'}. Self-selected daily macro targets (g): ${JSON.stringify(state.macroGoals)}. Avoid judging a partial day as a complete record. Return ONLY JSON: {"positive":"one brief positive statement", "suggestion":"one brief practical gentle suggestion"}. Diary:\n${JSON.stringify(meals.map(m=>({name:m.result.name,calories:m.result.calories,protein:m.result.protein,carbs:m.result.carbs,fat:m.result.fat,fiber:m.result.fiber,tip:m.result.tip,ingredients:m.result.ingredients})))}`;}
  function parseAIResult(response){
    const parts=response?.candidates?.[0]?.content?.parts||[];
    const text=parts.filter(p=>typeof p.text==='string').map(p=>p.text).join('\n').trim();
    if(!text) throw new Error('AI did not return a readable estimate. Try another photo or more details.');
    try{return JSON.parse(text.replace(/^```(?:json)?\s*/i,'').replace(/```\s*$/,''));}catch{throw new Error('The AI reply could not be read. Please retry.');}
  }
  function normalizeResult(obj){
    if(!obj||typeof obj!=='object'||!Number.isFinite(Number(obj.calories))||Number(obj.calories)<=0)throw new Error('Melo could not identify a usable portion. Try a clearer photo or describe the meal.');
    const calories=num(obj.calories,12000);let low=num(obj.low,12000)||Math.round(calories*.78),high=num(obj.high,12000)||Math.round(calories*1.22);
    low=Math.min(low,calories);high=Math.max(high,calories);
    return {name:String(obj.name||'Meal').slice(0,90),calories,protein:num(obj.protein,1000),carbs:num(obj.carbs,1000),fat:num(obj.fat,1000),fiber:num(obj.fiber,300),low,high,confidence:['low','medium','high'].includes(obj.confidence)?obj.confidence:'low',tip:String(obj.tip||'A portion estimate is only a starting point.').slice(0,350),explanation:String(obj.explanation||'Based on visible ingredients and supplied details.').slice(0,400),ingredients:Array.isArray(obj.ingredients)?obj.ingredients.slice(0,20).map(i=>({name:String(i.name||'Ingredient').slice(0,90),portion:String(i.portion||'estimated portion').slice(0,90),calories:num(i.calories,12000)})):[]};
  }
  function normalizeKey(value){return String(value||'').replace(/\s+/g,'').trim();}
  function apiError(status,json,model){
    const code=json?.error?.status||'';
    const msg=String(json?.error?.message||json?.message||'').slice(0,320);
    if(status===400){
      if(/api.?key|invalid.*key/i.test(msg))return new Error('Invalid API key (400). Copy the full key again from Google AI Studio.');
      return new Error('Gemini rejected the request (400). '+msg);
    }
    if(status===401)return new Error('API key was not accepted (401). Copy it again directly from Google AI Studio.');
    if(status===403)return new Error('Access denied (403). Your Google AI project/key may be restricted or lack API/billing access. Check its status in AI Studio. '+(msg?'Details: '+msg:''));
    if(status===404)return new Error(`Model not available (404): ${model}. In Settings, try Gemini 3.8 Flash and test again.`);
    if(status===429)return new Error('Gemini quota/rate limit reached (429). Check AI Studio → Rate limits or Billing. '+(msg?'Details: '+msg:''));
    if(status===503||status===500)return new Error(`Gemini service temporarily unavailable (${status}). Retry later.`);
    return new Error(`Gemini error ${status}${code?' ('+code+')':''}: ${msg||'No details returned.'}`);
  }
  async function callGemini(payload,key,model,signal){
    let response;
    try{response=await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`,{
      method:'POST',headers:{'Content-Type':'application/json','x-goog-api-key':key},body:JSON.stringify(payload),signal});}
    catch(e){if(e?.name==='AbortError')throw e;
      throw new Error('Network/browser connection failed. Check internet access and try Safari; a blocker, VPN or browser restriction may be blocking Gemini.');}
    let json;try{json=await response.json();}catch{throw new Error(`Gemini returned an unreadable response (HTTP ${response.status}).`);}
    if(!response.ok)throw apiError(response.status,json,model);
    return json;
  }
  async function geminiRequest(prompt, imageData='', signal, audioData=''){
    const parts=[{text:prompt}];if(imageData?.startsWith('data:image/')){const [prefix,base64]=imageData.split(',');parts.push({inline_data:{mime_type:prefix.match(/data:(.*?);/)?.[1]||'image/jpeg',data:base64}});}
    if(audioData?.startsWith('data:audio/')){const [prefix,base64]=audioData.split(',');parts.push({inline_data:{mime_type:prefix.match(/data:(.*?);/)?.[1]?.split(';')[0]||'audio/mp4',data:base64}});}
    const payload={contents:[{role:'user',parts}],generationConfig:{temperature:0.2,responseMimeType:'application/json',maxOutputTokens:3000}};
    if(!state.apiKey) throw new Error('Open Settings, paste a Gemini key and tap Save settings. Use Test AI connection first.');
    const json=await callGemini(payload,state.apiKey,state.model,signal);
    return parseAIResult(json);
  }
  function showKeyTest(message,success=false){const el=$('keyTestResult');if(!el)return;el.textContent=message;el.classList.toggle('is-success',success);el.classList.toggle('is-error',!success);}
  async function pasteKey(){
    const input=$('apiInput');if(!input)return;
    try{
      if(!navigator.clipboard?.readText)throw new Error('Clipboard button not supported on this device.');
      const copied=normalizeKey(await navigator.clipboard.readText());
      if(!copied){showKeyTest('Your clipboard is empty. Copy the Gemini key in AI Studio first.');return;}
      if(copied.length<20||copied.length>300){showKeyTest('Clipboard does not look like a Gemini API key. Please copy the key itself, not the surrounding text.');return;}
      input.value=copied;showKeyTest('Key pasted successfully. Now tap Test AI connection.',true);toast('Key pasted ✓');
    }catch{input.type='text';input.focus();showKeyTest('Automatic clipboard access was blocked. Tap and hold inside the key field → Paste. Show-key mode is on so iPhone permits normal text editing.');}
  }
  function toggleKey(){const input=$('apiInput');if(!input)return;input.type=input.type==='password'?'text':'password';const button=document.querySelector('[data-action="toggle-key"]');if(button){button.textContent=input.type==='text'?'Hide key':'Show key';button.setAttribute('aria-pressed',String(input.type==='text'));}}
  async function testKey(){
    const input=$('apiInput');const btn=document.querySelector('[data-action="test-key"]');const key=normalizeKey(input?.value),model=$('modelInput')?.value||MODELS[0];
    if(!key){showKeyTest('No key entered. Copy your key from Google AI Studio, then tap Paste key.');return;}
    if(!MODELS.includes(model)){showKeyTest('Select one of the listed Gemini models.');return;}
    if(btn){btn.disabled=true;btn.textContent='Testing connection…';}
    showKeyTest('Connecting to Google Gemini…');
    try{
      const payload={contents:[{role:'user',parts:[{text:'Reply with the single word OK.'}]}],generationConfig:{maxOutputTokens:100}};
      const result=await callGemini(payload,key,model);
      if(!result?.candidates?.length){showKeyTest('Google accepted the request but returned no usable AI result. Try the alternative model.');return;}
      showKeyTest(`Connected! Your key works with ${model}. Tap Save settings, then try a photo.`,true);
    }catch(e){showKeyTest(e.message||'Connection failed.');}
    finally{if(btn){btn.disabled=false;btn.innerHTML=`${ic('sparkles')} Test AI connection`;}}
  }
  async function analyze(correction=''){
    if(state.busy)return;const d=state.draft;if(!d)return;
    if(!correction){d.description=$('mealDescription')?.value?.trim()||d.description;if(state.recording){toast('Stop recording before analyzing.');return;}if(!d.image&&!d.description&&!state.voice){toast('Add a photo, text or voice description first.');return;}}
    state.busy=true;state.abort=new AbortController();const wasModal=state.modal;state.modal='loading';renderModal();
    try{const audio=(!correction&&state.voice)?await voiceDataURL(state.voice.blob):'';
      const raw=await geminiRequest(buildMealPrompt(d,correction),d.image,state.abort.signal,audio);
      if(!correction&&state.voice){const transcript=String(raw.voice_transcript||'').trim().slice(0,1400);if(transcript)d.description=[d.description,`Voice: ${transcript}`].filter(Boolean).join(' | ');releaseVoice();}
      d.result=normalizeResult(raw);
      if(correction){d.chat.push({role:'user',text:correction},{role:'ai',text:d.result.explanation||'I updated the meal estimate.'});}
      state.modal='meal';state.editorOpen=false;state.message='';renderModal();
    }catch(e){state.modal=wasModal==='meal'?'meal':'compose';renderModal();toast(e.message||'Analysis failed. Try again.');
      if(state.modal==='compose'){$('composeError').innerHTML=`<div class="error-box">${esc(e.message||'Analysis failed.')}</div>`;}
      else {$('modalRoot').querySelector('.chat-section')?.insertAdjacentHTML('beforebegin',`<div class="error-box">${esc(e.message||'Please retry.')}</div>`);}
    }finally{state.busy=false;state.abort=null;}
  }
  async function saveDraft(){
    const d=state.draft;if(!d?.result)return;
    const now=new Date().toISOString();const meal={...d,updatedAt:now,createdAt:d.createdAt||now};
    try{if(!meal.id)meal.id=makeId();await stored('put',meal);state.meals=state.meals.filter(m=>m.id!==meal.id);
      state.meals.push(meal);closeModal();render();toast('Meal saved to your day ✓');}
    catch(e){toast(e.message||'Could not save your meal.');}
  }
  async function commitDraft(){
    const d=state.draft;if(!d?.result)return;
    if(!d.id)d.id=makeId();
    await saveDraft();
  }
  async function deleteDraft(){
    const d=state.draft;if(!d?.id)return;if(!confirm('Delete this logged meal?'))return;
    try{await stored('delete',d.id);state.meals=state.meals.filter(m=>m.id!==d.id);closeModal();render();toast('Meal deleted.');}catch(e){toast(e.message||'Could not delete meal.');}
  }
  function scaleDraft(mult){const r=state.draft?.result;if(!r)return;for(const k of ['calories','protein','carbs','fat','fiber','low','high'])r[k]=num(r[k]*mult);for(const ingredient of r.ingredients)ingredient.calories=num(ingredient.calories*mult);r.explanation=`You adjusted this estimate by ${Math.round((mult-1)*100)}%. Macros were scaled with it. For accuracy, tell Melo which portion changed.`;state.draft.chat.push({role:'user',text:`${mult<1?'Lower':'Raise'} estimate ${Math.round(Math.abs(mult-1)*100)}%`},{role:'ai',text:r.explanation});renderModal();}
  function manualUpdate(){const d=state.draft,r=d?.result;if(!r)return;
    const controls=[['name','manualName'],['calories','manualCalories'],['protein','manualProtein'],['carbs','manualCarbs'],['fat','manualFat'],['fiber','manualFiber']];
    for(const [key,id] of controls){const el=$(id);if(!el)continue;r[key]=key==='name'?(el.value.trim().slice(0,90)||'Meal'):num(el.value,key==='calories'?12000:1000);}
    r.low=Math.min(r.low,r.calories);r.high=Math.max(r.high,r.calories);r.explanation='You manually updated the numbers. Ingredient details may no longer add up exactly.';d.chat.push({role:'user',text:'I adjusted the nutrition numbers manually.'});state.editorOpen=false;renderModal();toast('Your numbers are applied.');
  }
  async function dailyAI(){const meals=getDay();if(!meals.length){toast('Log a meal first.');return;}if(state.coachBusy)return;state.coachBusy=true;render();try{const raw=await geminiRequest(buildDailyPrompt(meals));if(typeof raw.positive!=='string'||typeof raw.suggestion!=='string')throw new Error('Could not read the reflection.');safeSet(`melo-coach-${state.date}`,JSON.stringify({signature:goalSignature(meals),positive:raw.positive.slice(0,320),suggestion:raw.suggestion.slice(0,420)}));toast('Your reflection is ready.');}catch(e){toast(e.message||'AI feedback unavailable.');}finally{state.coachBusy=false;render();}}
  function buildIdeasPrompt(meals){
    const totals=summary(meals);const remaining=state.goal-totals.calories;
    return `You are Melo, a creative, helpful meal-idea assistant. Suggest exactly THREE different achievable, appetizing and balanced meals appropriate for the user's described preferences, allergens, and goals. Do not diagnose diseases or prescribe dietary restriction. The calorie target is USER-SELECTED and not medical advice; do not assume the diary is a full record or force a tiny meal even if remaining kcal is small or negative. If targets or remaining values appear tight, give sensible satisfying ideas, not starvation or compensatory restriction. Offer variety and practical ingredients commonly found in German supermarkets. Use estimated serving-level nutrition, not false precision. Current user goal/preferences: ${state.goalDescription||'(not specified)'}. User-entered daily energy goal: ${state.goal} kcal. User-entered macro goals in grams: ${JSON.stringify(state.macroGoals)}. Already logged today: ${JSON.stringify(meals.map(m=>({meal:m.result.name,calories:m.result.calories,protein:m.result.protein,carbs:m.result.carbs,fat:m.result.fat})))}. Approx logged totals: ${JSON.stringify(totals)}. Remaining energy relative to chosen target: ${remaining} kcal (not a hard meal limit). Return ONLY JSON: {"ideas":[{"name":"short appealing name","why":"one sentence connecting the idea to user's goal, if known","calories":integer,"protein":integer,"carbs":integer,"fat":integer,"ingredients":["ingredient and approximate amount"],"prep":"1–2 easy sentences"}]}. No other keys.`;
  }
  async function suggestMeals(){
    if(state.ideasBusy)return;
    if(!state.apiKey){toast('Set up your Gemini key in Settings first.');return;}
    const when=state.date;const meals=getDay();const signature=goalSignature(meals);
    state.ideasBusy=true;render();
    try{
      const raw=await geminiRequest(buildIdeasPrompt(meals));
      if(!Array.isArray(raw.ideas)||raw.ideas.length<1)throw new Error('Gemini did not return meal ideas.');
      const ideas=raw.ideas.slice(0,3).map(v=>({name:String(v.name||'Meal idea').slice(0,90),why:String(v.why||'A balanced option to try.').slice(0,320),calories:num(v.calories,6000),protein:num(v.protein,400),carbs:num(v.carbs,400),fat:num(v.fat,400),ingredients:Array.isArray(v.ingredients)?v.ingredients.slice(0,14).map(x=>String(x).slice(0,100)):[],prep:String(v.prep||'Prepare to taste.').slice(0,500)}));
      safeSet(`melo-ideas-${when}`,JSON.stringify({signature,ideas}));toast('Three new meal ideas are ready.');
    }catch(e){toast(e.message||'Could not get meal suggestions.');}
    finally{state.ideasBusy=false;render();}
  }
  function sample(){newDraft({source:'sample',description:'Example only: grilled chicken, rice, vegetables and yogurt sauce.',result:{name:'Chicken, rice & vegetables',calories:550,protein:41,carbs:54,fat:19,fiber:6,low:450,high:670,confidence:'medium',tip:'The vegetables add fiber and color. The yogurt-based sauce can be lighter than creamy mayonnaise.',explanation:'Illustrative sample numbers only; this is not based on a real photograph.',ingredients:[{name:'Grilled chicken',portion:'about 140 g',calories:230},{name:'Cooked rice',portion:'about 160 g',calories:205},{name:'Mixed vegetables',portion:'1 serving',calories:55},{name:'Yogurt sauce',portion:'2 tbsp',calories:60}]}});state.modal='meal';renderModal();}
  function openMeal(id){const meal=state.meals.find(m=>m.id===id);if(!meal)return;newDraft(structuredClone(meal));state.modal='meal';renderModal();}
  function saveSettings(){
    if(!updateLinkedSettings('save')){toast('Make the calorie and macro targets valid before saving.');return;}
    const macros=getSettingsMacros(), calculated=Math.round(caloriesFromMacros(macros));
    const g=Number($('goalInput')?.value);
    if(!Number.isInteger(g)||g!==calculated||g<500||g>8000){toast('Your calorie and macro targets must match.');return;}
    state.macroGoals=macros;safeSet('melo-macro-goals',JSON.stringify(macros));state.goalDescription=String($('foodGoalInput')?.value||'').trim().slice(0,900);safeSet('melo-food-goal',state.goalDescription);
    state.goal=g;safeSet('melo-goal',String(state.goal));
    state.apiKey=normalizeKey($('apiInput').value);state.rememberKey=$('rememberKey').checked;state.model=MODELS.includes($('modelInput').value)?$('modelInput').value:MODELS[0];safeSet('melo-model',state.model);
    if(state.rememberKey&&state.apiKey){safeSet('melo-key',state.apiKey);safeSessionDelete('melo-session-key');}
    else {try{localStorage.removeItem('melo-key');}catch{};safeSessionSet('melo-session-key',state.apiKey);}
    toast('Settings saved.');setView('today');
  }
  function exportData(){const data={version:4,exportedAt:new Date().toISOString(),goal:state.goal,macroGoals:state.macroGoals,goalDescription:state.goalDescription,meals:state.meals};const url=URL.createObjectURL(new Blob([JSON.stringify(data,null,2)],{type:'application/json'}));const a=document.createElement('a');a.href=url;a.download=`melo-backup-${todayKey()}.json`;a.click();setTimeout(()=>URL.revokeObjectURL(url),2000);toast('Backup downloaded. Keep it private.');}
  async function importData(file){if(!file)return;try{const text=await file.text();if(text.length>30_000_000)throw new Error('Backup is too large.');const data=JSON.parse(text);if(!Array.isArray(data.meals))throw new Error('This is not a valid Melo backup.');if(!confirm(`Import ${data.meals.length} meals? Existing meals with matching IDs will be replaced.`))return;
    let count=0;for(const m of data.meals.slice(0,8000)){if(!m?.id||!/^\d{4}-\d{2}-\d{2}$/.test(m.date)||!m.result)continue;const cleaned={id:String(m.id).slice(0,120),date:m.date,createdAt:String(m.createdAt||new Date().toISOString()),updatedAt:String(m.updatedAt||new Date().toISOString()),image:typeof m.image==='string' && m.image.startsWith('data:image/')?m.image:'',description:String(m.description||'').slice(0,2000),result:normalizeResult(m.result),chat:Array.isArray(m.chat)?m.chat.slice(0,40).map(x=>({role:x.role==='user'?'user':'ai',text:String(x.text||'').slice(0,1000)})):[],source:m.source==='sample'?'sample':'ai'};await stored('put',cleaned);count++;}
    if(data.version>=3&&confirm('Also restore the calorie target, macro targets and food goal from this backup?')){
      if(Number.isFinite(Number(data.goal))&&Number(data.goal)>=500&&Number(data.goal)<=8000){state.goal=Math.round(Number(data.goal));safeSet('melo-goal',String(state.goal));}
      if(data.macroGoals&&typeof data.macroGoals==='object'){
        const restored=Object.fromEntries(Object.keys(DEFAULT_MACROS).map(k=>[k,parsedGram(data.macroGoals[k],DEFAULT_MACROS[k])]));
        state.macroGoals=scaleMacrosToCalories(state.goal,restored);
        safeSet('melo-macro-goals',JSON.stringify(state.macroGoals));
      }else{
        state.macroGoals=scaleMacrosToCalories(state.goal,state.macroGoals);
        safeSet('melo-macro-goals',JSON.stringify(state.macroGoals));
      }
      state.goalDescription=String(data.goalDescription||'').slice(0,900);safeSet('melo-food-goal',state.goalDescription);
    }
    state.meals=await stored('all');toast(`Imported ${count} meals.`);render();}catch(e){toast(e.message||'Could not import that file.');}finally{$('importInput').value='';}}
  async function clearAll(){if(!confirm('Delete ALL meals and photos saved on this device? This cannot be undone without an exported backup.'))return;
    try{for(const m of state.meals)await stored('delete',m.id);state.meals=[];render();toast('Your food diary is now empty.');}catch(e){toast('Some meals could not be deleted.');}}
  // Event delegation keeps the app fast and avoids attaching handlers to recreated dialogs.
  document.addEventListener('click',async e=>{
    if(e.target.closest('#openSettings')){setView('settings');return;}
    if(e.target.closest('#navAdd')){newDraft();return;}
    const nav=e.target.closest('.nav-item[data-view]');if(nav){setView(nav.dataset.view);return;}
    if(e.target.id==='overlay'){closeModal();return;}
    const el=e.target.closest('[data-action]');if(!el)return;
    const action=el.dataset.action;
    if(action==='new'||action==='new-text'){newDraft();if(action==='new-text')setTimeout(()=>$('mealDescription')?.focus(),50);}
    else if(action==='capture'){$('captureInput').click();}
    else if(action==='gallery'){$('galleryInput').click();}
    else if(action==='close-modal')closeModal();
    else if(action==='cancel'){state.abort?.abort();state.modal=state.draft?.result?'meal':'compose';state.busy=false;renderModal();toast('Analysis cancelled.');}
    else if(action==='analyze')await analyze();
    else if(action==='voice-start')await startVoice();
    else if(action==='voice-stop')stopVoice();
    else if(action==='voice-discard'){releaseVoice();renderModal();toast('Voice clip removed.');}
    else if(action==='ideas')await suggestMeals();
    else if(action==='open-meal')openMeal(el.dataset.id);
    else if(action==='save-meal')await commitDraft();
    else if(action==='delete-meal')await deleteDraft();
    else if(action==='scale')scaleDraft(Number(el.dataset.mult));
    else if(action==='toggle-manual'){state.editorOpen=!state.editorOpen;renderModal();}
    else if(action==='manual-save')manualUpdate();
    else if(action==='send-correction'){state.message=$('correctionInput').value.trim();if(!state.message)return toast('Tell Melo what needs correcting.');await analyze(state.message);}
    else if(action==='quick-chat'){await analyze(el.dataset.message);}
    else if(action==='prev-day')changeDay(-1);
    else if(action==='next-day')changeDay(1);
    else if(action==='today'){state.date=todayKey();setView('today');}
    else if(action==='history-day'){state.date=el.dataset.day;setView('today');}
    else if(action==='settings')setView('settings');
    else if(action==='save-settings')saveSettings();
    else if(action==='paste-key')await pasteKey();
    else if(action==='toggle-key')toggleKey();
    else if(action==='test-key')await testKey();
    else if(action==='coach')await dailyAI();
    else if(action==='sample')sample();
    else if(action==='export')exportData();
    else if(action==='import')$('importInput').click();
    else if(action==='clear-data')await clearAll();
  });
  document.addEventListener('input',e=>{
    if(e.target.id==='mealDescription'&&state.draft)state.draft.description=e.target.value;
    if(e.target.id==='correctionInput')state.message=e.target.value;
    if(e.target.id==='goalInput')updateLinkedSettings('calories');
    else if(/^goal-(protein|carbs|fat|fiber)$/.test(e.target.id))updateLinkedSettings('macros');
  });
  $('captureInput').addEventListener('change',async e=>{await handlePhoto(e.target.files?.[0]);e.target.value='';});
  $('galleryInput').addEventListener('change',async e=>{await handlePhoto(e.target.files?.[0]);e.target.value='';});
  $('importInput').addEventListener('change',async e=>await importData(e.target.files?.[0]));
  document.addEventListener('keydown',e=>{if(e.key==='Escape'&&state.modal&&!state.busy)closeModal();if(e.key==='Enter'&&(e.ctrlKey||e.metaKey)&&e.target.id==='correctionInput'){e.preventDefault();document.querySelector('[data-action="send-correction"]')?.click();}});
  (async()=>{try{state.meals=await stored('all')||[];}catch(e){toast('Could not load saved meals; check browser storage settings.');}render();if('serviceWorker' in navigator&&location.protocol==='https:')navigator.serviceWorker.register('./sw.js?v=3.1').catch(()=>{});})();
})();
