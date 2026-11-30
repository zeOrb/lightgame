import breachConfig from '../config/levels/library-breaches.json' with {type:'json'};
import {FLOORS} from './floor-config.js';
import * as THREE from 'three';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';
import {applyTowerDepth} from './tower-depth.js';
import {randomManager,createVisualRandom} from './random-manager.js';
import {FLOOR_COUNT,TOWER_TOP} from './game.js';
import {lanternSurfaces,lanternGlow,registerLanternGlow} from './lantern-surfaces.js';
import {libraryWindowOpenings,clipLibraryWindows} from './library-window-openings.js';
import {SPIRAL_STEP_ANGLE,WALL_BAY_ORIGIN,WALL_BAY_STEP} from './wall-layout.js';
import {bayStream,wallTestEnabled} from './wall-bay-preview.js';

const palette=['#615044','#525752','#56505b','#634e4c','#665944','#4c535d','#5c5044','#50564b'];
// Authored in a unit square, ordered around each separate opening.
function makeBreachContours(variant,top,rng,major){
  const sample=([low,high])=>low+(high-low)*rng.float();
  const width=4.9*(major ? .98 : sample(variant.width));
  const height=top*(major ? .95 : sample(variant.height));
  const x=(rng.float()-.5)*(5.05-width),y=.04+rng.float()*(top-height-.08);
  const mirror=rng.chance(.5)?1:-1;
  const shear=(rng.float()-.5)*.18;
  return variant.outlines.map(outline=>outline.map(([u,v])=>[
    x+mirror*width*(u-.5+shear*(v-.5))/(1+Math.abs(shear)), y+height*v
  ]));
}
// Grow through adjacent spine positions. The authored outline attracts growth,
// while a shared sideways drift and independent edge costs break up its banks.
function growBreachRows(contours,shelves,scale,budget,rng){
  const pitch=.19/scale,rows=[];
  for(let k=0;k<contours.length;k++){
    const outline=contours[k],seeds=[];
    let drift=rng.int(-2,2),velocity=rng.int(-2,2);
    const guides=shelves.map(({y,rise},row)=>{
      velocity=THREE.MathUtils.clamp(velocity+rng.int(-2,2),-4,4);
      drift=THREE.MathUtils.clamp(drift+velocity,-10,10);
      const hits=[],sample=y+rise*.5;
      for(let i=0;i<outline.length;i++){
        const a=outline[i],b=outline[(i+1)%outline.length];
        if((a[1]>sample)!==(b[1]>sample))hits.push((a[0]+(b[0]-a[0])*(sample-a[1])/(b[1]-a[1]))/pitch+drift);
      }
      hits.sort((a,b)=>a-b);
      const spans=[];
      for(let i=0;i+1<hits.length;i+=2){
        spans.push([hits[i],hits[i+1]]);
        seeds.push({row,x:Math.round((hits[i]+hits[i+1])/2),width:hits[i+1]-hits[i]});
      }
      return spans;
    });
    if(!seeds.length)continue;
    const seed=seeds.reduce((a,b)=>a.width>b.width?a:b);
    const occupied=shelves.map(()=>new Set()),frontier=new Map();
    function offer(row,x,cost){
      if(!occupied[row]||occupied[row].has(x))return;
      const key=row+','+x,prior=frontier.get(key);
      if(prior && prior.cost<=cost)return;
      frontier.set(key,{row,x,cost,key});
    }
    const target=Math.min(Math.floor(budget/contours.length)+(k<budget%contours.length?1:0),Math.ceil(seeds.reduce((n,v)=>n+v.width,0)*1.45)+4);
    // Trace two uneven runs from the break before filling around them. A run
    // follows the grain along a shelf, then cuts across to a neighbouring row.
    offer(seed.row,seed.x,0);
    const lean=rng.chance(.5)?1:-1;
    for(const side of [-1,1]){
      let row=seed.row,x=seed.x,dx=side,dy=side*lean;
      let run=rng.int(2,5);
      const length=Math.floor(target*(.16+rng.float()*.13));
      for(let step=0;step<length;step++){
        if(run-- >0)x+=dx;
        else{
          if(!shelves[row+dy])dy=-dy;
          if(shelves[row+dy])row+=dy;
          if(rng.chance(.28))dx=-dx;
          run=rng.int(2,6);
        }
        offer(row,x,.03*(step+1));
      }
    }
    for(let i=0;i<target;i++){
      let next;
      for(const cell of frontier.values())if(!next||cell.cost<next.cost)next=cell;
      if(!next)break;
      const {row,x,cost,key}=next;
      occupied[row].add(x);frontier.delete(key);
      for(const [dy,dx] of [[0,-1],[0,1],[-1,0],[1,0]]){
        const r=row+dy,col=x+dx;
        if(!guides[r])continue;
        let distance=8;
        for(const [a,b] of guides[r])distance=Math.min(distance,Math.max(0,a-col,col-b));
        offer(r,col,cost+(dy?2.5:.65)+rng.float()*2.8+distance*.55);
      }
    }
    occupied.forEach((cells,row)=>{
      const xs=[...cells].sort((a,b)=>a-b);
      for(let i=0;i<xs.length;){
        const start=xs[i++];
        let end=start;
        while(i<xs.length&&xs[i]===end+1)end=xs[i++];
        rows.push({...shelves[row],left:(start-.5)*pitch,right:(end+.5)*pitch});
      }
    });
  }
  return rows;
}
export function libraryLayout(){
  const random=createVisualRandom('library-layout'),cases=[],books=[];
  for(const floor of FLOORS)for(let bay=0;bay<8;bay++){
    const angle=WALL_BAY_ORIGIN+bay*WALL_BAY_STEP;
    const bottom=TOWER_TOP-(floor.end+1)*.5,top=TOWER_TOP-floor.start*.5;
    const rows=Math.max(1,Math.floor((top-bottom-.9)/1.18));
    cases.push({angle,base:bottom+.04,level:floor.index,bay,rows,floorIndex:floor.index});
  }
  // Window columns are book-filled too, except for the actual glass openings.
  for(let bay=0;bay<8;bay++){
    const angle=.18+bay*Math.PI/4;
    cases.push({angle,base:.5,level:-1,bay,rows:4});
    for(let y=10;y<TOWER_TOP-5;y+=16){
      const base=y+3.2,end=Math.min(y+12.8,TOWER_TOP+.1),rows=Math.floor((end-base-.81)/1.18);
      if(rows>0)cases.push({angle,base,level:-1,bay,rows});
    }
  }
  for(let bay=0;bay<8;bay++)for(const side of [-1,1]){
    const angle=.18+bay*Math.PI/4;
    for(let y=10;y<TOWER_TOP-5;y+=16)cases.push({angle:angle+side*.13,base:y-2.9,level:-2,bay,rows:4,width:1.05});
    cases.push({angle:angle+side*.16,base:TOWER_TOP+.3,level:-2,bay,rows:9,width:1.05});
  }
  for(const [caseId,cabinet] of cases.entries()){
    const {angle,base,rows,width=5.1}=cabinet;
    for(let row=0;row<rows;row++)for(const side of [-1,1]){
      const half=width/2-.16;
      let x=side<0?-half:.12;const end=side<0?-.12:half,y=base+.18+row*1.18;
      // Irregular horizontal stacks interrupt otherwise densely packed rows.
      if(end-x>.9&&random()<.25){
        const count=3+Math.floor(random()*3),width=.6+random()*.22;
        for(let j=0;j<count;j++)books.push({caseId,angle,x:x+width/2,y:y+.065+j*.13,z:-.22+(random()-.5)*.1,w:width,h:.11,d:.65+random()*.13,tilt:(random()-.5)*.07,tile:Math.floor(random()*32)});
        x+=width+.07;
      }
      while(x<end-.13){
        const w=Math.min(end-x,.11+random()*.16),h=.63+random()*.43,d=.53+random()*.26;
        books.push({caseId,angle,x:x+w/2,y:y+h/2,z:-.24+(random()-.5)*.12,w,h,d,tilt:random()<.09?(random()-.5)*.18:0,tile:Math.floor(random()*32)});
        x+=w+.017+random()*.015;
      }
    }
  }
  return {cases,books};
}
let sharedSpineAtlas,sharedLayout,sharedWallTexture,sharedLayoutKey;
let cachedLibraryKey;
const cachedLibraries=new Map();
export function partitionLibraryLayout(source,minY,maxY){
  const owned=new Set(source.cases.map((c,i)=>c.base+(c.rows*1.18+.75)*.5>=minY&&c.base+(c.rows*1.18+.75)*.5<maxY?i:-1).filter(i=>i>=0));
  return {cases:source.cases.filter((_,i)=>owned.has(i)),books:source.books.filter(b=>owned.has(b.caseId))};
}
export function spineAtlas(){
  if(sharedSpineAtlas)return sharedSpineAtlas;
  const random=createVisualRandom('library-spines'),canvas=document.createElement('canvas');canvas.width=1024;canvas.height=512;
  const ctx=canvas.getContext('2d'),titles=['LUX','NOX','ASTRA','ARCANA','SILVA','SOL','UMBRA','HERBA'];
  for(let i=0;i<32;i++){
    const x=(i%8)*128,y=Math.floor(i/8)*128;
    const gradient=ctx.createLinearGradient(x,0,x+128,0);gradient.addColorStop(0,'#302a25');gradient.addColorStop(.15,palette[i%8]);gradient.addColorStop(.55,palette[i%8]);gradient.addColorStop(1,'#352d28');
    ctx.fillStyle=gradient;ctx.fillRect(x,y,128,128);
    for(let j=0;j<100;j++){ctx.fillStyle=random()<.5?'#ffffff0a':'#00000016';ctx.fillRect(x+random()*128,y+random()*128,1+random()*3,1);}
    ctx.strokeStyle='#a38c663d';ctx.lineWidth=1;ctx.strokeRect(x+12,y+7,104,114);
    for(const dy of [14,21,99,106]){ctx.fillStyle='#30251d55';ctx.fillRect(x+4,y+dy+2,120,3);ctx.fillStyle='#aa916345';ctx.fillRect(x+5,y+dy,118,2);}
    ctx.textAlign='center';ctx.fillStyle='#b4a17c55';ctx.font='bold 13px Georgia';ctx.fillText(titles[i%titles.length],x+64,y+49,94);
    ctx.font='9px Georgia';ctx.fillText('•  '+(i+1)+'  •',x+64,y+68);
    ctx.beginPath();ctx.moveTo(x+64,y+75);ctx.lineTo(x+75,y+83);ctx.lineTo(x+64,y+91);ctx.lineTo(x+53,y+83);ctx.closePath();ctx.stroke();
    for(let j=0;j<8;j++){ctx.strokeStyle='#b5a07a20';const yy=y+8+random()*112;ctx.beginPath();ctx.moveTo(x+6,yy);ctx.lineTo(x+12+random()*9,yy+random()*3);ctx.stroke();}
  }
  const texture=new THREE.CanvasTexture(canvas);texture.colorSpace=THREE.SRGBColorSpace;texture.anisotropy=4;sharedSpineAtlas=texture;return texture;
}
export function createAncientLibrary(scene,{minY=-Infinity,maxY=Infinity}={}){
  const libraryKey=(wallTestEnabled?randomManager.seed:'')+':'+TOWER_TOP+':'+FLOORS.map(f=>f.count).join(',');
  if(libraryKey!==cachedLibraryKey){cachedLibraries.clear();cachedLibraryKey=libraryKey;}
  const partitionKey=minY+':'+maxY,cached=cachedLibraries.get(partitionKey);
  if(cached){
    const openings=libraryWindowOpenings().filter(o=>o.y+o.height/2>=minY&&o.y-o.height/2<=maxY);
    cached.removeFromParent();cached.position.set(0,0,0);cached.quaternion.identity();cached.scale.setScalar(1);cached.updateMatrix();scene.add(cached);
    const materials=new Set();cached.traverse(object=>{for(const material of [object.material].flat().filter(Boolean))materials.add(material);if(object.userData.libraryLantern)registerLanternGlow(object);});
    for(const material of materials)material.userData.setLibraryOpenings?.(openings);
    return cached;
  }
  const key=FLOORS.map(f=>f.count).join(',');if(key!==sharedLayoutKey){sharedLayout=libraryLayout();sharedLayoutKey=key;}
  const source=sharedLayout,layout=partitionLibraryLayout(source,minY,maxY),group=new THREE.Group();group.name='Ancient library';scene.add(group);
  const damageRows=[];
  const entries=Object.entries(breachConfig.variants).filter(([,v])=>v.weight>0);
  if(wallTestEnabled && entries.length && layout.cases.some(c=>c.level===0)){
    const floor=FLOORS[0],previewCases=[];
    const spacing=randomManager.create('library-breach-spans');
    let nextWide=floor.start+spacing.int(2,4);
    for(let step=floor.start;step<=floor.end;){
      const span=step===nextWide && step<floor.end ? 2 : 1;
      if(span===2)nextWide=step+spacing.int(6,8);
      const middle=step+(span-1)/2,halfAngle=span*SPIRAL_STEP_ANGLE/2;
      const previousLift=previewCases.at(-1)?.lift??0;
      const lift=spacing.pick([-2.8,-1.3,.4,2.2,3.6].filter(y=>Math.abs(y-previousLift)>=2));
      const rows=spacing.pick([5,6,8,10].filter(n=>n!==previewCases.at(-1)?.rows));
      if(entries.some(([,v])=>span>=(v.minSpan??1)))previewCases.push({angle:WALL_BAY_ORIGIN+middle*SPIRAL_STEP_ANGLE,base:TOWER_TOP-middle*.5-.35+lift,
        lift,rows,level:-3,span,halfAngle,radius:18.35*Math.cos(halfAngle),width:2*18.35*Math.sin(halfAngle)});
      step+=span;
    }
    const ordered=[...previewCases].sort((a,b)=>a.angle-b.angle);
    const wideCases=ordered.filter(c=>c.span===2);
    const majorCollapse=wideCases.length?randomManager.create('library-major-collapse').pick(wideCases):null;
    const shapes=new Map(),rngShapes=randomManager.create('library-breach-shapes');
    const recent=[];
    for(const c of ordered){
      const enabled=entries.filter(([,v])=>c.span>=(v.minSpan??1));
      if(!enabled.length)continue;
      const avoid=recent.slice(-Math.min(2,enabled.length-1));
      const candidates=enabled.length===1?enabled:enabled.filter(([id])=>!avoid.includes(id));
      const id=rngShapes.weightedPick(candidates.map(([id,v])=>({id,weight:v.weight})));
      recent.push(id);shapes.set(c,breachConfig.variants[id]);
    }

    const removedBooks=new Set();
    for(const c of ordered){
      if(!shapes.has(c))continue;
      const width=c.width,rng=bayStream(c);
      const contours=makeBreachContours(shapes.get(c),c.rows*1.18,rng,c===majorCollapse);
      const {min,max}=shapes.get(c).missingBooks??breachConfig.missingBooks;
      if(!Number.isSafeInteger(min)||!Number.isSafeInteger(max)||min<0||max<min)
        throw new RangeError('library-breaches.json: invalid missingBooks range');
      const budget=rng.int(min,max);
      if(!budget)continue;
      const shelves=[];
      const scale=width/5.1;
      // Use the same shelf baselines as the cylindrical book atlas, including its UV wrap.
      for(let repeat=Math.floor((c.base+1)/15.6)-1;repeat<=Math.ceil((c.base+c.rows*1.18+1)/15.6);repeat++){
        for(let band=0;band<13;band++){
          const y=(repeat+1-((band+1)*156-10)/2048)*15.6-1-c.base;
          const rise=(band===0?176:156)*15.6/2048;
          if(y+rise<=0||y>=c.rows*1.18)continue;
          shelves.push({y,rise});
        }
      }
      shelves.sort((a,b)=>a.y-b.y);
      const strips=growBreachRows(contours,shelves,scale,budget,rng);
      const rows=strips.map(({left,right,y,rise})=>{
        const start=c.angle-Math.atan2(right*scale,c.radius);
        const end=c.angle-Math.atan2(left*scale,c.radius);
        return {angle:(start+end)/2,half:(end-start)/2,base:c.base+y,rise};
      });
      damageRows.push(...rows);
      // Modelled volumes have varying spine widths. Cap actual removed instances as well.
      const candidates=[];
      for(const book of layout.books){
        if(removedBooks.has(book)||book.y<c.base-1.4||book.y>c.base+c.rows*1.18+1.4)continue;
        const angle=book.angle-Math.atan2(book.x,18.35+book.z);
        const delta=c.angle-angle;
        if(Math.cos(delta)<=0)continue;
        const x=Math.tan(delta)*c.radius;
        for(const row of strips){
          if(book.y<c.base+row.y||book.y>=c.base+row.y+row.rise)continue;
          const distance=Math.abs(2*x/scale-row.left-row.right)/(row.right-row.left);
          if(distance<1){
            candidates.push({book,distance});
            break;
          }
        }
      }
      candidates.sort((a,b)=>a.distance-b.distance);
      for(const {book} of candidates.slice(0,budget))removedBooks.add(book);
    }
    layout.books=layout.books.filter(book=>!removedBooks.has(book));
  }
  const openings=libraryWindowOpenings().filter(o=>o.y+o.height/2>=minY&&o.y-o.height/2<=maxY);
  const material=color=>clipLibraryWindows(applyTowerDepth(new THREE.MeshStandardMaterial({color,roughness:.85})),openings);
  const oak=material('#493a30'),recess=material('#231f1d'),brass=material('#8d7854');brass.metalness=.45;
  const leather=material('#5f4a3a'),pages=material('#81765f'),spines=material('#ffffff');spines.map=spineAtlas();
  // Continuous book-filled rear wall seals even the narrow gaps between cases.
  // The real windows and carved cases sit in front of this recessed layer.
  if(!sharedWallTexture){
  const random=createVisualRandom('library-back-wall'),wall=document.createElement('canvas');wall.width=wall.height=2048;
  const wc=wall.getContext('2d');wc.fillStyle='#34291f';wc.fillRect(0,0,2048,2048);
  for(let row=0;row<13;row++){
    const bottom=(row+1)*156-10;let x=0;
    while(x<2048){
      const width=16+random()*24,height=108+random()*34,tile=Math.floor(random()*32);
      wc.drawImage(spines.map.image,(tile%8)*128,Math.floor(tile/8)*128,128,128,x,bottom-height,width,height);x+=width+2;
    }
    wc.fillStyle='#231a15';wc.fillRect(0,bottom,2048,13);wc.fillStyle='#766047';wc.fillRect(0,bottom+1,2048,3);
  }
  const wallTexture=new THREE.CanvasTexture(wall);wallTexture.colorSpace=THREE.SRGBColorSpace;wallTexture.wrapS=wallTexture.wrapT=THREE.RepeatWrapping;wallTexture.repeat.set(8,1);wallTexture.anisotropy=4;sharedWallTexture=wallTexture;
  }
  const wallTexture=sharedWallTexture;
  const backdropMaterial=material('#d5c1a2');backdropMaterial.map=wallTexture;backdropMaterial.side=THREE.BackSide;
  const wallBottom=Math.max(-1,minY),wallTop=Math.min(TOWER_TOP+31,maxY),wallHeight=wallTop-wallBottom;
  const wallGeometry=new THREE.CylinderGeometry(18.96,18.96,wallHeight,128,1,true);
  const uv=wallGeometry.attributes.uv,position=wallGeometry.attributes.position;
  for(let i=0;i<uv.count;i++)uv.setY(i,(position.getY(i)+(wallBottom+wallTop)/2+1)/15.6);
  const backdrop=new THREE.Mesh(wallGeometry,backdropMaterial);backdrop.position.y=(wallBottom+wallTop)/2;backdrop.name='Continuous book-lined wall';group.add(backdrop);
  const previous=spines.onBeforeCompile,spineCacheKey=spines.customProgramCacheKey();
  spines.onBeforeCompile=shader=>{previous(shader);shader.vertexShader='attribute vec2 spineTile;\n'+shader.vertexShader.replace('#include <uv_vertex>','#include <uv_vertex>\nvMapUv=(vMapUv*.96+.02+spineTile)/vec2(8.,4.);');};
  spines.customProgramCacheKey=()=>spineCacheKey+'-ancient-library-spines-v1';
  const bookGeometry=new THREE.BoxGeometry(1,1,1),tiles=new Float32Array(layout.books.length*2);
  layout.books.forEach((b,i)=>tiles.set([b.tile%8,Math.floor(b.tile/8)],i*2));bookGeometry.setAttribute('spineTile',new THREE.InstancedBufferAttribute(tiles,2));
  const books=new THREE.InstancedMesh(bookGeometry,[leather,leather,pages,pages,leather,spines],layout.books.length);books.name='Thousands of embossed volumes';group.add(books);
  const dummy=new THREE.Object3D(),parent=new THREE.Object3D(),matrix=new THREE.Matrix4();
  function orient(angle,base=0,widthScale=1){parent.position.set(Math.cos(angle)*18.35,base,Math.sin(angle)*18.35);parent.rotation.y=Math.PI/2-angle;parent.scale.set(widthScale,1,1);parent.updateMatrix();}
  layout.books.forEach((b,i)=>{orient(b.angle);dummy.position.set(b.x,b.y,b.z);dummy.rotation.set(0,0,b.tilt);dummy.scale.set(b.w,b.h,b.d);dummy.updateMatrix();books.setMatrixAt(i,matrix.multiplyMatrices(parent.matrix,dummy.matrix));});books.instanceMatrix.needsUpdate=true;
  const frames=[],backs=[],fittings=[],arches=[];

  function piece(list,x,y,z,w,h,d){dummy.position.set(x,y,z);dummy.rotation.set(0,0,0);dummy.scale.set(w,h,d);dummy.updateMatrix();list.push(matrix.multiplyMatrices(parent.matrix,dummy.matrix).clone());}
  for(const cabinet of layout.cases){
    orient(cabinet.angle,cabinet.base,(cabinet.width??5.1)/5.1);
    const top=cabinet.rows*1.18;
    piece(backs,0,(top+.4)/2,.32,5.05,top+.4,.13);
    for(const x of [-2.55,0,2.55]){
      piece(frames,x,(top+.55)/2,-.08,x? .2:.13,top+.55,.98);
      piece(fittings,x,(top+.4)/2,-.59,.028,top+.25,.035);
      piece(frames,x,.17,-.12,.3,.25,1.08);piece(frames,x,top+.35,-.12,.32,.3,1.08);
    }
    for(let row=0;row<=cabinet.rows;row++){
      piece(frames,0,.11+row*1.18,-.14,5.25,.13,1.05);
      piece(fittings,0,.16+row*1.18,-.68,5.12,.025,.035);
    }
    piece(frames,0,top+.57,-.08,5.48,.21,1.14);piece(frames,0,top+.75,-.08,5.3,.12,1.03);
    for(const side of [-1,1]){
      const points=Array.from({length:17},(_,i)=>{const a=Math.PI*i/16;return new THREE.Vector3(side*1.27+Math.cos(a)*1.1,top+.08+Math.sin(a)*.34,-.69);});
      const geometry=new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points),24,.025,4,false);geometry.applyMatrix4(parent.matrix);arches.push(geometry);
    }
  }
  for(const [list,mat,name] of [[frames,oak,'Carved oak cases'],[backs,recess,'Deep shelf recesses'],[fittings,brass,'Worn brass edges']]){
    const batch=new THREE.InstancedMesh(new THREE.BoxGeometry(1,1,1),mat,list.length);list.forEach((m,i)=>batch.setMatrixAt(i,m));batch.instanceMatrix.needsUpdate=true;batch.name=name;group.add(batch);
  }
  if(damageRows.length){
    const gaps=[];
    const radius=18.93;
    for(const {angle,half,base,rise} of damageRows){
      const count=Math.ceil(half*2/.055),arc=half/count;
      for(let i=0;i<count;i++){
        const theta=angle-half+(2*i+1)*arc;
        const r=radius*Math.cos(arc);
        dummy.position.set(r*Math.cos(theta),base+(rise+.11)/2,r*Math.sin(theta));
        dummy.rotation.set(0,Math.PI/2-theta,0);
        dummy.scale.set(2*radius*Math.sin(arc)+.003,rise-.11,.012);
        dummy.updateMatrix();gaps.push(dummy.matrix.clone());
      }
    }
    const cavities=new THREE.InstancedMesh(new THREE.BoxGeometry(1,1,1),recess,gaps.length);
    gaps.forEach((m,i)=>cavities.setMatrixAt(i,m));
    cavities.name='Missing book rows';group.add(cavities);group.userData.cavities=[cavities];
  }
  const archMesh=new THREE.Mesh(arches.length?mergeGeometries(arches,false):new THREE.BufferGeometry(),brass);group.add(archMesh);arches.forEach(g=>g.dispose());
  // Warm lanterns are emissive geometry, without adding dozens of scene lights.
  const {glass:lanternMaterial,metal:lanternMetal}=lanternSurfaces();
  const lanterns=[],cages=[];
  for(const cabinet of layout.cases.filter(c=>c.level%4===0)){
    orient(cabinet.angle,cabinet.base);
    piece(cages,0,5.7,-1,.06,.7,.06);piece(cages,0,5.35,-1,.54,.07,.54);piece(cages,0,4.74,-1,.54,.09,.54);
    for(const x of [-.23,.23])for(const z of [-1.23,-.77])piece(cages,x,5.05,z,.035,.6,.035);
    piece(lanterns,0,5.05,-1,.35,.5,.35);
    for(const y of [4.8,5.29])piece(cages,0,y,-1,.48,.025,.48);
    piece(cages,0,5.43,-1,.38,.08,.38);piece(cages,0,5.5,-1,.2,.06,.2);
    const halo=lanternGlow(cabinet.base+5.05,1.7);halo.userData.libraryLantern=true;halo.position.set(0,5.05,-1).applyMatrix4(parent.matrix);group.add(halo);
  }
  for(const [list,mat] of [[lanterns,lanternMaterial],[cages,lanternMetal]]){const batch=new THREE.InstancedMesh(new THREE.BoxGeometry(1,1,1),mat,list.length);list.forEach((m,i)=>batch.setMatrixAt(i,m));batch.instanceMatrix.needsUpdate=true;group.add(batch);}
  group.userData.bookCount=layout.books.length;group.userData.caseCount=layout.cases.length;
  cachedLibraries.set(partitionKey,group);return group;
}
