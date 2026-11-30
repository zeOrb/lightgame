import {tr,onLanguageChange} from './i18n.js';
import './shard-counter.css';
import {Color} from 'three';
import counterBranch from './shard-counter-flourish.svg?raw';

export class ShardCounter {
  constructor(element,value=0){
    this.element=element;
    onLanguageChange(()=>element.setAttribute('aria-label',tr("Progression points: {points}",{points:this.value})));
    element.innerHTML=`${counterBranch}
      <svg class="shard-counter-icon" viewBox="0 0 26 30" aria-hidden="true">
        <path d="M7 2h12l6 9-12 17L1 11Z" fill="#171512" stroke="#171512" stroke-width="2"/>
        <path class="gem-body" d="M7 3h12l5 8-11 16L2 11Z"/>
        <path class="gem-shade" d="M18 11h6L13 27Z"/>
        <path class="gem-mid" d="M2 11h6l5 16Z"/>
        <path class="gem-top" d="M7 3h12l-5 4h-3Z"/>
        <path class="gem-light" d="m7 3 4 4-3 4H2Z"/>
        <path class="gem-mid" d="m19 3 5 8h-6l-4-4Z"/>
        <path class="gem-core" d="M11 7h3l4 4-5 16-5-16Z"/>
        <path class="gem-seams" d="M2 11h22M7 3l4 4h3l5-4M11 7l-3 4 5 16 5-16-4-4" fill="none" stroke-width=".65"/>
        <path d="M7 3h12l5 8-11 16L2 11Z" fill="none" stroke="#fff6d7" stroke-width=".85"/>
        <path class="gem-glint" d="m7 5 .65 2.35L10 8l-2.35.65L7 11l-.65-2.35L4 8l2.35-.65Z"/>
      </svg><span class="shard-counter-total">0</span><span class="shard-counter-gains" aria-hidden="true"></span>`;
    element.setAttribute('role','status');element.setAttribute('aria-label',tr("Glints collected: {count}",{count:0}));
    this.number=element.querySelector('.shard-counter-total');this.gains=element.querySelector('.shard-counter-gains');this.reset(value);
  }
  add(amount,textColor='#fff7d7'){
    if(!(amount>0))return;
    const label=document.createElement('span');label.className='shard-counter-gain';label.textContent='+'+amount;this.gains.append(label);
    label.style.setProperty('--gain-color',textColor);
    const previous=this.active[this.active.length-1];
    this.active.push({amount,label,textColor,age:previous?Math.min(0,previous.age-.18):0});
  }
  update(dt){
    this.colorAge+=dt;
    if(this.tint&&this.colorAge>1){
      const t=Math.min(1,(this.colorAge-1)/.6),ease=t*t*(3-2*t);
      this.blended.copy(this.tint).lerp(this.defaultTint,ease);
      this.element.style.setProperty('--counter-color','#'+this.blended.getHexString());
      if(t>=1){this.tint=null;this.element.style.removeProperty('--counter-color');}
    }
    this.pulse=Math.max(0,this.pulse-dt);
    for(let i=this.active.length-1;i>=0;i--){
      const gain=this.active[i];gain.age+=dt;
      if(gain.age<0){gain.label.style.opacity=0;continue;}
      const t=Math.min(1,gain.age/.52),ease=t*t*(3-2*t);
      gain.label.style.transform=`translateY(${30*(1-ease)}px) scale(${.85+.15*ease})`;
      gain.label.style.opacity=String(Math.min(1,t/.14)*(1-Math.max(0,(t-.72)/.28)));
      if(t>=1){this.value+=gain.amount;this.number.textContent=this.value;this.tint=new Color(gain.textColor);this.colorAge=0;this.element.style.setProperty('--counter-color',gain.textColor);this.element.setAttribute('aria-label',tr("Progression points: {points}",{points:this.value}));this.pulse=.22;gain.label.remove();this.active.splice(i,1);}
    }
    this.element.style.setProperty('--pickup-pulse',Math.sin((1-this.pulse/.22)*Math.PI));
  }
  reset(value=0){this.value=value;this.pulse=0;this.colorAge=0;this.tint=null;this.defaultTint=new Color('#fff0be');this.blended=new Color();this.active=[];this.gains.replaceChildren();this.number.textContent=String(value);this.number.style.transform='';this.element.style.setProperty('--pickup-pulse',0);this.element.style.removeProperty('--counter-color');this.element.setAttribute('aria-label',tr("Progression points: {points}",{points:value}));}
}
