'use strict';

/**
 * Browser port of the frozen HOG/LBP/HSV -> PCA -> logistic model.
 * The visitor's image never leaves the current tab.
 */
window.MungshinInference=(()=>{
 let modelPromise=null;

 const unit=values=>{
  const out=Float64Array.from(values);let sum=0;
  for(const value of out)sum+=value*value;
  const norm=Math.max(Math.sqrt(sum),1e-12);
  for(let i=0;i<out.length;i++)out[i]/=norm;
  return out;
 };
 const combine=(...blocks)=>{
  const normalized=blocks.map(unit);let size=0;
  for(const block of normalized)size+=block.length;
  const joined=new Float64Array(size);let offset=0;
  for(const block of normalized){joined.set(block,offset);offset+=block.length;}
  return unit(joined);
 };
 const canvas=(width,height)=>{const node=document.createElement('canvas');node.width=width;node.height=height;return node;};
 const imageFromUrl=src=>new Promise((resolve,reject)=>{const image=new Image();image.onload=()=>resolve(image);image.onerror=reject;image.src=src;});
 const pixels=(image,width,height,white=false)=>{
  const node=canvas(width,height),context=node.getContext('2d',{willReadFrequently:true});
  if(white){context.fillStyle='#fff';context.fillRect(0,0,width,height);}
  context.drawImage(image,0,0,width,height);
  return context.getImageData(0,0,width,height).data;
 };
 const grayFromRgba=rgba=>{
  const gray=new Float64Array(rgba.length/4);
  for(let i=0,j=0;i<rgba.length;i+=4,j++)gray[j]=Math.round(.299*rgba[i]+.587*rgba[i+1]+.114*rgba[i+2]);
  return gray;
 };

 function hog(gray){
  const width=64,height=64,cells=8,bins=9;
  const row=new Float64Array(width*height),col=new Float64Array(width*height);
  for(let y=1;y<height-1;y++)for(let x=0;x<width;x++)row[y*width+x]=gray[(y+1)*width+x]-gray[(y-1)*width+x];
  for(let y=0;y<height;y++)for(let x=1;x<width-1;x++)col[y*width+x]=gray[y*width+x+1]-gray[y*width+x-1];
  const hist=new Float64Array(cells*cells*bins);
  for(let y=0;y<height;y++)for(let x=0;x<width;x++){
   const index=y*width+x,gy=row[index],gx=col[index],magnitude=Math.hypot(gy,gx);
   if(!magnitude)continue;
   let angle=Math.atan2(gy,gx)*180/Math.PI;if(angle<0)angle+=180;
   const bin=Math.min(bins-1,Math.floor(angle/(180/bins)));
   hist[((Math.floor(y/8)*cells+Math.floor(x/8))*bins)+bin]+=magnitude/64;
  }
  const out=new Float64Array(7*7*2*2*bins);let offset=0;
  for(let by=0;by<7;by++)for(let bx=0;bx<7;bx++){
   const block=new Float64Array(36);let k=0,sum=0;
   for(let cy=0;cy<2;cy++)for(let cx=0;cx<2;cx++)for(let b=0;b<bins;b++){
    const value=hist[(((by+cy)*cells+(bx+cx))*bins)+b];block[k++]=value;sum+=value*value;
   }
   let norm=Math.sqrt(sum+1e-10);sum=0;
   for(let i=0;i<block.length;i++){block[i]=Math.min(block[i]/norm,.2);sum+=block[i]*block[i];}
   norm=Math.sqrt(sum+1e-10);
   for(let i=0;i<block.length;i++)out[offset++]=block[i]/norm;
  }
  return out;
 }

 function constantBilinear(data,width,height,x,y){
  const x0=Math.floor(x),y0=Math.floor(y),tx=x-x0,ty=y-y0;
  const at=(px,py)=>px<0||py<0||px>=width||py>=height?0:data[py*width+px];
  const top=at(x0,y0)*(1-tx)+at(x0+1,y0)*tx;
  const bottom=at(x0,y0+1)*(1-tx)+at(x0+1,y0+1)*tx;
  return top*(1-ty)+bottom*ty;
 }
 function reflectCoordinate(value,size){
  if(size<=1)return 0;
  const period=2*size-2;let v=value%period;if(v<0)v+=period;
  return v>=size?period-v:v;
 }
 function reflectBilinear(data,width,height,x,y){
  const rx=reflectCoordinate(x,width),ry=reflectCoordinate(y,height);
  const x0=Math.floor(rx),y0=Math.floor(ry),x1=Math.min(width-1,x0+1),y1=Math.min(height-1,y0+1),tx=rx-x0,ty=ry-y0;
  const top=data[y0*width+x0]*(1-tx)+data[y0*width+x1]*tx;
  const bottom=data[y1*width+x0]*(1-tx)+data[y1*width+x1]*tx;
  return top*(1-ty)+bottom*ty;
 }
 function uniformLbp(gray,width,height,points,radius){
  const codes=new Uint8Array(width*height);
  for(let y=0;y<height;y++)for(let x=0;x<width;x++){
   const center=gray[y*width+x],bits=new Uint8Array(points);let ones=0;
   for(let p=0;p<points;p++){
    const angle=2*Math.PI*p/points;
    const sample=constantBilinear(gray,width,height,x+radius*Math.cos(angle),y-radius*Math.sin(angle));
    bits[p]=sample>=center?1:0;ones+=bits[p];
   }
   let transitions=0;for(let p=0;p<points;p++)if(bits[p]!==bits[(p+points-1)%points])transitions++;
   codes[y*width+x]=transitions<=2?ones:points+1;
  }
  return codes;
 }
 function spatialLbp(gray,points,radius){
  const width=64,height=64,bins=points+2,codes=uniformLbp(gray,width,height,points,radius),out=new Float64Array(16*bins);let offset=0;
  for(let gy=0;gy<4;gy++)for(let gx=0;gx<4;gx++){
   const counts=new Float64Array(bins);
   for(let y=gy*16;y<(gy+1)*16;y++)for(let x=gx*16;x<(gx+1)*16;x++)counts[codes[y*width+x]]++;
   let total=0;for(const value of counts)total+=value;total=Math.max(total,1);
   for(let b=0;b<bins;b++)out[offset++]=counts[b]/total;
  }
  return out;
 }

 function colorHistogram(image){
  const composite=pixels(image,128,128,true),raw=pixels(image,128,128,false),hist=new Float64Array(96);
  for(let i=0;i<128*128;i++){
   const r=composite[i*4]/255,g=composite[i*4+1]/255,b=composite[i*4+2]/255,weight=raw[i*4+3]/255;
   const max=Math.max(r,g,b),min=Math.min(r,g,b),delta=max-min;
   let hue=0;if(delta){if(max===r)hue=((g-b)/delta)%6;else if(max===g)hue=(b-r)/delta+2;else hue=(r-g)/delta+4;hue/=6;if(hue<0)hue+=1;}
   const saturation=max?delta/max:0,value=max;
   const channels=[hue,saturation,value];
   for(let c=0;c<3;c++)hist[c*32+Math.min(31,Math.floor(channels[c]*32))]+=weight;
  }
  for(let c=0;c<3;c++){
   let total=0;for(let b=0;b<32;b++)total+=hist[c*32+b];total=Math.max(total,1e-12);
   for(let b=0;b<32;b++)hist[c*32+b]/=total;
  }
  return hist;
 }

 function enhancedDescriptor(image){
  const gray=grayFromRgba(pixels(image,64,64,true));
  const shape=hog(gray);
  const multiscale=combine(spatialLbp(gray,8,1),spatialLbp(gray,16,2),spatialLbp(gray,24,3));
  return combine(shape,multiscale,colorHistogram(image));
 }

 function rgbaBilinear(data,width,height,x,y){
  const x0=Math.floor(x),y0=Math.floor(y),tx=x-x0,ty=y-y0;
  const at=(px,py,channel)=>px<0||py<0||px>=width||py>=height?(channel===3?0:255):data[(py*width+px)*4+channel];
  const out=new Float64Array(4);
  for(let channel=0;channel<4;channel++){
   const top=at(x0,y0,channel)*(1-tx)+at(x0+1,y0,channel)*tx;
   const bottom=at(x0,y0+1,channel)*(1-tx)+at(x0+1,y0+1,channel)*tx;
   out[channel]=top*(1-ty)+bottom*ty;
  }
  return out;
 }
 function eyePatches(image,eyes){
  const source=pixels(image,256,256,false),left={x:eyes[0]*256,y:eyes[1]*256},right={x:eyes[2]*256,y:eyes[3]*256};
  const dx=(right.x-left.x)/48,dy=(right.y-left.y)/48,patches=[];
  for(const startX of [8,56]){
   const gray=new Float64Array(24*32);let offset=0;
   for(let y=4;y<28;y++)for(let x=startX;x<startX+32;x++){
    const sx=left.x+dx*(x-24)-dy*(y-16),sy=left.y+dy*(x-24)+dx*(y-16),rgba=rgbaBilinear(source,256,256,sx,sy),alpha=rgba[3]/255;
    const r=rgba[0]*alpha+255*(1-alpha),g=rgba[1]*alpha+255*(1-alpha),b=rgba[2]*alpha+255*(1-alpha);
    gray[offset++]=Math.round(.299*r+.587*g+.114*b);
   }
   patches.push(gray);
  }
  return patches;
 }
 function eyeDescriptor(image,eyes){
  const parts=new Float64Array(80);let offset=0;
  for(const gray of eyePatches(image,eyes)){
   const codes=uniformLbp(gray,32,24,8,1),magnitude=new Float64Array(32*24);
   for(let y=0;y<24;y++)for(let x=0;x<32;x++){
    let sum=0,center=gray[y*32+x];
    for(let p=0;p<8;p++){const angle=2*Math.PI*p/8;sum+=Math.abs(reflectBilinear(gray,32,24,x+Math.cos(angle),y-Math.sin(angle))-center);}
    magnitude[y*32+x]=sum/8;
   }
   for(let gy=0;gy<2;gy++)for(let gx=0;gx<2;gx++){
    const counts=new Float64Array(10);
    for(let y=gy*12;y<(gy+1)*12;y++)for(let x=gx*16;x<(gx+1)*16;x++)counts[codes[y*32+x]]+=magnitude[y*32+x];
    let total=0;for(const value of counts)total+=value;if(total<=1e-12){counts[8]=1;total=1;}
    for(let b=0;b<10;b++)parts[offset++]=Math.sqrt(counts[b]/total);
   }
  }
  const normalized=unit(parts),collapsed=new Float64Array(20);
  for(let eye=0;eye<2;eye++)for(let bin=0;bin<10;bin++){
   let sum=0;for(let cell=0;cell<4;cell++){const value=normalized[eye*40+cell*10+bin];sum+=value*value;}
   collapsed[eye*10+bin]=Math.sqrt(sum);
  }
  return unit(collapsed);
 }

 async function loadModel(){
  if(!modelPromise)modelPromise=fetch('browser-model.json').then(response=>{if(!response.ok)throw new Error('모델 파일을 불러오지 못했어요.');return response.json();});
  return modelPromise;
 }
 function projectPerson(features,model){
  const mean=model.personPca.mean,components=model.personPca.components,out=new Float64Array(components.length);
  for(let row=0;row<components.length;row++){let sum=0;const component=components[row];for(let i=0;i<features.length;i++)sum+=(features[i]-mean[i])*component[i];out[row]=sum;}
  return unit(out);
 }
 function score(person,dog,model){
  const mean=model.scaler.mean,scale=model.scaler.scale,coef=model.classifier.coef;let total=model.classifier.intercept,k=0;
  for(let i=0;i<person.length;i++)for(let j=0;j<dog.length;j++,k++)total+=((person[i]*dog[j]-mean[k])/scale[k])*coef[k];
  return total;
 }
 async function rank(imageUrl,eyes,shelterId,dogs,sampleId=null){
  if(!Array.isArray(eyes)||eyes.length!==4||eyes.some(value=>!Number.isFinite(value)||value<0||value>1))throw new Error('두 눈의 위치를 다시 지정해 주세요.');
  if(Math.hypot((eyes[2]-eyes[0])*256,(eyes[3]-eyes[1])*256)<8)throw new Error('서로 다른 두 눈의 중심을 지정해 주세요.');
  const model=await loadModel();
  if(sampleId&&model.sampleRankings?.[sampleId]){
   const byId=new Map(dogs.map(dog=>[dog.id,dog]));
   return model.sampleRankings[sampleId].filter(id=>byId.has(id)&&(shelterId==='all'||byId.get(id).shelterId===shelterId)).map((id,index)=>({id,rank:index+1}));
  }
  const image=await imageFromUrl(imageUrl);
  await new Promise(resolve=>requestAnimationFrame(()=>resolve()));
  const visual=enhancedDescriptor(image),eye=eyeDescriptor(image,eyes),person=projectPerson(combine(visual,eye),model),byId=new Map(dogs.map(dog=>[dog.id,dog]));
  const ranked=[];
  for(let i=0;i<model.dogIds.length;i++){
   const dog=byId.get(model.dogIds[i]);if(!dog||(shelterId!=='all'&&dog.shelterId!==shelterId))continue;
   ranked.push({id:dog.id,score:score(person,model.dogVectors[i],model)});
  }
  ranked.sort((a,b)=>b.score-a.score||a.id.localeCompare(b.id));
  return ranked.map((item,index)=>({id:item.id,rank:index+1}));
 }
 return {loadModel,rank};
})();
