'use strict';
const $=id=>document.getElementById(id);
const icons={
 upload:'<path d="M12 16V4m-4 4 4-4 4 4M4 15v5h16v-5"/>',
 arrow:'<path d="M5 12h14m-5-5 5 5-5 5"/>',
 heart:'<path d="M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1.1-1.1a5.5 5.5 0 0 0-7.8 7.8L12 21l8.8-8.6a5.5 5.5 0 0 0 0-7.8Z"/>',
 close:'<path d="m6 6 12 12M6 18 18 6"/>',
 edit:'<path d="m15 4 5 5M4 20l4-1L20 7a2.8 2.8 0 0 0-4-4L4 15l-1 6Z"/>',
 info:'<circle cx="12" cy="12" r="9"/><path d="M12 11v6m0-10v.1"/>',
 sort:'<path d="M6 5v14m-3-3 3 3 3-3M12 5h9m-9 5h7m-7 5h5"/>',
 check:'<path d="m5 12 4 4L19 6"/>'
};
function icon(name){return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${icons[name]}</svg>`;}
const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
let favorites=new Set();try{favorites=new Set(JSON.parse(localStorage.getItem('mung-favorites')||'[]'));}catch{}
const state={shelterId:"all",shelters:[],dogs:[],samples:[],image:null,eyes:null,sampleId:null,ranked:null,onlyFavorites:false,busy:false,controller:null,detailId:null};
const edit={stage:'crop',image:null,prepared:null,originalPrepared:null,beforeMask:null,zoom:1,pan:{x:0,y:0},points:[],eyes:[],drag:null,autoBusy:false,autoApplied:false,autoError:null,autoPhase:null,autoRunId:0};
const canvas=$('editCanvas'),ctx=canvas.getContext('2d');
for(const [id,name] of Object.entries({uploadIcon:'upload',matchIcon:'arrow',infoIcon:'info',favoriteFilterIcon:'heart',sortIcon:'sort',editPhoto:'edit',closeEditor:'close',closeDetail:'close',closeAbout:'close'}))$(id).innerHTML=icon(name);

function status(text,error=false){$('queryStatus').textContent=text;$('queryStatus').classList.toggle('error',error);}
function saveFavorites(){try{localStorage.setItem('mung-favorites',JSON.stringify([...favorites]));}catch{}$('favoriteCount').textContent=favorites.size;}
function toggleFavorite(id){favorites.has(id)?favorites.delete(id):favorites.add(id);saveFavorites();renderDogs();if(state.detailId===id)renderDetailFavorite();}
function currentDogs(){
 let dogs=state.ranked?state.ranked.map(r=>({...state.dogs.find(d=>d.id===r.id),rank:r.rank})):state.dogs;
 dogs=dogs.filter(d=>state.shelterId==='all'||d.shelterId===state.shelterId);
 return state.onlyFavorites?dogs.filter(d=>favorites.has(d.id)):dogs;
}
function renderDogs(){
 const dogs=currentDogs();$('resultCount').textContent=dogs.length;$('favoriteFilter').setAttribute('aria-pressed',String(state.onlyFavorites));
 $('resultLabel').textContent=state.ranked?'사진으로 조금 더 가까워진':'작은 인연을 기다리는';
 $('resultTitle').firstChild.textContent=state.onlyFavorites?'관심 있는 반려견 ':state.ranked?'당신을 위한 추천 순서 ':'반려견 둘러보기 ';
 $('resultDescription').textContent=state.ranked?'등록된 후보를 사진 기반 추천 순서로 정렬했어요.':'사진을 선택하면 추천 순서로 보여드려요.';
 $('sortLabel').innerHTML=icon('sort')+(state.ranked?'추천순':'등록순');
 $('dogGrid').innerHTML=dogs.length?dogs.map((d,i)=>`<article class="dog-card" style="animation-delay:${Math.min(i,8)*25}ms"><div class="dog-photo"><button class="dog-photo-button" data-detail="${esc(d.id)}" aria-label="${esc(d.name)} 사진 크게 보기"><img src="${esc(d.image)}" alt="${esc(d.name)}" ${i>5?'loading="lazy"':''} width="256" height="256"></button>${d.rank?`<span class="rank-badge ${d.rank<=3?'top':''}">${d.rank<=3?'추천 ':''}${d.rank}위</span>`:''}<button class="heart-button ${favorites.has(d.id)?'is-favorite':''}" data-favorite="${esc(d.id)}" aria-label="${esc(d.name)} 관심 ${favorites.has(d.id)?'해제':'등록'}" aria-pressed="${favorites.has(d.id)}">${icon('heart')}</button></div><div class="dog-info"><div><h3 class="dog-name">${esc(d.name)}</h3><p class="dog-id">${esc(d.shelterName||d.id)}</p><p class="notice-number">${esc(d.noticeNo||'')}</p></div><a href="#" class="dog-arrow" data-detail="${esc(d.id)}" aria-label="${esc(d.name)} 상세 보기">${icon('arrow')}</a></div></article>`).join(''):'<div class="empty-state">아직 관심 목록이 비어 있어요.<br>마음이 가는 반려견의 하트를 눌러주세요.</div>';
}
function renderSamples(){
 $('samples').innerHTML=state.samples.map(s=>`<button class="sample-button ${state.sampleId===s.id?'selected':''}" data-sample="${esc(s.id)}" aria-label="${esc(s.label)} 선택"><img src="${esc(s.image)}" alt=""></button>`).join('');
}
function setPhoto(image,eyes,sampleId=null){
 state.controller?.abort();state.busy=false;state.image=image;state.eyes=eyes;state.sampleId=sampleId;state.ranked=null;
 $('queryImage').src=image;$('queryPreview').hidden=false;$('uploadZone').hidden=true;$('photoActions').hidden=false;
 $('matchBtn').disabled=false;$('matchIcon').innerHTML=icon('arrow');$('matchText').textContent='추천 순서 보기';
 document.querySelector('.results').classList.remove('result-busy');$('resultMessage').hidden=true;status('사진 준비가 끝났어요. 추천 순서를 확인해 보세요.');renderSamples();renderDogs();
}
function resetPhoto(){
 state.controller?.abort();Object.assign(state,{image:null,eyes:null,sampleId:null,ranked:null,busy:false});
 $('queryPreview').hidden=true;$('uploadZone').hidden=false;$('photoActions').hidden=true;$('matchBtn').disabled=true;$('queryImage').removeAttribute('src');
 $('matchIcon').innerHTML=icon('arrow');$('matchText').textContent='추천 순서 보기';$('resultMessage').hidden=true;document.querySelector('.results').classList.remove('result-busy');
 status('사진은 이 기기에서만 처리돼요.');renderSamples();renderDogs();
}
async function readDataUrl(blob){return new Promise((resolve,reject)=>{const r=new FileReader();r.onload=()=>resolve(r.result);r.onerror=reject;r.readAsDataURL(blob);});}
async function loadImage(src){return new Promise((resolve,reject)=>{const im=new Image();im.onload=()=>resolve(im);im.onerror=reject;im.src=src;});}
async function chooseSample(id){
 const s=state.samples.find(x=>x.id===id);if(!s)return;
 try{const res=await fetch(s.image);if(!res.ok)throw new Error();const data=await readDataUrl(await res.blob());setPhoto(data,s.eyes,s.id);}catch{status('예시 사진을 불러오지 못했어요. 다시 선택해 주세요.',true);}
}
async function chooseFile(file){
 if(!file)return;
 if(!['image/png','image/jpeg','image/webp'].includes(file.type)){status('JPG, PNG, WebP 사진을 선택해 주세요.',true);return;}
 if(file.size>10_000_000){status('10MB 이하의 사진을 선택해 주세요.',true);return;}
 state.controller?.abort();state.controller=null;state.busy=true;
 $('matchBtn').disabled=true;$('matchIcon').innerHTML='<span class="spinner"></span>';$('matchText').textContent='사진을 열고 있어요';
 status('사진을 불러오고 있어요. 잠시만 기다려 주세요.');
 try{
  const data=await readDataUrl(file);const im=await loadImage(data);
  if(im.width*im.height>25_000_000)throw new Error('사진이 너무 커요. 2,500만 픽셀 이하 사진을 선택해 주세요.');
  openEditor(im);status('얼굴 영역을 맞추면 배경을 자동으로 정리해요.');
 }catch(err){status(err.message||'사진을 열지 못했어요. 다른 사진으로 시도해 주세요.',true);}
 finally{state.busy=false;$('matchBtn').disabled=!state.image;$('matchIcon').innerHTML=icon('arrow');$('matchText').textContent='추천 순서 보기';}
}
async function runMatch(){
 if(!state.image||!state.eyes||state.busy)return;
 const controller=new AbortController();state.controller=controller;state.busy=true;
 $('matchBtn').disabled=true;$('matchIcon').innerHTML='<span class="spinner"></span>';$('matchText').textContent='추천 순서를 찾고 있어요';status('선택한 보호소의 반려견을 살펴보고 있어요.');
 document.querySelector('.results').classList.add('result-busy');$('resultMessage').hidden=true;
 try{
  const ranked=await MungshinInference.rank(state.image,state.eyes,state.shelterId,state.dogs,state.sampleId);
  const result={ranked};
  if(state.controller!==controller)return;
  state.ranked=result.ranked;state.onlyFavorites=false;renderDogs();
  status('추천 순서가 준비됐어요. 새로운 만남을 둘러보세요.');
  $('resultMessage').textContent='사진 기반 추천이 완료됐어요. 1위부터 차례로 만나보세요.';$('resultMessage').hidden=false;
  $('matchText').textContent='다시 추천 순서 보기';
 }catch(err){if(err.name!=='AbortError'){status(err.message||'연결을 확인한 뒤 다시 시도해 주세요.',true);$('matchText').textContent='추천 순서 보기';}}
 finally{if(state.controller===controller){state.busy=false;$('matchBtn').disabled=!state.image;$('matchIcon').innerHTML=icon('arrow');document.querySelector('.results').classList.remove('result-busy');}}
}

function openEditor(im){
 Object.assign(edit,{stage:'crop',image:im,prepared:null,originalPrepared:null,beforeMask:null,zoom:1,pan:{x:0,y:0},points:[],eyes:[],drag:null,autoBusy:false,autoApplied:false,autoError:null,autoPhase:null,autoRunId:edit.autoRunId+1});$('zoom').value=1;
 updateEditor();$('editor').showModal();
}
function clampPan(){
 const scale=Math.max(512/edit.image.width,512/edit.image.height)*edit.zoom;
 const limitX=(edit.image.width*scale-512)/2,limitY=(edit.image.height*scale-512)/2;
 edit.pan.x=Math.max(-limitX,Math.min(limitX,edit.pan.x));edit.pan.y=Math.max(-limitY,Math.min(limitY,edit.pan.y));
}
function drawEditor(){
 ctx.clearRect(0,0,512,512);ctx.fillStyle='#f1f3ed';ctx.fillRect(0,0,512,512);
 if(edit.stage==='crop'){
  const scale=Math.max(512/edit.image.width,512/edit.image.height)*edit.zoom;
  ctx.drawImage(edit.image,256-edit.image.width*scale/2+edit.pan.x,256-edit.image.height*scale/2+edit.pan.y,edit.image.width*scale,edit.image.height*scale);
  ctx.strokeStyle='#ffffffa6';ctx.lineWidth=1;
  for(const v of [512/3,1024/3]){ctx.beginPath();ctx.moveTo(v,0);ctx.lineTo(v,512);ctx.stroke();ctx.beginPath();ctx.moveTo(0,v);ctx.lineTo(512,v);ctx.stroke();}
 }else{
  // The image is separate from overlays. Eye markers are never exported.
  ctx.drawImage(edit.prepared,0,0,512,512);
  if(edit.stage==='mask'&&edit.points.length){
   ctx.beginPath();edit.points.forEach((p,i)=>i?ctx.lineTo(p.x*512,p.y*512):ctx.moveTo(p.x*512,p.y*512));
   if(edit.points.length>=3){ctx.closePath();ctx.fillStyle='#3658481c';ctx.fill();}ctx.lineWidth=2;ctx.strokeStyle='#365848';ctx.stroke();
   for(const p of edit.points){ctx.beginPath();ctx.arc(p.x*512,p.y*512,4,0,Math.PI*2);ctx.fillStyle='#365848';ctx.fill();ctx.strokeStyle='#fff';ctx.lineWidth=1.5;ctx.stroke();}
  }
  if(edit.stage==='eyes'){
   for(let i=0;i<edit.eyes.length;i++){
    const p=edit.eyes[i],x=p.x*512,y=p.y*512;ctx.strokeStyle='#b65f43';ctx.lineWidth=2;ctx.beginPath();ctx.moveTo(x-9,y);ctx.lineTo(x+9,y);ctx.moveTo(x,y-9);ctx.lineTo(x,y+9);ctx.stroke();
    ctx.fillStyle='#fff';ctx.beginPath();ctx.arc(x+15,y-15,9,0,Math.PI*2);ctx.fill();ctx.fillStyle='#965d42';ctx.font='11px sans-serif';ctx.textAlign='center';ctx.fillText(String(i+1),x+15,y-11);
   }
  }
 }
}
function cropPrepared(){
 const out=document.createElement('canvas');out.width=out.height=256;const c=out.getContext('2d');
 const scale=Math.max(256/edit.image.width,256/edit.image.height)*edit.zoom;
 c.drawImage(edit.image,128-edit.image.width*scale/2+edit.pan.x/2,128-edit.image.height*scale/2+edit.pan.y/2,edit.image.width*scale,edit.image.height*scale);
 return out;
}
function clonePrepared(source){
 const out=document.createElement('canvas');out.width=source.width;out.height=source.height;out.getContext('2d').drawImage(source,0,0);return out;
}
function maskedPrepared(){
 if(edit.points.length<3)return edit.prepared;
 const out=document.createElement('canvas');out.width=out.height=256;const c=out.getContext('2d');c.drawImage(edit.prepared,0,0);
 const mask=document.createElement('canvas');mask.width=mask.height=256;const m=mask.getContext('2d');m.beginPath();edit.points.forEach((p,i)=>i?m.lineTo(p.x*256,p.y*256):m.moveTo(p.x*256,p.y*256));m.closePath();m.fillStyle='#000';m.fill();
 c.globalCompositeOperation='destination-in';c.drawImage(mask,0,0);return out;
}
async function autoRemoveBackground(){
 if(edit.stage!=='mask'||!edit.originalPrepared||edit.autoBusy)return;
 const runId=++edit.autoRunId;
 Object.assign(edit,{autoBusy:true,autoApplied:false,autoError:null,autoPhase:'loading',points:[]});
 edit.prepared=clonePrepared(edit.originalPrepared);updateEditor();
 try{
  if(!window.MungshinBackground)throw new Error('배경 삭제 기능을 불러오지 못했어요.');
  const result=await window.MungshinBackground.remove(edit.originalPrepared,phase=>{
   if(runId!==edit.autoRunId||edit.stage!=='mask')return;edit.autoPhase=phase;updateEditor();
  });
  if(runId!==edit.autoRunId||edit.stage!=='mask')return;
  edit.prepared=result.canvas;edit.autoApplied=true;edit.autoError=null;edit.autoPhase=null;
 }catch(err){
  if(runId!==edit.autoRunId||edit.stage!=='mask')return;
  edit.prepared=clonePrepared(edit.originalPrepared);edit.autoApplied=false;edit.autoError=err.message||'자동 배경 삭제를 완료하지 못했어요.';edit.autoPhase=null;
 }finally{
  if(runId===edit.autoRunId&&edit.stage==='mask'){edit.autoBusy=false;updateEditor();}
 }
}
function updateEditor(){
 document.querySelectorAll('#editorSteps li').forEach(li=>li.classList.toggle('current',li.dataset.step===edit.stage));
 $('zoomControl').hidden=edit.stage!=='crop';$('autoBackgroundRow').hidden=edit.stage!=='mask';$('editorBack').hidden=edit.stage==='crop';$('editorNext').disabled=edit.autoBusy||(edit.stage==='eyes'&&edit.eyes.length!==2);
 canvas.style.cursor=edit.stage==='crop'?'grab':'crosshair';
 if(edit.stage==='crop'){
  $('editorTitle').textContent='얼굴 영역을 맞춰주세요';$('editorHelp').textContent='사진을 움직이거나 확대해 머리 전체가 들어오도록 맞춰주세요.';$('editorTip').textContent='머리카락과 귀까지 포함하면 좋아요.';$('resetEditor').textContent='위치 초기화';$('editorNext').textContent='다음: 배경 정리';
 }else if(edit.stage==='mask'){
  const phaseText={loading:'원본 배경 삭제 모델(약 53MB)을 불러오고 있어요. 첫 실행은 잠시 걸릴 수 있어요.',processing:'얼굴과 머리 윤곽을 찾고 있어요.',finishing:'배경을 투명하게 정리하고 있어요.'};
  $('editorTitle').textContent=edit.autoBusy?'배경을 자동으로 정리하고 있어요':edit.autoApplied?'배경을 자동으로 지웠어요':'배경을 확인해 주세요';
  $('editorHelp').textContent='자동 결과를 확인하세요. 더 자르고 싶다면 머리 윤곽을 따라 점을 찍어 수동으로 보정할 수 있어요.';
  $('editorTip').textContent=edit.autoBusy?(phaseText[edit.autoPhase]||phaseText.processing):edit.autoError?`${edit.autoError} 다시 시도하거나 수동 윤곽을 사용해 주세요.`:edit.points.length?`윤곽 점 ${edit.points.length}개 · 3개 이상 지정하면 추가로 잘라내요.`:edit.autoApplied?'자동 배경 삭제가 끝났어요. 머리카락과 얼굴이 잘리지 않았는지 확인해 주세요.':'원본을 사용 중이에요. 자동 삭제를 다시 실행하거나 수동 윤곽을 지정할 수 있어요.';
  $('autoBackground').disabled=edit.autoBusy;$('autoBackground').textContent=edit.autoBusy?'자동 배경 삭제 중…':edit.autoApplied?'원본으로 되돌리기':'자동 배경 삭제 다시 실행';
  $('resetEditor').textContent='수동 윤곽 다시 지정';$('editorNext').textContent=edit.points.length>=3?'윤곽 적용하고 다음':'확인하고 다음';
 }else{
  $('editorTitle').textContent='양쪽 눈의 중심을 눌러주세요';$('editorHelp').textContent='사진에서 두 눈의 중심을 하나씩 눌러주세요. 선택한 위치를 기준으로 눈 주변을 맞춰요.';$('editorTip').textContent=edit.eyes.length===2?'두 눈이 선택됐어요. 확인 후 사진을 사용해 주세요.':`눈 위치 ${edit.eyes.length}/2개 선택`;$('resetEditor').textContent='눈 위치 다시 지정';$('editorNext').textContent='이 사진 사용하기';
 }
 $('zoomValue').textContent=edit.zoom.toFixed(1)+'×';drawEditor();
}
function pointOnCanvas(e){const r=canvas.getBoundingClientRect();return {x:Math.max(0,Math.min(1,(e.clientX-r.left)/r.width)),y:Math.max(0,Math.min(1,(e.clientY-r.top)/r.height))};}
canvas.addEventListener('pointerdown',e=>{
 const p=pointOnCanvas(e);
 if(edit.stage==='crop'){edit.drag={x:p.x*512,y:p.y*512,pan:{...edit.pan}};canvas.setPointerCapture(e.pointerId);canvas.style.cursor='grabbing';}
 else if(edit.stage==='mask'){if(!edit.autoBusy&&edit.points.length<40)edit.points.push(p);updateEditor();}
 else{if(edit.eyes.length===2)edit.eyes=[];edit.eyes.push(p);updateEditor();}
});
canvas.addEventListener('pointermove',e=>{if(!edit.drag)return;const p=pointOnCanvas(e);edit.pan={x:edit.drag.pan.x+p.x*512-edit.drag.x,y:edit.drag.pan.y+p.y*512-edit.drag.y};clampPan();drawEditor();});
canvas.addEventListener('pointerup',()=>{edit.drag=null;if(edit.stage==='crop')canvas.style.cursor='grab';});
canvas.addEventListener('pointercancel',()=>{edit.drag=null;});
canvas.addEventListener('keydown',e=>{if(edit.stage!=='crop'||!['ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(e.key))return;e.preventDefault();edit.pan.x+=e.key==='ArrowLeft'?-5:e.key==='ArrowRight'?5:0;edit.pan.y+=e.key==='ArrowUp'?-5:e.key==='ArrowDown'?5:0;clampPan();drawEditor();});
$('zoom').addEventListener('input',e=>{edit.zoom=Number(e.target.value);clampPan();updateEditor();});
$('resetEditor').addEventListener('click',()=>{if(edit.stage==='crop'){edit.zoom=1;edit.pan={x:0,y:0};$('zoom').value=1;}else if(edit.stage==='mask')edit.points=[];else edit.eyes=[];updateEditor();});
$('autoBackground').addEventListener('click',()=>{
 if(edit.stage!=='mask'||edit.autoBusy)return;
 if(edit.autoApplied){edit.autoRunId++;edit.prepared=clonePrepared(edit.originalPrepared);edit.autoApplied=false;edit.autoError=null;edit.autoPhase=null;edit.points=[];updateEditor();}
 else void autoRemoveBackground();
});
$('editorNext').addEventListener('click',()=>{
 if(edit.stage==='crop'){edit.prepared=cropPrepared();edit.originalPrepared=clonePrepared(edit.prepared);edit.points=[];edit.autoApplied=false;edit.autoError=null;edit.autoPhase=null;edit.stage='mask';updateEditor();void autoRemoveBackground();return;}
 else if(edit.stage==='mask'){edit.beforeMask=edit.prepared;edit.prepared=maskedPrepared();edit.eyes=[];edit.stage='eyes';}
 else{if(edit.eyes.length!==2)return;const p=[...edit.eyes].sort((a,b)=>a.x-b.x);if(Math.hypot(p[0].x-p[1].x,p[0].y-p[1].y)*256<8){$('editorTip').textContent='서로 다른 두 눈의 중심을 다시 지정해 주세요.';return;}setPhoto(edit.prepared.toDataURL('image/png'),p.flatMap(x=>[x.x,x.y]));$('editor').close();return;}
 updateEditor();
});
$('editorBack').addEventListener('click',()=>{if(edit.stage==='eyes'){edit.prepared=edit.beforeMask;edit.stage='mask';}else{edit.autoRunId++;edit.autoBusy=false;edit.stage='crop';}updateEditor();});
$('closeEditor').addEventListener('click',()=>$('editor').close());
$('editor').addEventListener('close',()=>{edit.autoRunId++;edit.autoBusy=false;});

function openDetail(id){
 const d=currentDogs().find(x=>x.id===id);if(!d)return;state.detailId=id;$('detailImage').src=d.image;$('detailImage').alt=d.name;$('detailName').textContent=d.name;$('detailId').textContent=d.noticeNo||d.id;$('detailSource').textContent=`${d.shelterName} · ${d.jurisdiction}\n수집 당시 ${d.sourceStatus} · ${d.asOfDate}`;$('sourceNotice').href=d.sourceUrl;$('toggleOriginal').textContent='원본 사진 보기';$('detailRank').textContent=d.rank?`사진 기반 추천 ${d.rank}위`:'등록된 반려견';renderDetailFavorite();$('detailDialog').showModal();
}
function renderDetailFavorite(){const on=favorites.has(state.detailId);$('detailFavorite').innerHTML=icon('heart')+(on?'관심 목록에 담았어요':'관심 목록에 담기');$('detailFavorite').setAttribute('aria-pressed',String(on));}
$('detailFavorite').addEventListener('click',()=>toggleFavorite(state.detailId));
$('closeDetail').addEventListener('click',()=>{$('detailDialog').close();state.detailId=null;});
$('aboutBtn').addEventListener('click',()=>$('aboutDialog').showModal());$('closeAbout').addEventListener('click',()=>$('aboutDialog').close());
for(const id of ['editor','detailDialog','aboutDialog'])$(id).addEventListener('click',e=>{if(e.target!==$(id))return;const r=$(id).getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)$(id).close();});
$('dogGrid').addEventListener('click',e=>{const favorite=e.target.closest('[data-favorite]');if(favorite){toggleFavorite(favorite.dataset.favorite);return;}const detail=e.target.closest('[data-detail]');if(detail){e.preventDefault();openDetail(detail.dataset.detail);}});
$('favoriteFilter').addEventListener('click',()=>{state.onlyFavorites=!state.onlyFavorites;renderDogs();});
$('samples').addEventListener('click',e=>{const b=e.target.closest('[data-sample]');if(b)chooseSample(b.dataset.sample);});
$('quickSample').addEventListener('click',()=>{if(state.samples.length)chooseSample(state.samples[0].id);});
$('uploadZone').addEventListener('click',()=>$('fileInput').click());$('changePhoto').addEventListener('click',()=>$('fileInput').click());
$('fileInput').addEventListener('change',e=>{chooseFile(e.target.files[0]);e.target.value='';});
$('uploadZone').addEventListener('dragover',e=>{e.preventDefault();$('uploadZone').classList.add('dragging');});
$('uploadZone').addEventListener('dragleave',()=>$('uploadZone').classList.remove('dragging'));
$('uploadZone').addEventListener('drop',e=>{e.preventDefault();$('uploadZone').classList.remove('dragging');chooseFile(e.dataTransfer.files[0]);});
$('editPhoto').addEventListener('click',async()=>{if(state.image)openEditor(await loadImage(state.image));});
$('clearPhoto').addEventListener('click',resetPhoto);$('matchBtn').addEventListener('click',runMatch);
async function init(){
 try{const response=await fetch('catalog.json');if(!response.ok)throw new Error();const data=await response.json();const localPath=value=>typeof value==='string'&&value.startsWith('/')?value.slice(1):value;state.dogs=data.dogs.map(d=>({...d,image:localPath(d.image),originalImage:localPath(d.originalImage)}));state.samples=data.samples.map(s=>({...s,image:localPath(s.image)}));state.shelters=data.shelters||[];$('shelterSelect').innerHTML='<option value="all">전체 보호소 · '+state.dogs.length+'마리</option>'+state.shelters.map(s=>`<option value="${esc(s.id)}">${esc(s.region)} · ${esc(s.name)} · ${s.count}마리</option>`).join('');$('aboutCandidateCount').textContent=state.dogs.length;favorites=new Set([...favorites].filter(id=>state.dogs.some(d=>d.id===id)));saveFavorites();renderDogs();renderSamples();MungshinInference.loadModel().catch(()=>{});}
 catch{$('dogGrid').innerHTML='<div class="empty-state">목록을 불러오지 못했어요.<br>잠시 후 화면을 새로고침해 주세요.</div>';status('사이트 파일을 불러오지 못했어요.',true);}
}
init();

$('shelterSelect').addEventListener('change',()=>{
 state.controller?.abort();state.controller=null;state.busy=false;state.shelterId=$('shelterSelect').value;state.ranked=null;
 $('matchBtn').disabled=!state.image;$('matchIcon').innerHTML=icon('arrow');$('matchText').textContent='추천 순서 보기';
 document.querySelector('.results').classList.remove('result-busy');$('resultMessage').hidden=true;renderDogs();if(state.image)runMatch();
});
$('toggleOriginal').addEventListener('click',()=>{
 const d=state.dogs.find(x=>x.id===state.detailId);if(!d)return;
 const original=$('toggleOriginal').textContent==='원본 사진 보기';$('detailImage').src=original?d.originalImage:d.image;$('toggleOriginal').textContent=original?'정리한 사진 보기':'원본 사진 보기';
});
