'use strict';
const $=id=>document.getElementById(id);
const tabs=[...document.querySelectorAll('[data-track]')];
const src=['','files/Manger_HTBB_Guide.mp3','files/Manger_HTBB_Piano.mp3','files/Manger_HTBB_Melody.mp3'];
const tracks=src.map((s,i)=>{
  const a=new Audio();
  a.preload=i===1?'metadata':'none';
  a.playsInline=true;
  if(s)a.src=s;
  a.volume=[.4,1,.93,1][i];
  return a;
});
const token=new URLSearchParams(location.hash.slice(1)).get('k');
const duration=167.21;
let rows=[],phrases=[],scoreText,phraseText,ri=-1,pi=-1,selected=1,repeat=false,held=0,expanded=false;
let pos=0,request=0,ready=false,want=false,originalTask,originalAudio,tempURL,toastTimer,scrollHold=0,waiting=0;
const audio=()=>tracks[selected];
const clock=t=>Math.floor(t/60)+':'+String(Math.floor(t%60)).padStart(2,'0');
const clamp=(x,a,b)=>Math.max(a,Math.min(x,b));
const idx=(list,t)=>{let i=0;while(i<list.length-1&&t>=list[i+1].t)i++;return i};
const words=p=>p.w.map(v=>v[1]).join('');
function explain(msg,keep=false){
  clearTimeout(toastTimer);$('notice').hidden=!msg;$('notice').textContent=msg;
  if(msg&&!keep)toastTimer=setTimeout(()=>{$('notice').hidden=true},4400);
}
function modal(forUrl){
  $('modalTitle').textContent=forUrl?'分享練習連結':'與原唱對照';
  $('explain').textContent=forUrl?'複製下方完整網址給同工。':'請用領唱提供的完整分享連結，或在這裡選擇自己的原唱音檔。檔案只在這部裝置播放，不會上傳。';
  $('url').hidden=!forUrl;$('file').hidden=forUrl;
  $('dialog').showModal();
  if(forUrl){$('url').value=location.href;$('url').select()}
}
$('share').onclick=async()=>{
  try{await navigator.clipboard.writeText(location.href);const b=$('share');b.lastChild.textContent='已複製連結';setTimeout(()=>{b.lastChild.textContent='複製分享連結'},2400)}
  catch(e){modal(true)}
};
async function asset(url){
  const res=await fetch(url);
  if(!res.ok)throw Error('Missing asset '+url);
  return res;
}
function setReference(blob){
  if(tempURL)URL.revokeObjectURL(tempURL);
  originalAudio=blob;tempURL=URL.createObjectURL(blob);tracks[0].src=tempURL;
}
async function loadOriginal(){
  if(originalAudio)return originalAudio;
  if(!token)throw Error('Link missing');
  if(!originalTask)originalTask=(async()=>{
    if(!/^[A-Za-z0-9_-]{22}$/.test(token))throw Error('Link incomplete');
    const key=Uint8Array.from(atob(token.replace(/-/g,'+').replace(/_/g,'/')+'=='),c=>c.charCodeAt(0));
    const cryptoKey=await crypto.subtle.importKey('raw',key,'AES-GCM',false,['decrypt']);
    const cipher=new Uint8Array(await (await asset('files/reference.bin')).arrayBuffer());
    const bytes=await crypto.subtle.decrypt({name:'AES-GCM',iv:cipher.subarray(0,12)},cryptoKey,cipher.subarray(12));
    setReference(new Blob([bytes],{type:'audio/mpeg'}));
    return originalAudio;
  })().catch(e=>{originalTask=null;throw e});
  return originalTask;
}
function render(t){
  if(!ready)return;
  pos=t;
  const i=idx(rows,t),j=idx(phrases,t),r=rows[i],p=phrases[j];
  if(i!==ri){
    ri=i;
    $('sheet').src=r.img;
    $('sheet').alt='第 '+r.k+' 至 '+(rows[i+1]?.k-1||98)+' 小節';
    $('cursor').style.top=r.y+'%';$('cursor').style.height=r.ht+'%';
    scrollHold=0;
  }
  if(pi!==j){
    pi=j;$('sec').value=String(j);
    const cue=$('cue');cue.replaceChildren();
    if(p.w.length){
      p.w.forEach(([at,ch],z)=>{
        if(z===(p.w.length===10?5:6))cue.append('　');
        const el=document.createElement('span');el.textContent=ch;cue.append(el);
      });
    }else cue.textContent=p.s;
    $('up').firstElementChild.textContent=phrases[j+1]?'下一句':'';
    $('nextText').textContent=phrases[j+1]?(words(phrases[j+1])||phrases[j+1].s):'讓最後一個和弦自然消失';
  }
  let u=-1;while(u+1<p.w.length&&p.w[u+1][0]<=t)u++;
  [...$('cue').children].forEach((el,k)=>el.className=k===u?'active':k<u?'done':'');
  let pts=r.pts,h=0;while(h<pts.length-2&&pts[h+1][0]<=t)h++;
  const [l,x]=pts[h],[right,y]=pts[h+1],pc=x+clamp((t-l)/(right-l),0,1)*(y-x);
  $('cursor').style.left=pc+'%';$('cursor').style.display=t>=rows[0].t&&t<=rows.at(-1).end?'block':'none';
  if(expanded&&performance.now()>scrollHold){
    const box=$('viewport');const position=pc*box.scrollWidth/100;
    box.scrollLeft=clamp(position-box.clientWidth*.38,0,box.scrollWidth-box.clientWidth);
  }
  let bar=clamp(Math.floor((t-1.408)*110/180+.00005)+1,1,98);
  if(t>=158.499)bar=t<160.3?97:98;
  $('where').textContent=p.s+'　·　第 '+bar+' 小節';
  $('key').textContent=bar<65?'C 大調':'D 大調';
  $('clock').textContent=clock(t);
  $('seek').value=String(t);$('seek').style.setProperty('--pct',(100*t/duration)+'%');
}
function updateButtons(){
  const lab=want?'暫停':'播放';
  $('playIcon').setAttribute('href',want?'#i-pause':'#i-play');
  $('play').setAttribute('aria-label',lab);$('play').title=lab;
}
function sync(id){
  if(id!==request)return;
  const a=audio();
  if(!a.paused&&!a.seeking&&a.readyState>=2){
    if(repeat&&a.currentTime>=phrases[held].e-.012)jump(held);
    else render(a.currentTime);
  }
  if(want)requestAnimationFrame(()=>sync(id));
}
function seek(t,adjust=true){
  if(!ready)return;
  t=clamp(t,0,duration-.012);
  if(adjust)held=idx(phrases,t);
  render(t);
  const a=audio();
  if(a.preload==='none'&&a.readyState===0)a.preload='metadata';
  a.currentTime=t;
}
function jump(j){
  if(!ready)return;
  held=clamp(j,0,phrases.length-1);seek(phrases[held].t+.001,false);
}
function stop(){
  request++;want=false;audio().pause();updateButtons();clearTimeout(waiting);
}
async function start(){
  if(!ready)return;
  const a=audio(),id=++request;
  if(a.ended||pos>=duration-.03)seek(0);
  want=true;updateButtons();a.playbackRate=Number($('speed').value);
  if(!a.readyState||Math.abs(a.currentTime-pos)>.09)a.currentTime=pos;
  waiting=setTimeout(()=>{if(id===request&&a.readyState<3)explain('音軌載入中…',true)},600);
  try{
    await a.play();if(id!==request)return;
    clearTimeout(waiting);explain('');sync(id);
  }catch(e){
    if(id!==request)return;
    stop();explain(e.name==='NotAllowedError'?'音軌已就緒，請按播放。':'無法載入音軌，請確認連線後再按播放。');
  }
}
function toggle(){if(want)stop();else start()}
let choice=0;
async function switchTrack(i){
  if(!ready||i===selected)return;
  const action=++choice;
  if(i===0&&!originalAudio){
    if(!token){modal(false);return}
    explain('正在準備原唱…',true);
    try{await loadOriginal();if(action!==choice)return;explain('')}
    catch(e){if(action===choice)explain('原唱未能載入。請重新開啟同工傳來的完整網址，或檢查網路後重試。');return}
  }
  const was=want,t=pos;
  stop();selected=i;tabs.forEach((b,k)=>b.setAttribute('aria-pressed',String(k===selected)));
  seek(t,false);
  if(was)start();
}
tracks.forEach(a=>{
  a.addEventListener('ended',()=>{
    if(a!==audio()||a.currentTime<duration-.2)return;
    stop();if(repeat){jump(held);start()}else render(duration);
  });
  a.addEventListener('loadedmetadata',()=>{
    if(a===audio()&&Math.abs(a.currentTime-pos)>.15)a.currentTime=pos;
  });
});
tabs.forEach((el,i)=>el.onclick=()=>switchTrack(i));
$('file').onchange=e=>{const f=e.target.files?.[0];if(!f)return;$('dialog').close();setReference(f);switchTrack(0)};
$('sec').onchange=e=>jump(Number(e.target.value));
$('play').onclick=toggle;
$('speed').onchange=()=>{audio().playbackRate=Number($('speed').value)};
$('prev').onclick=()=>jump(pi-1);$('next').onclick=()=>jump(pi+1);
$('loop').onclick=()=>{if(!ready)return;repeat=!repeat;held=pi;$('loop').setAttribute('aria-pressed',String(repeat))};
$('seek').oninput=e=>seek(Number(e.target.value));
$('zoom').onclick=()=>{
  expanded=!expanded;$('score').classList.toggle('big',expanded);
  $('zoom').setAttribute('aria-pressed',String(expanded));$('zoom').querySelector('span').textContent=expanded?'縮小':'放大';
  scrollHold=0;render(pos);
};
$('viewport').addEventListener('touchstart',()=>{scrollHold=performance.now()+2200},{passive:true});
$('staff').onclick=e=>{
  if(!ready)return;
  const box=$('staff').getBoundingClientRect(),x=100*(e.clientX-box.left)/box.width;
  const p=rows[ri].pts.slice(0,-1).reduce((a,b)=>Math.abs(a[1]-x)<Math.abs(b[1]-x)?a:b);
  seek(p[0]);
};
document.querySelectorAll('[data-pos]').forEach(b=>b.onclick=()=>jump(Number(b.dataset.pos)));
document.addEventListener('keydown',e=>{
  if($('dialog').open||['SELECT','INPUT','BUTTON','A'].includes(e.target.tagName)||e.metaKey||e.ctrlKey||e.altKey||!ready)return;
  if(e.code==='Space'){e.preventDefault();toggle()}
  if(e.key==='ArrowRight')jump(pi+1);
  if(e.key==='ArrowLeft')jump(pi-1);
});
function toDataURL(b){
  return new Promise((ok,fail)=>{const reader=new FileReader();reader.onload=()=>ok(reader.result);reader.onerror=fail;reader.readAsDataURL(b)});
}
$('offline').onclick=async()=>{
  if(!ready)return;
  const b=$('offline'),status=$('saveStatus');status.hidden=false;b.disabled=true;
  status.textContent='正在整理離線琴譜與音軌…';
  try{
    const pack=await (await asset('offline.json')).json();
    let reference=token?await loadOriginal():null;
    const songs=await Promise.all(src.map(async (url,j)=>{
      if(!j)return reference?toDataURL(reference):'';
      const audioFile=new Blob([await (await asset(url)).arrayBuffer()],{type:'audio/mpeg'});
      return toDataURL(audioFile);
    }));
    if(!reference){
      pack.before=pack.before.replace('aria-pressed="true">原唱','hidden disabled aria-pressed="false">原唱').replace('aria-pressed="false">旋律＋鋼琴','aria-pressed="true">旋律＋鋼琴');
      pack.after=pack.after.replace('n=0,ri=-1','n=1,ri=-1');
    }
    const file=new Blob([pack.before,scoreText,',',phraseText,',',JSON.stringify(songs),pack.after],{type:'text/html;charset=utf-8'});
    if(reference){
      const digest=new Uint8Array(await crypto.subtle.digest('SHA-256',await file.arrayBuffer()));
      if(Array.from(digest,x=>x.toString(16).padStart(2,'0')).join('')!==pack.sha)throw Error('Incomplete file');
    }
    const ref=URL.createObjectURL(file),link=document.createElement('a');
    link.href=ref;link.download=reference?'Manger_HTBB_Compare.html':'Manger_HTBB_Practice.html';
    link.textContent='若未開始下載，請點這裡。';status.replaceChildren(link);link.click();
    setTimeout(()=>{URL.revokeObjectURL(ref);if(link.isConnected)link.remove()},180000);
  }catch(e){status.textContent='檔案未完整載入，請確認連線與分享網址後重試。'}
  finally{b.disabled=false}
};
async function init(){
  if(!token){
    $('offlineInfo').textContent='此頁提供三個練習音軌。若要一併下載原唱，請用領唱提供的完整連結開啟。';
  }else{
    $('offlineInfo').textContent='含原唱及三個練習音軌。下載後以瀏覽器開啟，請只在排練同工間分享。';
  }
  try{
    [scoreText,phraseText]=await Promise.all(['score.json','phrases.json'].map(async url=>(await asset(url)).text()));
    rows=JSON.parse(scoreText);phrases=JSON.parse(phraseText);
    $('sec').replaceChildren();
    phrases.forEach((p,j)=>{
      const label=words(p).slice(0,p.w.length===10?5:6);
      $('sec').add(new Option(clock(p.t)+'　'+p.s+(label?'　'+label:''),j));
      if([1,5,6,10,12,13,16,19].includes(j)){
        const mark=document.createElement('i');mark.style.left=(100*p.t/duration)+'%';$('ticks').append(mark);
      }
    });
    ready=true;$('play').disabled=false;render(0);
    if(token)loadOriginal().catch(()=>explain('原唱尚未載入，可先使用鋼琴與旋律音軌。'));
  }catch(e){explain('樂譜載入失敗，請重新整理網頁。下方仍可直接下載琴譜和練習檔案。',true)}
}
init();
