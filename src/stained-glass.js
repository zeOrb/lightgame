import * as THREE from 'three';
import { createVisualRandom } from './random-manager.js';
const random=createVisualRandom('glass');

export function glassLayout(width,height){
  return {width:Math.round(width*192),height:Math.round(height*192),columns:Math.max(1,Math.round(width/.5)),rows:Math.max(1,Math.round(height/.5))};
}

let cachedGlassTextures;
const brokenPanes=new WeakMap();
export function fracturedGlass(texture,flip,pattern,upper){
  let variants=brokenPanes.get(texture);
  if(!variants){variants=[];brokenPanes.set(texture,variants);}
  const key=pattern*4+Number(flip)*2+Number(upper);
  if(variants[key])return variants[key];
  const canvas=document.createElement('canvas'),source=texture.image;
  canvas.width=source.width;canvas.height=source.height;
  const ctx=canvas.getContext('2d');
  ctx.drawImage(source,0,0);
  ctx.scale(canvas.width,canvas.height);
  if(flip){ctx.translate(1,0);ctx.scale(-1,1);}
  // Both halves meet at the same point on the transom. The upper pane
  // keeps a hairline fracture while the lower pane carries the missing glass.
  const join=[.22,.47,.32,.61][pattern];
  const path=points=>{
    ctx.beginPath();ctx.moveTo(...points[0]);
    for(const point of points.slice(1))ctx.lineTo(...point);
  };
  if(upper){
    path([[join,1],[join+.08,.82],[join-.02,.68],[join+.14,.47-pattern*.06]]);
    ctx.strokeStyle='#362734';ctx.lineWidth=.018;ctx.stroke();
    path([[join+.08,.82],[join+.20,.77],[join+.26,.69]]);
    ctx.lineWidth=.009;ctx.stroke();
  }else{
    const breaks=[
      [[0,0],[join,0],[.33,.17],[.17,.28],[.25,.46],[0,.66]],
      [[0,.11],[.28,.14],[join,0],[.62,.16],[.55,.31],[.67,.57],[.32,.47],[0,.81]],
      [[0,.22],[.17,.13],[join,0],[.28,.26],[.55,.35],[.39,.49],[.12,.42],[0,.54]],
      [[0,.12],[.31,.20],[join,0],[.76,.12],[.65,.25],[.81,.38],[.72,.66],[.34,.51],[0,.84]]
    ];
    path(breaks[pattern]);ctx.closePath();ctx.fillStyle='#16131a';ctx.fill();
    ctx.strokeStyle='#776c68';ctx.lineWidth=.012;ctx.stroke();
  }
  const result=new THREE.CanvasTexture(canvas);result.colorSpace=texture.colorSpace;
  result.anisotropy=texture.anisotropy;result.userData.persistentRunResource=true;
  return variants[key]=result;
}
export function createGlassTextures(){
  if(cachedGlassTextures)return cachedGlassTextures;
  const palette=['#f52c9e','#7244ff','#22bfff','#35e5ad','#ffcf38','#f54b42'];
  for(let i=palette.length-1;i>0;i--){const j=Math.floor(random()*(i+1));[palette[i],palette[j]]=[palette[j],palette[i]];}
  const makeMosaics=(width,height)=>Array.from({length:4},(_,variant)=>{
    const layout=glassLayout(width,height),canvas=document.createElement('canvas');canvas.width=layout.width;canvas.height=layout.height;
    const ctx=canvas.getContext('2d');ctx.fillStyle='#101224';ctx.fillRect(0,0,canvas.width,canvas.height);
    for(let y=0;y<layout.rows;y++)for(let x=0;x<layout.columns;x++){
      const w=(canvas.width-10)/layout.columns,h=(canvas.height-10)/layout.rows;
      const left=5+x*w,top=5+y*h,cx=left+w/2,cy=top+h/2;
      const corners=[[left,top],[left+w,top],[left+w,top+h],[left,top+h]];
      for(let t=0;t<4;t++){
        const a=corners[t],b=corners[(t+1)%4];ctx.beginPath();ctx.moveTo(cx,cy);ctx.lineTo(...a);ctx.lineTo(...b);ctx.closePath();
        ctx.fillStyle=palette[(x*3+y*2+t+variant)%palette.length];ctx.fill();ctx.strokeStyle='#171329';ctx.lineWidth=2.4;ctx.stroke();
      }
    }
    ctx.strokeStyle='#b38b55';ctx.lineWidth=3;ctx.strokeRect(2,2,canvas.width-4,canvas.height-4);
    const texture=new THREE.CanvasTexture(canvas);texture.colorSpace=THREE.SRGBColorSpace;texture.anisotropy=4;return texture;
  });
  const mosaics=makeMosaics(1.02,1.63),wideMosaics=makeMosaics(1.95,1.25);
  const canvas=document.createElement('canvas');canvas.width=canvas.height=256;const ctx=canvas.getContext('2d');
  for(let i=0;i<12;i++){
    const a=i*Math.PI/6,b=a+Math.PI/6,m=(a+b)/2;
    ctx.beginPath();ctx.moveTo(128,128);ctx.lineTo(128+Math.cos(a)*112,128+Math.sin(a)*112);ctx.lineTo(128+Math.cos(m)*77,128+Math.sin(m)*77);ctx.lineTo(128+Math.cos(b)*112,128+Math.sin(b)*112);ctx.closePath();ctx.fillStyle=palette[i%6];ctx.fill();ctx.strokeStyle='#151325';ctx.lineWidth=5;ctx.stroke();
  }
  ctx.beginPath();ctx.arc(128,128,19,0,Math.PI*2);ctx.fillStyle='#fff3a6';ctx.fill();
  const rose=new THREE.CanvasTexture(canvas);rose.colorSpace=THREE.SRGBColorSpace;
  for(const texture of [...mosaics,...wideMosaics,rose])texture.userData.persistentRunResource=true;
  return cachedGlassTextures={mosaics,wideMosaics,rose,palette};
}
