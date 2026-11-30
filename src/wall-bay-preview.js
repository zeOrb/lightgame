import {randomManager} from './random-manager.js';
import * as THREE from 'three';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';

// Temporary first-floor art test. Reload with ?wallTest=0 for the original wall.
export const wallTestEnabled = new URLSearchParams(globalThis.location?.search).get('wallTest') !== '0';
export function bayStream(cabinet) {
  return randomManager.create('preview-wall', cabinet.angle, cabinet.base);
}
export function previewBay(cabinet) {
  if (!wallTestEnabled || cabinet.level !== -2 || cabinet.rows !== 9) return false;
  const stream = bayStream(cabinet);
  // One early landmark; elsewhere allow both quiet stretches and loose clusters.
  return (cabinet.bay === 1 && cabinet.angle < .18 + Math.PI / 4) || stream.float() < .28;
}
// Local -Z faces the staircase. Bake into tower space for the window cutout shader.
export function buildPreviewBay(bay, transform, stream) {
  const parts = [];
  const v = (x, y, z) => new THREE.Vector3(x, y, z);
  function add(geometry, center, color, rotation) {
    if (rotation) geometry.applyQuaternion(rotation);
    geometry.translate(...center.toArray()).applyMatrix4(transform);
    const tint = new THREE.Color(color);
    const rgb = new Float32Array(geometry.attributes.position.count * 3);
    for (let i = 0; i < rgb.length; i += 3) tint.toArray(rgb, i);
    if (!geometry.hasAttribute('color')) geometry.setAttribute('color', new THREE.BufferAttribute(rgb, 3));
    parts.push(geometry);
  }
  function beam(a, b, base, tip, color, sides = 7) {
    const delta = b.clone().sub(a);
    const geometry = new THREE.CylinderGeometry(tip, base, delta.length(), sides, 1);
    const rotation = new THREE.Quaternion().setFromUnitVectors(v(0, 1, 0), delta.normalize());
    add(geometry, a.clone().lerp(b, .5), color, rotation);
  }
  if (bay === 1) {
    const oak = '#62472f', iron = '#524a41', brass = '#9c7952';
    beam(v(-2.65, 8.6, -.48), v(2.65, 8.6, -.48), .22, .22, oak, 4);
    const axle = v(-.35, 8.62, -.75);
    add(new THREE.TorusGeometry(1.4, .18, 6, 24), axle, oak);
    add(new THREE.TorusGeometry(1.4,.055,5,36), axle.clone().add(v(0,0,-.16)), '#bd955b');
    for (let i = 0; i < 6; i++) {
      const a = i * Math.PI / 3;
      beam(axle, v(axle.x + 1.36 * Math.cos(a), axle.y + 1.36 * Math.sin(a), axle.z), .1, .13, brass, 4);
    }
    beam(v(axle.x, axle.y, -.32), v(axle.x, axle.y, -1.06), .23, .23, brass);
    const radius=1.54, pitch=.25;
    function chainLink(x,y,tilt,index){
      const link=new THREE.TorusGeometry(.103,.032,5,10);
      link.scale(1,1.55,1).rotateY(index%2 ? 1.15 : 0).rotateZ(tilt);
      add(link,v(x,y,axle.z),iron);
    }
    const wrap=Math.ceil(Math.PI*radius/pitch);
    for(let i=0;i<wrap;i++){
      const a=Math.PI*(i+.5)/wrap;
      chainLink(axle.x+radius*Math.cos(a),axle.y+radius*Math.sin(a),a,i);
    }
    const liftHeight=2.8+stream.float()*1.7;
    for(const side of [-1,1]){
      const x=axle.x+side*radius, top=side<0?liftHeight:8.7-liftHeight;
      const links=Math.ceil((axle.y-top)/pitch);
      for(let i=0;i<links;i++)chainLink(x,axle.y-(i+.5)*(axle.y-top)/links,0,i);
      if(side<0){
        // Stone plates captured by an iron lifting cage.
        for(let i=0;i<4;i++)add(new THREE.BoxGeometry(1.02,.32,.75),v(x,top-.36-i*.34,axle.z),['#54555a','#69655d','#555354','#696862'][i]);
        for(const dx of [-.36,.36]){
          beam(v(x,top+.03,axle.z),v(x+dx,top-.19,-1.14),.049,.049,iron);
          add(new THREE.BoxGeometry(.085,1.45,.1),v(x+dx,top-.87,-1.14),iron);
        }
        add(new THREE.BoxGeometry(1.11,.12,.84),v(x,top-1.58,axle.z),iron);
      }else{
        // The opposite end carries a timber lift with a bound stack of volumes.
        const deck=top-1.42;
        for(const dx of [-.81,.81])beam(v(x,top,axle.z),v(x+dx,deck,axle.z),.047,.047,iron);
        add(new THREE.BoxGeometry(1.82,.16,.94),v(x,deck,axle.z),oak);
        for(let i=0;i<3;i++){
          const y=deck+.18+i*.23, w=1.04-i*.08;
          add(new THREE.BoxGeometry(w,.16,.64),v(x+i*.035,y,axle.z),'#a08d6f');
          add(new THREE.BoxGeometry(w+.06,.06,.70),v(x+i*.035,y+.10,axle.z),i%2?'#464e43':'#643d32');
        }
      }
    }
  } else {
    const bark = '#65503a', root = v(.12, .65, -.82);
    const lean = (stream.float()-.5)*.18, sway = (stream.float()-.5)*.9;
    const direction = stream.float()<.5 ? -1 : 1;
    function warp(p) {
      p.x = direction*(p.x*.76 + lean*p.y + sway*Math.sin(p.y*.65));
      return p;
    }
    function limb(knots) {
      const curve=new THREE.CatmullRomCurve3(knots.map(([p])=>warp(p.clone())));
      const rings=knots.length*5, sides=12;
      const tube=new THREE.TubeGeometry(curve,rings,1,sides,false);
      const pos=tube.attributes.position, normal=tube.attributes.normal;
      const colors=[], tint=new THREE.Color();
      const grain=['#604431','#876346','#594234','#45372e','#85684c','#a08560'];
      for(let i=0;i<=rings;i++){
        const t=curve.getUtoTmapping(i/rings), u=t*(knots.length-1);
        const k=Math.min(Math.floor(u),knots.length-2);
        const radius=THREE.MathUtils.lerp(knots[k][1],knots[k+1][1],u-k);
        const p=curve.getPoint(t);
        for(let j=0;j<=sides;j++){
          const n=i*(sides+1)+j, a=(j%sides)*2*Math.PI/sides;
          const r=radius*(1+.14*Math.cos(5*a+t*2));
          pos.setXYZ(n,p.x+normal.getX(n)*r,p.y+normal.getY(n)*r,p.z+normal.getZ(n)*r);
          tint.set(grain[j%grain.length]).multiplyScalar(.72+.28*Math.min(1,p.y/2));
          colors.push(tint.r,tint.g,tint.b);
        }
      }
      tube.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
      tube.computeVertexNormals();
      add(tube,v(0,0,0),bark);
    }
    const fork = v(-.68, 4.2, -.92), crown = v(.62, 6.85, -.75);
    limb([[root,.85],[v(.28,2.25,-.88),.69],[fork,.59],[v(-.2,5.45,-.84),.46],[crown,.35],[v(1.12,8.5,-.64),.26],[v(2.56,10.48,-.45),.055]]);
    limb([[fork,.43],[v(-1.78,5.65,-.72),.31],[v(-2.28,7.48,-.54),.18],[v(-1.96,9.32,-.58),.045]]);
    limb([[crown,.26],[v(-.42,8.25,-.96),.17],[v(-.84,9.93,-.68),.045]]);
    limb([[v(1.12,8.5,-.64),.22],[v(2.02,8.75,-.86),.12],[v(2.66,9.42,-.62),.035]]);
    for (const [x,y,z] of [[-2.58,.13,-.88],[2.48,.05,-.92],[-1.38,.06,-1.46],[1.27,.12,-.23]]) {
      limb([[root,.46],[v(x*.54,.41,z),.26],[v(x,y,z),.055]]);
    }
    // Leaf sprays at several heights so the lower trunk also reads from the walkway.
    for(const [x,y,dx,dy] of [[.12,2.0,1.9,1.0],[-.64,4.2,-1.72,.90],[-.08,5.6,1.95,.73],[-2.23,7.45,1.12,1.1],[.62,6.85,1.84,1.35],[-.47,8.4,-1.12,1.3],[1.1,8.5,1.42,1.65]]){
      if(stream.float()<.24)continue;
      const twig=t=>v(x+dx*t,y+dy*t-.24*Math.sin(t*Math.PI),-.96-.24*t);
      limb([[twig(0),.15],[twig(.54),.085],[twig(1),.013]]);
      for(let i=1;i<=11;i++){
        const t=i/12, side=i%2?1:-1, p=twig(t);
        const tip=p.clone().add(v(Math.sign(dx)*(.18+.22*t),side*(.25+.17*Math.sin(i*2)), -.09));
        const mid=p.clone().lerp(tip,.44), edge=v(-(tip.y-p.y),tip.x-p.x,0).normalize().multiplyScalar(.105);
        const points=[p,mid.clone().add(edge),mid.clone().add(v(0,0,-.08)),mid.clone().sub(edge),tip];
        const leaf=new THREE.BufferGeometry().setFromPoints(points.map(warp));
        const faces=[0,1,2,0,2,3,1,4,2,2,4,3];
        leaf.setIndex(direction<0 ? faces.reverse() : faces);
        leaf.setAttribute('uv',new THREE.Float32BufferAttribute(new Float32Array(10),2));
        leaf.computeVertexNormals();
        add(leaf,v(0,0,0),['#637445','#899252','#526938','#a49c5c'][i%4]);
      }
    }
  }
  const merged = mergeGeometries(parts, false);
  for (const geometry of parts) geometry.dispose();
  return merged;
}
