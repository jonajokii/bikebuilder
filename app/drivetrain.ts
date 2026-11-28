import * as T from "three";

type XY = [number, number];
type Sink = (geometry:T.BufferGeometry, material:T.Material)=>void;
const tau = Math.PI * 2;
const pitch = 12.7;
const pitchRadius = (teeth:number)=>pitch / (2*Math.sin(Math.PI/teeth));
const finish=(color:string,metalness:number,roughness:number)=>new T.MeshStandardMaterial({color,metalness,roughness});
function polygon(points:XY[]){
  const p=new T.Shape();p.moveTo(...points[0]);for(const v of points.slice(1))p.lineTo(...v);p.closePath();return p;
}
function hole(x:number,y:number,r:number){
  const p=new T.Path();p.absarc(x,y,r,0,tau,true);return p;
}
function extrude(shape:T.Shape,depth:number,bevel:number){
  return new T.ExtrudeGeometry(shape,{depth,curveSegments:16,bevelEnabled:bevel>0,
    bevelSize:bevel,bevelThickness:bevel,bevelSegments:2});
}
function sprocket(teeth:number,phase:number,pulley=false){
  const shape=new T.Shape(),r=pitchRadius(teeth);
  for(let i=0;i<teeth;i++){
    const rise=pulley?2.3:(i%7===0?1.45:2.55);
    for(const [fraction,offset] of [[0,-3.1],[.18,-2.85],[.34,rise-.5],[.43,rise],[.57,rise-.2],[.76,-2.65],[.89,-3.1]]){
      const a=phase+tau*(i+fraction)/teeth,x=(r+offset)*Math.cos(a),y=(r+offset)*Math.sin(a);
      if(i===0&&fraction===0)shape.moveTo(x,y);else shape.lineTo(x,y);
    }
  }
  shape.closePath();
  const inner=pulley?5:Math.min(18,r*.54);shape.holes.push(hole(0,0,inner));
  // Swept openings leave a continuous tooth band and curved supports to the hub.
  const windows=pulley?5:Math.max(5,Math.round(teeth*.48));
  const outer=r-(pulley?5:4.6),base=pulley?9:Math.max(inner+2.1,r*.62);
  for(let j=0;j<windows;j++){
    const a=phase+j*tau/windows,step=tau/windows;
    const polar=(radius:number,angle:number):XY=>[radius*Math.cos(angle),radius*Math.sin(angle)];
    const cut=new T.Path();cut.moveTo(...polar(base,a+.08*step));
    cut.lineTo(...polar(outer,a+.24*step));cut.absarc(0,0,outer,a+.24*step,a+.88*step,false);
    cut.lineTo(...polar(base,a+.67*step));cut.absarc(0,0,base,a+.67*step,a+.08*step,true);cut.closePath();
    shape.holes.push(cut);
  }
  if(!pulley && teeth>=24){
    const count=teeth>=38?9:7;
    for(let j=0;j<count;j++){
      const a=phase+tau*j/count,step=tau/count;
      const point=(rad:number,t:number):XY=>[rad*Math.cos(t),rad*Math.sin(t)];
      const cut=new T.Path(),outer=r*.56,root=inner+2.6;
      cut.moveTo(...point(root,a));cut.lineTo(...point(outer,a+.30*step));
      cut.absarc(0,0,outer,a+.30*step,a+.90*step,false);
      cut.lineTo(...point(root,a+.62*step));cut.absarc(0,0,root,a+.62*step,a,true);cut.closePath();
      shape.holes.push(cut);
    }
  }
  return shape;
}

export function buildDrivetrain(rear:number,axle:number,add:Sink,bike:T.Group){
  const nickel=finish("#c3c5c6",.61,.29), polished=finish("#d7d9db",.58,.23);
  const charcoal=finish("#27282d",.42,.32), graphite=finish("#43444a",.5,.3);
  const battery=finish("#252529",.15,.43),shadow=finish("#111216",.18,.45);
  function boss(x:number,y:number,z:number,r:number,depth:number,material:T.Material,sides=40){
    const g=new T.CylinderGeometry(r,r,depth,sides).rotateX(Math.PI/2).translate(x,y,z+depth/2);
    add(g,material);
  }
  function screw(x:number,y:number,z:number,r:number){
    boss(x,y,z,r,1.1,polished);boss(x,y,z+1.1,r*.48,.14,shadow,6);
  }
  const counts=[10,11,12,13,15,17,19,21,24,28,32,38,46];
  const cassetteZ=(i:number)=>63-i*3.1;
  counts.forEach((teeth,i)=>{
    const z=cassetteZ(i),r=pitchRadius(teeth);
    const shape=sprocket(teeth,i*.19);
    add(extrude(shape,1.48,.14).translate(rear,axle,z),i===12?graphite:nickel);
    if(i===12){
      // The largest sprocket has a bright machined outer face over its dark web.
      const edge=sprocket(teeth,i*.19);edge.holes=[hole(0,0,r-4.35)];
      add(extrude(edge,.19,0).translate(rear,axle,z+1.63),polished);
    }
    if(i>0)boss(rear,axle,z+1.5,Math.min(19,r*.56),1.55,charcoal);
    if(i>=8)for(let k=0;k<8;k++){
      const a=tau*k/8+i*.19;
      boss(rear+.57*r*Math.cos(a),axle+.57*r*Math.sin(a),z+1.52,1.75,.33,graphite);
    }
  });
  const ring=new T.Shape();ring.absarc(0,0,12.8,0,tau,false);ring.holes.push(hole(0,0,7));
  add(extrude(ring,2,.25).translate(rear,axle,64.6),charcoal);

  // Axle-relative side elevation derived from SRAM's RD-FRC-1E-E1 gallery.
  function housing(outline:XY[],z:number,depth:number,material:T.Material,bevel:number,windows:XY[][]=[]){
    const shell=polygon(outline);shell.holes=windows.map(polygon);
    add(extrude(shell,depth,bevel).translate(rear,axle,z),material);
  }
  // Inboard and outboard Full Mount ears straddle the dropout.
  const fork:XY[]=[[-10,2],[-8,8],[-3,12],[5,12],[11,7],[13,-8],[10,-22],[16,-44],[26,-48],[29,-60],[2,-65],[-8,-52],[-16,-22]];
  const forkWindow:XY[]=[[-7,-18],[0,-12],[6,-17],[6,-28],[12,-46],[6,-50],[-3,-42]];
  for(const z of [59,80]){
    housing(fork,z,4,nickel,.9,[forkWindow]);
    boss(rear,axle,z+4,9.8,1.5,graphite);
  }
  screw(rear,axle,86,7.6);
  housing([[-41,-56],[-39,-35],[-31,-21],[-18,-17],[-10,-24],[-10,-49],[-1,-57],[-6,-65]],56,20,battery,2);
  housing([[-42,-54],[-41,-44],[-18,-48],[-14,-58]],77,1.8,graphite,.55);
  housing([[-37,-46],[-35,-38],[-27,-38],[-28,-45]],77.6,1.2,shadow,.4);
  boss(rear-18,axle-43,78,1.3,1,finish("#93bf73",.05,.4));
  housing([[-3,-53],[11,-43],[65,-51],[86,-61],[96,-80],[82,-92],[43,-83],[6,-65]],58,17,charcoal,2);
  housing([[8,-40],[20,-42],[65,-52],[61,-57],[21,-50]],78,3,nickel,.65);
  housing([[20,-51],[28,-52],[43,-62],[60,-54],[65,-56],[46,-72],[31,-67]],79,4,graphite,.9);
  const lettering=document.createElement("canvas");lettering.width=384;lettering.height=72;
  const ink=lettering.getContext("2d")!;ink.fillStyle="#202127";ink.font="italic bold 61px Arial";
  ink.fillText("FORCE",9,58);
  const texture=new T.CanvasTexture(lettering);texture.colorSpace=T.SRGBColorSpace;
  const logo=new T.Mesh(new T.PlaneGeometry(38,6.4),new T.MeshBasicMaterial({map:texture,transparent:true,depthWrite:false}));
  logo.position.set(rear+40,axle-48.6,82);logo.rotation.z=-.216;bike.add(logo);
  boss(rear+82,axle-78,54,17,25,charcoal);
  boss(rear+82,axle-78,79,13.6,2.3,graphite);screw(rear+82,axle-78,81.5,5);
  const selected=7,z=cassetteZ(selected)+.74;
  const guide:XY=[rear+30,axle-86],lower:XY=[rear+29,axle-160];
  const cage:XY[]=[[77,-69],[93,-78],[89,-90],[41,-151],[54,-172],[48,-180],[26,-187],[18,-186],[-17,-150],[-13,-143],[21,-146],[69,-86],[30,-91],[19,-85],[21,-79]];
  const openings:XY[][]=[[[1,-152],[17,-155],[38,-171],[26,-178]],[[34,-151],[43,-165],[34,-159]]];
  for(const side of [-1,1]){
    const cageZ=z+side*4-(side<0?2.5:0);
    housing(cage,cageZ,2.5,charcoal,.7,openings);
  }
  boss(rear+82,axle-78,z+6,10,55-z,graphite);
  const pulleyTeeth=[12,14];
  [guide,lower].forEach(([x,y],i)=>{
    add(extrude(sprocket(pulleyTeeth[i],.1,true),2.8,.18).translate(x,y,z-1.4),graphite);
    boss(x,y,z+1.5,8,4.8,shadow);screw(x,y,z+6.5,4.5);
  });
  addChain(add,[
    {x:0,y:266,z:47.95,teeth:44,sign:1},
    {x:rear,y:axle,z,teeth:counts[selected],sign:1},
    {x:guide[0],y:guide[1],z,teeth:pulleyTeeth[0],sign:-1},
    {x:lower[0],y:lower[1],z,teeth:pulleyTeeth[1],sign:1},
  ],nickel,polished,graphite);
}

type Wheel={x:number,y:number,z:number,teeth:number,sign:number};
function addChain(add:Sink,wheels:Wheel[],plate:T.Material,pin:T.Material,roller:T.Material){
  const radii=wheels.map(w=>pitchRadius(w.teeth));
  const center=(i:number)=>new T.Vector3(wheels[i].x,wheels[i].y,wheels[i].z);
  const contact=(i:number,a:number)=>center(i).add(new T.Vector3(Math.cos(a),Math.sin(a),0).multiplyScalar(radii[i]));
  const tangent=wheels.map((w,i)=>{
    const j=(i+1)%wheels.length,b=wheels[j],dx=b.x-w.x,dy=b.y-w.y;
    return Math.atan2(dy,dx)-Math.asin((b.sign*radii[j]-w.sign*radii[i])/Math.hypot(dx,dy));
  });
  const path=new T.CurvePath<T.Vector3>();
  wheels.forEach((w,i)=>{
    const j=(i+1)%wheels.length,prev=(i+wheels.length-1)%wheels.length;
    const start=tangent[prev]-w.sign*Math.PI/2, end=tangent[i]-w.sign*Math.PI/2;
    const sweep=w.sign*((w.sign*(end-start)+2*tau)%tau);
    const steps=Math.ceil(Math.abs(sweep)*radii[i]/1.4);
    for(let k=0;k<steps;k++)path.add(new T.LineCurve3(contact(i,start+sweep*k/steps),contact(i,start+sweep*(k+1)/steps)));
    path.add(new T.LineCurve3(contact(i,end),contact(j,tangent[i]-wheels[j].sign*Math.PI/2)));
  });
  const links=2*Math.round(path.getLength()/(2*pitch));
  const joints=Array.from({length:links},(_,i)=>path.getPoint(i/links));
  function linkPlate(length:number,outer:boolean){
    const r=3.75,p=new T.Shape();p.moveTo(0,-r);p.lineTo(length,-r);
    p.absarc(length,0,r,-Math.PI/2,Math.PI/2,false);
    p.bezierCurveTo(.72*length,3.7,.67*length,2.0,.5*length,2.0);
    p.bezierCurveTo(.33*length,2.0,.28*length,3.7,0,r);
    p.absarc(0,0,r,Math.PI/2,1.5*Math.PI,false);
    const cut=new T.Path();cut.moveTo(4,-1.7);cut.lineTo(length-4,-1.7);
    cut.quadraticCurveTo(length-3.6,.2,length-4.8,.55);cut.lineTo(4.8,.55);cut.quadraticCurveTo(3.6,.2,4,-1.7);
    p.holes.push(cut);return extrude(p,outer?.65:.58,.12);
  }
  const templates=[linkPlate(pitch,false),linkPlate(pitch,true)];
  const cylinder=(r:number,len:number)=>new T.CylinderGeometry(r,r,len,18).rotateX(Math.PI/2);
  const barrel=cylinder(3.8,2.4),rivet=cylinder(1.65,5.45);
  const recess=cylinder(.75,.15);
  joints.forEach((a,i)=>{
    const b=joints[(i+1)%links],axis=b.clone().sub(a),length=axis.length();axis.normalize();
    const y=new T.Vector3(-axis.y,axis.x,0).normalize(),z=new T.Vector3().crossVectors(axis,y);
    const matrix=new T.Matrix4().makeBasis(axis,y,z).setPosition(a);
    const outer=i%2;
    for(const side of [-1,1]){
      const offset=side*(outer?2.04:1.28)-(side<0?.65:0);
      add(templates[outer].clone().scale(length/pitch,1,1).translate(0,0,offset).applyMatrix4(matrix),plate);
      add(recess.clone().translate(0,0,side*2.77).applyMatrix4(matrix),roller);
    }
    add(barrel.clone().applyMatrix4(matrix),roller);add(rivet.clone().applyMatrix4(matrix),pin);
  });
  [...templates,barrel,rivet,recess].forEach(g=>g.dispose());
}
