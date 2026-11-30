import {route,ROUTE_RADIUS, END, GAP_HALF_WIDTH, ROUTE_ANGLE, SHELF_HALF_ANGLE, SHELF_OUTER_RADIUS, shelfInnerRadius, clamp } from './game.js';

import {ThreatType} from './threat-types.js';
import threatSettings from '../config/threats/threat-settings.json' with {type:'json'};
export {ThreatType} from './threat-types.js';
export const ThreatInfo=Object.freeze({
  [ThreatType.VINE_TRAP]:{name:"Vine Trap",damage:threatSettings.types['vine-trap'].damage,hint:"Venom Vines · wait for them to retract, jump over, or use Phasing."},
  [ThreatType.PENDULUM]:{name:"Eclipse Bell",damage:10,hint:"Eclipse Bell · jump over it or pass through with {Phasing}."},
  [ThreatType.INK_WAVE]:{name:"Ink Wave",damage:8,hint:"Ink Wave · jump over the expanding ring."},
  [ThreatType.THORNS]:{name:"Venom Vines",damage:threatSettings.types.thorns.damage,hint:"Venom Vines · wait for them to retract, jump over, or use Phasing."},
});
export const PLATFORM_COOLDOWN=5;
export const ThornSettings=Object.freeze({...threatSettings.types.thorns});
const ease=t=>{t=clamp(t,0,1);return t*t*(3-2*t);};

export function platformTravel(section){return (SHELF_OUTER_RADIUS-shelfInnerRadius(section))*.5;}
export function platformMotion(time,section=0){
  if(time<PLATFORM_COOLDOWN)return {offset:0,warning:time>=4.25,moving:false};
  const t=(time-PLATFORM_COOLDOWN)%PLATFORM_COOLDOWN;
  const amount=t<.45?ease(t/.45):t<.95?1:t<1.45?1-ease((t-.95)/.5):0;
  return {offset:amount>0?-platformTravel(section)*amount:0,warning:t>=4.25,moving:amount>0};
}

export function createThreats(holes,end,reserved=new Set()){
  const threats=holes.map(s=>({type:ThreatType.HOLE,s}));
  for(let s=12;s<end-2;s+=18){
    if(reserved.has(s)||holes.some(h=>Math.abs(h-s)<3))continue;
    threats.push({type:ThreatType.MOVING_PLATFORM,s,offset:0,group:null,indicator:null,warning:false,notified:false});
  }
  const types=[ThreatType.PENDULUM,ThreatType.INK_WAVE,ThreatType.THORNS];
  for(let target=25,index=0;target<end-4;target+=14,index++){
    const candidates=Array.from({length:13},(_,i)=>target+(i%2?1:-1)*Math.ceil(i/2));
    const s=candidates.find(s=>s>8&&s<end-3&&!reserved.has(s)&&threats.every(t=>Math.abs(t.s-s)>=3));
    if(s!==undefined)threats.push({type:types[index%types.length],s,lane:index%2?-.95:.95,phase:(s*.371)%2,lastHit:-Infinity,introduced:false});
  }
  updateThreats(threats,0);
  return threats;
}

export function threatState(threat,time){
  const clock=time+(threat.phase??0);
  if(threat.type===ThreatType.PENDULUM){
    const swing=Math.sin(clock*Math.PI*2/3.6)*.72;
    return {swing,bobX:Math.sin(swing)*2.4,bobY:3-Math.cos(swing)*2.4,active:true,warning:Math.abs(swing)<.27};
  }
  if(threat.type===ThreatType.INK_WAVE){
    const cycle=clock%5.2;
    return {warning:cycle>=2.5&&cycle<3.4,active:cycle>=3.4&&cycle<4.4,radius:clamp((cycle-3.4)/1,0,1)*3.1};
  }
  if(threat.type===ThreatType.THORNS||threat.type===ThreatType.VINE_TRAP){
    const {warningDuration,extensionDuration,activeDuration,retractionDuration,activeThreshold}=threatSettings.types[threat.type];
    const cycle=clock%(warningDuration+extensionDuration+activeDuration+retractionDuration);
    const extensionStart=warningDuration,activeStart=extensionStart+extensionDuration,retractionStart=activeStart+activeDuration;
    const rise=cycle<extensionStart?0:cycle<activeStart?ease((cycle-extensionStart)/extensionDuration):cycle<retractionStart?1:1-ease((cycle-retractionStart)/retractionDuration);
    const growthSmoke=cycle<extensionStart?0:cycle<activeStart
      ? ease((cycle-extensionStart)/Math.min(.08,extensionDuration))
      : 1-ease((cycle-activeStart)/.25);
    return {warning:cycle<extensionStart,active:rise>=activeThreshold,rise,growthSmoke};
  }
  return {};
}
export function thornFootprint(section){
  return {inner:shelfInnerRadius(section)+.12,outer:SHELF_OUTER_RADIUS-.12,angle:SHELF_HALF_ANGLE*.94};
}
export function threatHits(threat,{s,lane,height}){
  if(!threat.active||!ThreatInfo[threat.type]||Math.abs(s-threat.s)>1.2)return false;
  const angle=(s-threat.s)*ROUTE_ANGLE,radius=ROUTE_RADIUS+lane;
  const x=Math.cos(angle)*radius-ROUTE_RADIUS,z=Math.sin(angle)*radius;
  const foot=height-(s-threat.s)*.5;
  if(threat.type===ThreatType.PENDULUM)return Math.hypot(x-threat.bobX,z)<.72&&Math.abs(foot+.45-threat.bobY)<.68;
  if(threat.type===ThreatType.INK_WAVE)return foot<.62&&Math.abs(Math.hypot(x,z)-threat.radius)<.24;
  const bounds=thornFootprint(threat.s);
  return radius>=bounds.inner&&radius<=bounds.outer&&Math.abs(angle)<=bounds.angle&&foot<.95;
}
export function consumeThreatHit(threats,player,time){
  for(const threat of threats)if(threatHits(threat,player)&&time-(threat.lastHit??-Infinity)>=(threatSettings.types[threat.type]?.hitCooldown??1.15)){threat.lastHit=time;return threat;}
  return null;
}
export function resetThreats(threats){
  for(const threat of threats){threat.lastHit=-Infinity;threat.introduced=false;threat.notified=false;}
  updateThreats(threats,0);
}

export function movingPlatformSupports(threat,s,lane){
  const angle=(s-threat.s)*ROUTE_ANGLE,radius=ROUTE_RADIUS+lane;
  const x=Math.cos(angle)*radius-threat.offset,z=Math.sin(angle)*radius;
  const r=Math.hypot(x,z);
  return r>=shelfInnerRadius(threat.s)&&r<=SHELF_OUTER_RADIUS&&Math.abs(Math.atan2(z,x))<=SHELF_HALF_ANGLE;
}
export function platformPassenger(threats,s,lane,height,jumping=false){
  if(height>.001||jumping)return null;
  return threats.find(t=>t.type===ThreatType.MOVING_PLATFORM&&Math.abs(s-t.s)<1.2&&movingPlatformSupports(t,s,lane))??null;
}
export function carryPlatformPassenger(platform,s,lane,previousOffset){
  const angle=route(s).theta,radius=ROUTE_RADIUS+lane,delta=platform.offset-previousOffset;
  const x=Math.cos(angle)*radius+Math.cos(route(platform.s).theta)*delta;
  const z=Math.sin(angle)*radius+Math.sin(route(platform.s).theta)*delta;
  const turn=Math.atan2(Math.cos(angle)*z-Math.sin(angle)*x,Math.cos(angle)*x+Math.sin(angle)*z);
  return {s:s+turn/ROUTE_ANGLE,lane:Math.hypot(x,z)-ROUTE_RADIUS};
}

export function unsupportedThreat(threats,s,lane){
  for(const threat of threats){
    if(threat.type===ThreatType.HOLE&&Math.abs(s-threat.s)<GAP_HALF_WIDTH)return threat;
    if(threat.type===ThreatType.MOVING_PLATFORM&&Math.round(s)===threat.s&&!movingPlatformSupports(threat,s,lane))return threat;
  }
  return null;
}

// Test the actual curved footprint, including overlapping neighbour shelves.
export function hasShelfSupport(threats,s,lane,position=route(s,lane)){
  const radius=Math.hypot(position.x,position.z),theta=Math.atan2(position.z,position.x);
  for(let section=Math.max(0,Math.floor(s)-1);section<=Math.min(END+1,Math.ceil(s)+1);section++){
    if(threats.some(t=>t.type===ThreatType.HOLE&&t.s===section))continue;
    const platform=threats.find(t=>t.type===ThreatType.MOVING_PLATFORM&&t.s===section);
    const angle=theta-route(section).theta;
    const x=Math.cos(angle)*radius-(platform?.offset??0),z=Math.sin(angle)*radius,r=Math.hypot(x,z);
    if(r>=shelfInnerRadius(section)&&r<=SHELF_OUTER_RADIUS&&Math.abs(Math.atan2(z,x))<=SHELF_HALF_ANGLE)return true;
  }
  return false;
}

export function updateThreats(threats,time){
  for(const threat of threats){
    if(threat.type!==ThreatType.MOVING_PLATFORM){Object.assign(threat,threatState(threat,time));continue;}
    const motion=platformMotion(time,threat.s);
    Object.assign(threat,motion);
    if(threat.group){const angle=threat.s*ROUTE_ANGLE;threat.group.position.x=Math.cos(angle)*motion.offset;threat.group.position.z=Math.sin(angle)*motion.offset;}
    if(threat.indicator){threat.indicator.visible=motion.warning||motion.moving;threat.indicator.material.opacity=.35+.3*(.5+.5*Math.sin(time*15));}
    if(!motion.warning)threat.notified=false;
  }
}
