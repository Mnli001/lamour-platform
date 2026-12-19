// node audit-v3.mjs --raw --script scripts/audit/fd-title.mjs --mobile --slug v3-longnames
// Test the hit targets after every resize without saving screenshots or entering a session.
export default async function({ev,cdp,wait}) {
  const layouts = [];
  for (const [width,height] of [[390,844],[844,390],[360,640],[1366,768]]) {
    await cdp('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:width<1000});
    await wait(1200);
    const blocked=await ev(`return ['#role-him','#role-her','#btn-enter-tour','#btn-enter','#btn-enter-mp'].filter(sel=>{
      const e=document.querySelector(sel);
      if (!e) return true;
      const q=e.getBoundingClientRect();
      return q.top<0 || q.bottom>innerHeight || q.left<0 || q.right>innerWidth ||
        !e.contains(document.elementFromPoint(q.x+q.width/2,q.y+q.height/2));
    });`);
    layouts.push({width,height,blocked});
  }
  return {status:layouts.every(item=>!item.blocked.length)?'PASS':'FAIL',layouts};
}
