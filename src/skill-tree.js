import {tr,onLanguageChange,localizeDOM,skillDescriptionKey} from './i18n.js';
import {renderLocalized} from './localized-text.js';
import {SKILLS,progression,isSkillVisible,isSkillPreview,SKILL_MAP_SIZE} from './progression.js';
import {TreeViewport,treeKeyboardDelta,PanTail,SmoothTreeZoom} from './tree-viewport.js';
import {PixelSkillArt,skillPosition} from './pixel-skill-art.js';
import {createSkillStarfield} from './skill-stars.js';
import {StarParallax} from './star-parallax.js';
import {SkillComets} from './skill-comets.js';
import {directionalTarget} from './menu-gamepad-navigation.js';
import {UIPreparation,decodeUIImages} from './ui-preparation.js';
export class SkillTree {
  constructor(onNext){
    this.treeId='light';this.onNext=onNext;this.selected=null;this.hovered=null;this.navKeys=new Set();this.panTail=new PanTail();this.smoothZoom=new SmoothTreeZoom();this.dragging=false;
    this.element=document.createElement('section');this.element.id='skill-tree';this.element.hidden=true;this.element.setAttribute('role','dialog');this.element.setAttribute('aria-modal','true');this.element.setAttribute('aria-label',tr("Sunlight skill tree"));
    this.element.innerHTML=`<header class="tree-header"><div><small id="tree-outcome"></small><h2>Light tree</h2></div><strong id="tree-points"></strong><button id="tree-next" type="button" data-i18n="Next run →">Next run →</button></header><div class="tree-body"><div class="tree-scroll"><div class="tree-map"><div class="tree-root"><span>☀</span><small data-i18n="SOURCE">SOURCE</small></div></div></div><aside class="tree-detail"><small id="tree-branch"></small><h3 id="tree-name"></h3><p id="tree-description"></p><p id="tree-requirement"></p><span id="tree-buy" class="primary" role="status"></span><small>Улучшения вступят в силу в следующем забеге.<br>Неиспользованные очки сохраняются.</small></aside></div>`;
    document.body.append(this.element);this.map=this.element.querySelector('.tree-map');this.buttons=new Map();
    this.map.style.width=this.map.style.height=SKILL_MAP_SIZE+'px';
    const root=this.map.querySelector('.tree-root');root.style.left=root.style.top=SKILL_MAP_SIZE/2+'px';root.hidden=true;
    this.detail=this.element.querySelector('.tree-detail');this.detail.setAttribute('aria-hidden','true');
    this.detail.querySelector('small:last-child').remove();
    for(const skill of SKILLS){
      const {x,y}=skillPosition(skill);
      const button=document.createElement('button');button.className='skill-node'+(skill.isRoot?' is-root':'');button.style.left=x/SKILL_MAP_SIZE*100+'%';button.style.top=y/SKILL_MAP_SIZE*100+'%';button.innerHTML='<span>✦</span><b></b><small hidden></small>';button.querySelector('b').textContent=tr(skill.name);button.setAttribute('aria-label',tr(skill.name));
      button.onclick=()=>{this.art.pulse(skill.id);this.selected=null;this.hovered=skill.id;this.buySkill(skill);};
      const peek=()=>{if(!this.viewport.classList.contains('is-dragging')){this.hovered=skill.id;this.renderDetail();}};
      const leave=()=>{if(this.hovered===skill.id){this.hovered=null;this.renderDetail();}};
      button.addEventListener('pointerenter',peek);button.addEventListener('pointerleave',leave);button.addEventListener('focus',peek);button.addEventListener('blur',leave);
      this.map.append(button);this.buttons.set(skill.id,button);
    }
    this.art=new PixelSkillArt(this.map,()=>!this.element.hidden);
    this.viewport=this.element.querySelector('.tree-scroll');this.camera=new TreeViewport(SKILL_MAP_SIZE/2);
    this.comets=new SkillComets(this.viewport);
    this.sky=new StarParallax(this.viewport,createSkillStarfield());this.art.onFrame=dt=>{if(this.smoothZoom.step(this.camera,dt))this.applyCamera();if(this.rootRevealUntil&&this.art.time>this.rootRevealUntil){this.element.classList.remove('is-source-awakening');this.rootRevealUntil=0;}const moving=this.updateKeyboard(dt);if(!moving&&!this.dragging){const tail=this.panTail.step(dt);if(Math.abs(tail.x)+Math.abs(tail.y)>.001)this.panView(tail.x,tail.y);}this.sky.update(dt);this.comets.update(dt,this.sky.motion);};this.bindNavigation();
    const center=document.createElement('button');center.className='tree-center';center.type='button';center.textContent=tr("☀ To the sun");center.dataset.i18n="☀ To the sun";center.onclick=()=>this.center();this.element.querySelector('.tree-header').insertBefore(center,this.element.querySelector('#tree-next'));
    const tabs=document.createElement('nav');tabs.className='tree-tabs';tabs.setAttribute('aria-label',tr("Skill tree"));
    for(const [id,title] of [['light',"Light tree"],['treasury',"Treasury"]]){const tab=document.createElement('button');tab.className='text-button';tab.textContent=tr(title);tab.dataset.i18n=title;tab.dataset.tree=id;tab.onclick=()=>{this.treeId=id;this.selected=this.hovered=null;this.art.rootId=id==='light'?'source':'treasurySource';this.element.querySelector('h2').textContent=tr(title);this.element.classList.remove('is-source-awakening');this.render();this.center();};tabs.append(tab);}this.element.querySelector('.tree-header').after(tabs);
    for(const button of this.element.querySelectorAll('.tree-header button,.tree-tabs button'))button.dataset.focusPresentation='self';
    onLanguageChange(()=>this.render());
    this.render();
    this.element.querySelector('#tree-next').onclick=()=>{this.navKeys.clear();this.art.stop();this.onNext();};
  }
  buySkill(skill){
    if(!progression.buy(skill.id)){this.render();return;}
    if(skill.isRoot){this.hovered=null;this.rootRevealUntil=this.art.time+.9;this.element.classList.add('is-source-awakening');}
    this.render();
    const child=!skill.isRoot&&SKILLS.find(node=>node.requires===skill.id);
    if(child){this.smoothZoom.clear();this.interruptCamera();const p=skillPosition(child);this.map.classList.add('is-guiding');this.camera.x=this.viewport.clientWidth/2-p.x*this.camera.zoom;this.camera.y=this.viewport.clientHeight/2-p.y*this.camera.zoom;this.applyCamera();}
  }
  prepare(){
    this.preparation??=new UIPreparation([
      ()=>decodeUIImages(this.sky.layers.map(layer=>layer.style.backgroundImage.slice(5,-2))),
      ()=>this.art.draw(),
      ()=>{const rootId=this.art.rootId;this.art.rootId='treasurySource';try{this.art.draw();}finally{this.art.rootId=rootId;}},
      ()=>this.art.draw()
    ]);
    return this.preparation.prepare();
  }
  focusPadButton(button){
    if(!button)return;
    if(button.classList.contains('skill-node')){
      this.smoothZoom.clear();this.panTail.clear();this.navKeys.clear();this.interruptCamera();
      const id=[...this.buttons].find(([,node])=>node===button)?.[0];
      const skill=SKILLS.find(node=>node.id===id);
      if(skill){
        const p=skillPosition(skill),r=button.getBoundingClientRect(),view=this.viewport.getBoundingClientRect();
        if(r.left<view.left+40||r.right>view.right-40||r.top<view.top+40||r.bottom>view.bottom-40){
          this.camera.x=this.viewport.clientWidth/2-p.x*this.camera.zoom;
          this.camera.y=this.viewport.clientHeight/2-p.y*this.camera.zoom;this.applyCamera();
        }
      }
    }
    button.focus({preventScroll:true});
  }
  handleInput(sample){
    if(this.element.hidden)return false;
    const ui=sample.uiPressed;
    const buttons=[...this.element.querySelectorAll('button')].filter(b=>!b.hidden&&!b.disabled);
    let focused=buttons.includes(document.activeElement)?document.activeElement:null;
    if(ui.has('previousTab')||ui.has('nextTab')){
      const tabs=[...this.element.querySelectorAll('[data-tree]')],index=tabs.findIndex(tab=>tab.dataset.tree===this.treeId);
      const next=tabs[(index+(ui.has('nextTab')?1:-1)+tabs.length)%tabs.length];
      next.click();this.focusPadButton(next);return true;
    }
    if(ui.has('cancel')||ui.has('menu')){
      this.selected=this.hovered=null;this.renderDetail();this.focusPadButton(this.element.querySelector('#tree-next'));return true;
    }
    const dx=ui.has('right')?1:ui.has('left')?-1:0;
    const dy=ui.has('down')?1:ui.has('up')?-1:0;
    if(dx||dy){
      if(focused?.closest('.tree-header')&&dx){
        const header=buttons.filter(button=>button.closest('.tree-header'));
        this.focusPadButton(header[(header.indexOf(focused)+dx+header.length)%header.length]);
      }else if(!focused||focused.closest('.tree-header,.tree-tabs')&&dy>0){
        this.focusPadButton([...this.buttons.values()].find(b=>!b.hidden));
      }else if(focused.closest('.tree-tabs')&&dx){
        const tabs=[...this.element.querySelectorAll('[data-tree]')],i=tabs.indexOf(focused);
        const next=tabs[(i+dx+tabs.length)%tabs.length];next.click();this.focusPadButton(next);
      }else{
        const positions=buttons.map((button,id)=>{const r=button.getBoundingClientRect();return {id,x:r.left+r.width/2,y:r.top+r.height/2};});
        const id=directionalTarget(positions[buttons.indexOf(focused)],positions,dx,dy);
        if(id!==null)this.focusPadButton(buttons[id]);
      }
      return true;
    }
    if(ui.has('submit')){
      if(!focused){focused=[...this.buttons.values()].find(b=>!b.hidden);this.focusPadButton(focused);}
      else focused.click();
    }
    return true;
  }
  applyCamera(){this.map.style.transform=this.camera.transform();this.positionDetail();}
  panView(x,y){this.camera.pan(x,y);this.sky.drag(x,y);this.applyCamera();}
  updateKeyboard(dt){
    const delta=treeKeyboardDelta(this.navKeys,dt);if(!delta.x&&!delta.y)return false;
    this.interruptCamera();
    if(this.hovered){this.hovered=null;this.renderDetail();}
    const zoom=Number(getComputedStyle(this.element).zoom)||1;
    this.panTail.record(delta.x/zoom,delta.y/zoom,dt);this.panView(delta.x/zoom,delta.y/zoom);return true;
  }
  positionDetail(){
    const id=this.selected??this.hovered,button=this.buttons.get(id);if(!button||!this.detail.classList.contains('is-visible'))return;
    const area=this.element.querySelector('.tree-body').getBoundingClientRect(),node=button.getBoundingClientRect(),w=this.detail.offsetWidth,h=this.detail.offsetHeight;
    const x=Math.max(12,Math.min(area.width-w-12,node.left+node.width/2-area.left-w/2));
    let y=node.bottom-area.top+25;if(y+h>area.height-20)y=node.top-area.top-h-25;
    this.detail.style.left=x+'px';this.detail.style.top=Math.max(24,Math.min(area.height-h-22,y))+'px';
  }
  interruptCamera(){if(!this.map.classList.contains('is-guiding'))return;const m=new DOMMatrixReadOnly(getComputedStyle(this.map).transform);this.camera.x=m.e;this.camera.y=m.f;this.camera.zoom=m.a;this.map.classList.remove('is-guiding');this.applyCamera();}
  center(){this.smoothZoom.clear();this.panTail.clear();this.camera.zoom=1;this.camera.center(this.viewport.clientWidth,this.viewport.clientHeight);this.applyCamera();}
  bindNavigation(){
    let drag=null,suppressClick=false,lastWidth=0,lastHeight=0;
    this.element.addEventListener('keydown',event=>{
      if(event.code!=='Tab')return;
      event.preventDefault();event.stopPropagation();
      const controls=[...this.element.querySelectorAll('button')].filter(button=>!button.hidden&&!button.disabled);
      const index=controls.indexOf(document.activeElement),step=event.shiftKey?-1:1;
      this.focusPadButton(controls[index<0?(step>0?0:controls.length-1):(index+step+controls.length)%controls.length]);
    });
    addEventListener('blur',()=>{this.navKeys.clear();this.panTail.clear();});
    document.addEventListener('visibilitychange',()=>{if(document.hidden)this.navKeys.clear();});
    this.viewport.addEventListener('pointerdown',event=>{if(event.button!==0)return;this.smoothZoom.clear();this.interruptCamera();this.panTail.clear();suppressClick=false;drag={time:event.timeStamp,id:event.pointerId,startX:event.clientX,startY:event.clientY,x:event.clientX,y:event.clientY,moved:false};});
    this.viewport.addEventListener('pointermove',event=>{
      if(!drag||event.pointerId!==drag.id)return;
      if(!drag.moved&&Math.hypot(event.clientX-drag.startX,event.clientY-drag.startY)<5)return;
      if(!drag.moved){drag.moved=true;this.dragging=true;this.hovered=null;this.renderDetail();this.viewport.setPointerCapture(event.pointerId);this.viewport.classList.add('is-dragging');}
      const zoom=Number(getComputedStyle(this.element).zoom)||1,dx=(event.clientX-drag.x)/zoom,dy=(event.clientY-drag.y)/zoom;
      this.panTail.record(dx,dy,(event.timeStamp-drag.time)/1000);drag.time=event.timeStamp;this.camera.pan(dx,dy);this.sky.drag(dx,dy);
      drag.x=event.clientX;drag.y=event.clientY;this.applyCamera();event.preventDefault();
    });
    const stop=event=>{if(!drag||drag.id!==event.pointerId)return;suppressClick=drag.moved;this.dragging=false;if(event.timeStamp-drag.time>80||event.type==='pointercancel')this.panTail.clear();if(this.viewport.hasPointerCapture(event.pointerId))this.viewport.releasePointerCapture(event.pointerId);drag=null;this.viewport.classList.remove('is-dragging');};
    this.viewport.addEventListener('pointerup',stop);this.viewport.addEventListener('pointercancel',stop);
    this.viewport.addEventListener('click',event=>{if(suppressClick){event.preventDefault();event.stopPropagation();suppressClick=false;}},true);
    this.viewport.addEventListener('click',event=>{if(event.button===0&&!event.target.closest('.skill-node')){this.element.querySelector('.skill-node:focus')?.blur();this.selected=null;this.hovered=null;this.render();}});
    this.map.addEventListener('transitionend',()=>this.positionDetail());
    this.viewport.addEventListener('wheel',event=>{event.preventDefault();this.panTail.clear();this.interruptCamera();const rect=this.viewport.getBoundingClientRect(),zoom=Number(getComputedStyle(this.element).zoom)||1,delta=event.deltaY*(event.deltaMode===1?16:event.deltaMode===2?this.viewport.clientHeight:1);this.smoothZoom.queue(this.camera,event.clientX/zoom-rect.left,event.clientY/zoom-rect.top,Math.exp(-delta*.0015));},{passive:false});
    this.observer=new ResizeObserver(()=>{const w=this.viewport.clientWidth,h=this.viewport.clientHeight;if(!w||!h)return;if(lastWidth&&lastHeight)this.camera.pan((w-lastWidth)/2,(h-lastHeight)/2);else this.camera.center(w,h);lastWidth=w;lastHeight=h;this.applyCamera();});this.observer.observe(this.viewport);
  }
  open(won,collected,victoryBonus=0){
    this.element.querySelector('#tree-next').disabled=false;
    this.comets.reset();
    this.navKeys.clear();
    this.selected=null;this.hovered=null;this.rootRevealUntil=0;this.element.classList.remove('is-source-awakening');
    this.outcome={won,collected,victoryBonus};this.element.hidden=false;this.element.querySelector('#tree-outcome').textContent=tr(won?"CRYSTAL AWAKENED":"RUN ENDED")+' · '+tr("COLLECTED {count}",{count:collected})+(victoryBonus?' · '+tr("VICTORY +{points}",{points:victoryBonus}):'');
    this.render();this.center();this.art.start();this.element.querySelector('#tree-next').focus();
  }
  render(){
    localizeDOM(this.element);
    this.element.querySelector('.tree-tabs').setAttribute('aria-label',tr("Skill tree"));
    if(this.outcome){const {won,collected,victoryBonus}=this.outcome;this.element.querySelector('#tree-outcome').textContent=tr(won?"CRYSTAL AWAKENED":"RUN ENDED")+' · '+tr("COLLECTED {count}",{count:collected})+(victoryBonus?' · '+tr("VICTORY +{points}",{points:victoryBonus}):'');}
    this.element.setAttribute('aria-label',tr("Sunlight skill tree"));
    this.element.querySelector('h2').textContent=tr(this.treeId==='light'?"Light tree":"Treasury");
    this.element.querySelector('#tree-next').textContent=tr("Next run →");
    for(const skill of SKILLS){const button=this.buttons.get(skill.id);button.querySelector('b').textContent=tr(skill.name);button.setAttribute('aria-label',tr(skill.name));}
    for(const tab of this.element.querySelectorAll('[data-tree]'))tab.setAttribute('aria-pressed',String(tab.dataset.tree===this.treeId));
    this.element.querySelector('#tree-points').textContent=tr("✦ {points} pts.",{points:progression.state.points});
    for(const skill of SKILLS){const owned=progression.state.owned.includes(skill.id),ready=progression.canBuy(skill.id),visible=isSkillVisible(progression.state,skill.id),preview=isSkillPreview(progression.state,skill.id),button=this.buttons.get(skill.id);button.hidden=skill.treeId!==this.treeId||(!visible&&!preview);button.dataset.status=owned?'owned':preview?'preview':ready?'ready':'locked';button.setAttribute('aria-pressed',String(this.selected===skill.id));button.querySelector('small').hidden=!owned||skill.id==='treasurySource';button.querySelector('small').textContent=owned?tr("LEARNED"):'';}
    this.art.sync(SKILLS.map(skill=>{const button=this.buttons.get(skill.id);return {id:skill.id,status:button.hidden?'hidden':button.dataset.status,selected:this.selected===skill.id,unaffordable:!progression.state.owned.includes(skill.id)&&progression.state.points<skill.cost};}));
    this.renderDetail();
  }
  renderDetail(){
    const selected=SKILLS.find(s=>s.id===(this.selected??this.hovered)),buy=this.element.querySelector('#tree-buy');
    this.art.focusedId=selected?.id??null;
    this.detail.classList.toggle('is-visible',!!selected);this.detail.classList.toggle('is-pinned',!!this.selected);this.detail.setAttribute('aria-hidden',String(!selected));
    if(!selected)return;
    const owned=progression.state.owned.includes(selected.id);
    this.element.querySelector('#tree-name').textContent=tr(selected.name);this.element.querySelector('#tree-branch').textContent=selected.isRoot?tr("Source"):tr(selected.branch)+' · '+(selected.tier+1)+'/'+selected.tiers;const description=this.element.querySelector('#tree-description');if(isSkillPreview(progression.state,selected.id))description.textContent='???';else renderLocalized(description,skillDescriptionKey(selected));
    const conditions=[];
    if(selected.requires&&!progression.state.owned.includes(selected.requires))conditions.push(tr("Learn “{skill}”",{skill:tr(SKILLS.find(s=>s.id===selected.requires).name)}));
    if(!owned&&progression.state.points<selected.cost)conditions.push(tr("Points required: {cost} · available: {points}",{cost:selected.cost,points:progression.state.points}));
    this.element.querySelector('#tree-requirement').textContent='';
    buy.dataset.requirement=String(conditions.length>0);
    buy.textContent=owned?tr("✦ Learned"):conditions.length?conditions.join(' · '):tr("✦ {cost} · Select this skill",{cost:selected.cost});
    this.positionDetail();
  }
}
