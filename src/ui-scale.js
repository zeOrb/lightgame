export function applyUiScale(scale){
  document.documentElement.style.setProperty('--ui-scale',String(scale));
}
// getBoundingClientRect stays in pre-zoom layout pixels. Pointer coordinates do not.
export function visualRect(element){
  const rect=element.getBoundingClientRect();
  let left=rect.left,top=rect.top,width=rect.width,height=rect.height;
  for(let node=element.parentElement;node;node=node.parentElement){
    const zoom=Number(getComputedStyle(node).zoom);
    if(!zoom||zoom===1)continue;
    const origin=node.getBoundingClientRect();
    left=origin.left+(left-origin.left)*zoom;
    top=origin.top+(top-origin.top)*zoom;
    width*=zoom;height*=zoom;
  }
  return {left,top,width,height};
}
