'use strict';

/** Browser-only portrait background removal backed by the existing BiSeNet model. */
window.MungshinBackground=(()=>{
 const SIZE=512;
 const KEEP_LABELS=new Uint8Array(19);
 for(let label=1;label<=13;label++)KEEP_LABELS[label]=1;
 KEEP_LABELS[17]=1;KEEP_LABELS[18]=1;
 let sessionPromise=null;

 const nextFrame=()=>new Promise(resolve=>requestAnimationFrame(()=>resolve()));
 const assetUrl=path=>new URL(path,document.baseURI).href;

 async function loadModel(){
  const response=await fetch(assetUrl('models/face_parsing_resnet18.onnx'));
  if(!response.ok)throw new Error('배경 삭제 원본 모델을 내려받지 못했어요.');
  return new Uint8Array(await response.arrayBuffer());
 }

 async function loadSession(){
  if(!window.ort)throw new Error('배경 제거 엔진을 불러오지 못했어요.');
  if(!sessionPromise){
   ort.env.wasm.numThreads=1;
   ort.env.wasm.wasmPaths={
    mjs:assetUrl('vendor/ort/ort-wasm-simd-threaded.js'),
    wasm:assetUrl('vendor/ort/ort-wasm-simd-threaded.wasm')
   };
   sessionPromise=loadModel().then(model=>ort.InferenceSession.create(model,{
    executionProviders:['wasm'],
    graphOptimizationLevel:'all'
   })).catch(error=>{sessionPromise=null;throw error;});
  }
  return sessionPromise;
 }

 function inputTensor(source){
  const work=document.createElement('canvas');work.width=work.height=SIZE;
  const context=work.getContext('2d',{willReadFrequently:true});
  context.fillStyle='#fff';context.fillRect(0,0,SIZE,SIZE);context.drawImage(source,0,0,SIZE,SIZE);
  const pixels=context.getImageData(0,0,SIZE,SIZE).data,count=SIZE*SIZE,data=new Float32Array(count*3);
  const mean=[.485,.456,.406],std=[.229,.224,.225];
  for(let index=0;index<count;index++)for(let channel=0;channel<3;channel++)data[channel*count+index]=(pixels[index*4+channel]/255-mean[channel])/std[channel];
  return new ort.Tensor('float32',data,[1,3,SIZE,SIZE]);
 }

 function largestHead(logits,dims){
  const channels=dims[1],height=dims[2],width=dims[3],count=width*height,mask=new Uint8Array(count);
  if(channels<19||height!==SIZE||width!==SIZE)throw new Error('배경 제거 모델의 출력 크기를 확인하지 못했어요.');
  for(let index=0;index<count;index++){
   let best=0,bestValue=logits[index];
   for(let channel=1;channel<channels;channel++){const value=logits[channel*count+index];if(value>bestValue){bestValue=value;best=channel;}}
   mask[index]=KEEP_LABELS[best]||0;
  }
  const labels=new Int32Array(count),queue=new Int32Array(count);let component=0,bestComponent=0,bestSize=0;
  for(let start=0;start<count;start++){
   if(!mask[start]||labels[start])continue;
   component++;let head=0,tail=1,size=0;queue[0]=start;labels[start]=component;
   while(head<tail){
    const current=queue[head++],x=current%width,y=(current/width)|0;size++;
    for(let dy=-1;dy<=1;dy++)for(let dx=-1;dx<=1;dx++){
     if(!dx&&!dy)continue;const nx=x+dx,ny=y+dy;if(nx<0||ny<0||nx>=width||ny>=height)continue;
     const next=ny*width+nx;if(mask[next]&&!labels[next]){labels[next]=component;queue[tail++]=next;}
    }
   }
   if(size>bestSize){bestSize=size;bestComponent=component;}
  }
  const coverage=bestSize/count;
  if(!bestComponent||coverage<.015||coverage>.98)throw new Error('얼굴 윤곽을 안정적으로 찾지 못했어요. 수동 윤곽을 사용해 주세요.');
  for(let index=0;index<count;index++)mask[index]=labels[index]===bestComponent?255:0;
  return {mask,width,height,coverage};
 }

 function applyMask(source,result){
  const large=document.createElement('canvas');large.width=result.width;large.height=result.height;
  const largeContext=large.getContext('2d'),image=largeContext.createImageData(result.width,result.height);
  for(let index=0;index<result.mask.length;index++){image.data[index*4]=image.data[index*4+1]=image.data[index*4+2]=0;image.data[index*4+3]=result.mask[index];}
  largeContext.putImageData(image,0,0);
  const mask=document.createElement('canvas');mask.width=source.width;mask.height=source.height;
  const maskContext=mask.getContext('2d');maskContext.imageSmoothingEnabled=true;maskContext.imageSmoothingQuality='high';maskContext.drawImage(large,0,0,mask.width,mask.height);
  const output=document.createElement('canvas');output.width=source.width;output.height=source.height;
  const outputContext=output.getContext('2d');outputContext.drawImage(source,0,0);outputContext.globalCompositeOperation='destination-in';outputContext.drawImage(mask,0,0);
  return output;
 }

 async function remove(source,onProgress=()=>{}){
  onProgress('loading');const session=await loadSession();onProgress('processing');await nextFrame();
  const tensor=inputTensor(source),feeds={[session.inputNames[0]]:tensor},outputs=await session.run(feeds),output=outputs[session.outputNames[0]];
  onProgress('finishing');await nextFrame();const result=largestHead(output.data,output.dims);
  return {canvas:applyMask(source,result),coverage:result.coverage};
 }

 return {preload:loadSession,remove};
})();
