// node audit-v3.mjs --raw --script scripts/audit/fd-walk.mjs --size 1440x900 --dpr 2 --role her
// Measure both characters and the frame intervals in the same pass. No screenshots.
import { enterFree, until } from './fd-common.mjs';

export default async function (c) {
  const {ev,wait,arg} = c;
  await enterFree(c,arg('role','him'));
  await ev('if (A.Cam.fp) A.Cam.toggleFP()');
  await wait(600);
  await c.tap('#date-next');
  await until(ev,wait,'A.WinterDate.walking()');
  const stats=await ev(`
    const actors=[A.HIM,A.HER], v=new THREE.Vector3(), times=[], speeds=[[],[]], slip=[[],[]];
    const start=A.me.root.position.clone();
    const sample=a=>({pos:a.root.position.clone(),h:a.heading,speed:a.speed,phase:a.phase,
      foot:a.legs.L.foot.getWorldPosition(v).clone(),visible:a.root.visible});
    let last=0,prev,hidden=0;
    const begin=performance.now();
    await new Promise(resolve=>{
      function tick(now){
        const cur=actors.map(sample);
        if(last && now>last){
          const dt=(now-last)/1000;
          times.push(dt*1000);
          if(cur.some(a=>!a.visible))hidden++;
          cur.forEach((a,i)=>{
            const b=prev[i];
            // Only steady forward steps, away from turns, heel strike and toe-off.
            if(Math.min(a.speed,b.speed)<1.77 || Math.max(a.speed,b.speed)>1.89 || Math.abs(a.h-b.h)/dt>.08)return;
            speeds[i].push(a.pos.distanceTo(b.pos)/dt);
            if(b.phase>.075 && a.phase<.45 && a.phase>b.phase)slip[i].push(a.foot.distanceTo(b.foot)/dt);
          });
        }
        prev=cur;last=now;
        if(now-begin<18000)requestAnimationFrame(tick);else resolve();
      }
      requestAnimationFrame(tick);
    });
    const p95=a=>a.length ? +a.sort((x,y)=>x-y)[Math.floor(.95*(a.length-1))].toFixed(3) : null;
    return {frames:times.length,hidden,metres:+start.distanceTo(A.me.root.position).toFixed(2),
      avgFPS:+(1000*times.length/times.reduce((a,b)=>a+b,0)).toFixed(1),
      p95ms:p95(times),over40ms:times.filter(x=>x>40).length,pixelRatio:A.renderer.getPixelRatio(),
      gait:actors.map((a,i)=>({role:a.fem?'her':'him',supportFrames:slip[i].length,
        speedP95:p95(speeds[i]),footSlipP95:p95(slip[i])}))};`);
  const fail=stats.hidden || stats.metres<15 || stats.gait.some(g=>
    g.supportFrames<25 || !Number.isFinite(g.footSlipP95) || g.footSlipP95>.35 || g.speedP95>2.25);
  return {status:fail?'FAIL':'PASS',...stats};
}
