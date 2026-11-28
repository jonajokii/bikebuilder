import {buildDrivetrain} from "./drivetrain";
import * as T from "three";
import {mergeGeometries} from "three/examples/jsm/utils/BufferGeometryUtils.js";

type Point = [number,number,number];
const tau = 2*Math.PI;
const v = (p:Point)=>new T.Vector3(...p);
export function buildBike(redraw:()=>void){
  const bike=new T.Group();
  const batch=new Map<T.Material,T.BufferGeometry[]>();
  const mat=(color:string,metalness=.4,roughness=.33)=>new T.MeshStandardMaterial({color,metalness,roughness});
  const carbon=mat("#292e32"), rubber=mat("#222322",.02,.85), alloy=mat("#a0a3a4",.72), dark=mat("#474849"), black=mat("#20242a");
  function add(g:T.BufferGeometry,m:T.Material){
    const geom=g.index?g.toNonIndexed():g;
    if(geom!==g)g.dispose();
    geom.deleteAttribute("uv");
    if(!geom.attributes.normal)geom.computeVertexNormals();
    if(!batch.has(m))batch.set(m,[]);
    batch.get(m)!.push(geom);
  }
  function rod(a:Point,b:Point,r:number,m:T.Material,r2=r){
    const delta=v(b).sub(v(a));
    const g=new T.CylinderGeometry(r2,r,delta.length(),32);
    g.applyQuaternion(new T.Quaternion().setFromUnitVectors(new T.Vector3(0,1,0),delta.normalize()));
    g.translate(...v(a).lerp(v(b),.5).toArray());add(g,m);
  }
  function blob(p:Point,s:Point,m:T.Material){
    add(new T.SphereGeometry(1,32,20).scale(...s).translate(...p),m);
  }
  // Each station describes an elliptical cross section in millimetres.
  type Station=[number,number,number,number,number];
  function loft(st:Station[],m:T.Material){
    const verts:number[]=[], idx:number[]=[], n=32;
    st.forEach(([x,y,z,r,w],i)=>{
      const a=st[Math.max(0,i-1)],b=st[Math.min(st.length-1,i+1)];
      const angle=Math.atan2(b[1]-a[1],b[0]-a[0]);
      for(let k=0;k<n;k++){
        const q=tau*k/n;
        verts.push(x-r*Math.sin(angle)*Math.cos(q),y+r*Math.cos(angle)*Math.cos(q),z+w*Math.sin(q));
        if(i){const j=i*n+k,h=i*n+(k+1)%n;idx.push(j-n,h-n,j,h-n,h,j);}
      }
    });
    for(let k=1;k<n-1;k++){const j=(st.length-1)*n;idx.push(0,k+1,k,j,j+k,j+k+1);}
    const g=new T.BufferGeometry();g.setAttribute("position",new T.Float32BufferAttribute(verts,3));g.setIndex(idx);g.computeVertexNormals();add(g,m);
  }
  function hoop(x:number,y:number,z:number,r:number,t:number,m:T.Material){
    add(new T.TorusGeometry(r,t,10,144).translate(x,y,z),m);
  }
  function label(s:string,p:Point,w:number,h:number,angle:number,ink:string,side=1){
    const c=document.createElement("canvas");c.width=1024;c.height=180;const ctx=c.getContext("2d")!;
    ctx.font="italic 900 145px Arial";ctx.fillStyle=ink;ctx.textAlign="center";ctx.textBaseline="middle";
    ctx.scale(980/ctx.measureText(s).width,1);ctx.fillText(s,512/(980/ctx.measureText(s).width),92);
    const texture=new T.CanvasTexture(c);texture.colorSpace=T.SRGBColorSpace;texture.anisotropy=8;
    const mesh=new T.Mesh(new T.PlaneGeometry(w,h),new T.MeshBasicMaterial({map:texture,transparent:true,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-2}));
    mesh.position.set(...p);mesh.rotation.order="ZYX";mesh.rotation.z=angle;mesh.rotation.y=side<0?Math.PI:0;bike.add(mesh);
  }
  const textures = new Map<string,T.Texture>();
  function decal(file:string,geometry:T.BufferGeometry,side:number) {
    let texture=textures.get(file);
    if(!texture){
      texture=new T.TextureLoader().load("/decals/"+file,redraw);
      texture.colorSpace=T.SRGBColorSpace;texture.anisotropy=8;textures.set(file,texture);
    }
    const material=new T.MeshStandardMaterial({map:texture,transparent:true,depthWrite:false,
      metalness:.25,roughness:.34,side:side===1?T.FrontSide:T.BackSide});
    const mesh=new T.Mesh(geometry,material);bike.add(mesh);return mesh;
  }
  const rear=-403,front=581,axle=340;
  function wheel(x:number,isRear:boolean){
    const rim=mat("#313537",.48,.33);
    // Revolve the rim cross section around the axle.
    const profile=[[261,-5],[264,-10],[283,-15],[304,-15.5],[311,-14],[311,14],[304,15.5],[283,15],[264,10],[261,5],[261,-5]];
    add(new T.LatheGeometry(profile.map(([r,z])=>new T.Vector2(r,z)),160).rotateX(Math.PI/2).translate(x,axle,0),rim);
    hoop(x,axle,0,325,14.8,rubber);
    for(const side of [-1,1]){
      const flange=side*(isRear?(side>0?21:34):32);
      rod([x,axle,0],[x,axle,flange],12,alloy,17);
      rod([x,axle,flange],[x,axle,flange+side*4],17,alloy,18);
      for(let pair=0;pair<5;pair++){
        const hubAngle=tau*pair/5+(side<0?tau/20:0);
        const lug:Point=[x+17*Math.cos(hubAngle),axle+17*Math.sin(hubAngle),flange];
        blob(lug,[5.2,5.2,4.5],alloy);
        for(const direction of [-1,1]){
          const q=hubAngle+direction*tau*.15;
          const h=hubAngle+direction*.16;
          const start=v([x+18*Math.cos(h),axle+18*Math.sin(h),flange+direction*1.2]);
          const end=v([x+263*Math.cos(q),axle+263*Math.sin(q),side*2]);
          const axis=end.clone().sub(start);
          const blade=new T.CylinderGeometry(1,1,axis.length(),12).scale(1.9,1,.85);
          const angle=Math.atan2(axis.y,axis.x);
          blade.rotateX(Math.asin(axis.z/axis.length())).rotateZ(angle-Math.PI/2);
          const mid=start.clone().lerp(end,.5);
          add(blade.translate(mid.x,mid.y,mid.z),carbon);
          rod(start.toArray(),start.clone().lerp(end,.034).toArray(),2.2,dark);
          rod(end.clone().lerp(start,.024).toArray(),end.toArray(),2,dark);
        }
      }
      // Fit the photographic decal mask to the curved rim wall, including the small crest.
      const rings=[262,264,283,304,310],widths=[6.8,10,15,15.5,14.2];
      const pos:number[]=[],uv:number[]=[],indices:number[]=[];
      rings.forEach((r,j)=>{
        for(let k=0;k<=192;k++){
          const a=tau*k/192,dx=r*Math.cos(a),dy=r*Math.sin(a);
          pos.push(x+dx,axle+dy,side*(widths[j]+.35));
          uv.push(.5+side*dx/622,.5+dy/622);
          if(j&&k){const n=j*193+k;indices.push(n-194,n-1,n,n-194,n,n-193);}
        }
      });
      const wall=new T.BufferGeometry();wall.setAttribute("position",new T.Float32BufferAttribute(pos,3));
      wall.setAttribute("uv",new T.Float32BufferAttribute(uv,2));wall.setIndex(indices);wall.computeVertexNormals();
      decal("xmcs-rim.png",wall,side);
    }
    rod([x,axle+244,0],[x,axle+263,0],2.4,dark);
    // The stepped Center Lock collar secures the separate slotted brake track.
    const discZ=isRear?-55:-39;
    rod([x,axle,discZ-1],[x,axle,discZ-2.5],19,black);
    rod([x,axle,discZ-2.5],[x,axle,discZ-3.3],11,dark);
    const angle=isRear?-1.19:1.02,radius=isRear?68:78;
    const cx=x-Math.sin(angle)*radius,cy=axle+Math.cos(angle)*radius;
    const calPoint=(u:number,v:number,z:number):Point=>[cx+u*Math.cos(angle)-v*Math.sin(angle),cy+u*Math.sin(angle)+v*Math.cos(angle),z];
    for(const side of [-1,1]){
      rod(calPoint(-14,2,discZ+side*2),calPoint(10,2,discZ+side*2),1.1,dark);
    }
    // Bridge the castings above the rotor and join the mounting ears to the frame.
    for(const u of [-12,11])rod(calPoint(u,12,discZ-8),calPoint(u,12,discZ+8),3.6,black);
    const attach:Point=isRear?[x+82,322,-62]:[x-27,415,-48];
    for(const u of [-17,10]){
      const foot=calPoint(u,-8,discZ+7);
      rod(foot,[attach[0]+u*.48,attach[1]+u*.45,attach[2]],3.4,black);
    }
    const hose=calPoint(22,23,discZ+7);
    const ferrule=calPoint(24,28,discZ+7);
    rod(calPoint(20,20,discZ+7),ferrule,3.15,dark);
    rod(ferrule,calPoint(25,30,discZ+7),2.5,black);
    const port:Point=isRear?[x+126,313,-56]:[x-75,514,-45];
    curve([ferrule,[hose[0]+3,hose[1]+9,hose[2]],[port[0]-11,port[1]+5,port[2]],port],2,rubber);
  }
  wheel(rear,true);wheel(front,false);
  const scale=984/614;
  const fx=(u:number)=>(u-293.5)*scale,fy=(v:number)=>266+(446-v)*scale;
  for(const side of [-1,1]){
    rod([front,340,side*54],[front,340,side*63],6.4,dark);
    rod([front,340,side*63],[front,340,side*63.7],3,black);
    if(side===-1){
      rod([rear,340,-72],[rear,340,-78],7.6,dark);
      rod([rear,340,-78],[rear,340,-78.6],3.6,black);
    }
    rod([0,266,side*37],[0,266,side*43],23,carbon);
  }
  // Bottle-cage inserts on the inner down tube and forward seat-tube face.
  for(const [x,y] of [[123,462],[165,512],[-64,495],[-83,557]]){
    const seat=x<0,dx=seat?1:-.76,dy=seat?.26:.65;
    rod([x-dx*4,y-dy*4,0],[x+dx*3,y+dy*3,0],3.6,dark);
  }
  loft([[fx(200),fy(140),0,18,12],[-181,877,0,17,13]],carbon);
  blob([-181,879,0],[19,10,21],dark);
  for(const s of [-1,1]){
    curve([[-230,902,s*31],[-212,892,s*23],[-181,882,s*19],[-151,884,s*16],[-121,898,s*15]],3,alloy);
  }
  loft([[-263,907,0,4,15],[-246,910,0,10,58],[-210,909,0,12,70],[-169,904,0,10,42],[-122,900,0,8,21],[-62,902,0,6,13],[-58,902,0,2,5]],black);
  loft([[391,809,0,25,22],[384,831,0,20,20],[505,839,0,15,21]],carbon);
  function curve(points:Point[],r:number,m:T.Material){
    add(new T.TubeGeometry(new T.CatmullRomCurve3(points.map(v)),48,r,12,false),m);
  }
  for(const s of [-1,1]){
    curve([[501,837,0],[508,839,s*98],[528,836,s*173],[552,823,s*190],[573,789,s*194],[567,750,s*197],[538,728,s*201],[492,725,s*204]],13,rubber);
    // The inboard Bonus Button and pivot hardware sit proud of the rubber cover.
    blob([607,848,s*171],[5.1,3.4,1.4],black);
    rod([625,844,s*195],[625,844,s*198],3.1,dark);
  }
  function gear(x:number,y:number,z:number,teeth:number,m:T.Material){
    const radius=teeth*12.7/tau;const shape=new T.Shape();
    for(let i=0;i<teeth*4;i++){
      const q=tau*i/(teeth*4),r=radius+(i%4===1||i%4===2?2:-2);
      if(i===0)shape.moveTo(r,0);else shape.lineTo(r*Math.cos(q),r*Math.sin(q));
    }
    shape.closePath();const hole=new T.Path();hole.absarc(0,0,radius*.74,0,tau,true);shape.holes.push(hole);
    add(new T.ExtrudeGeometry(shape,{depth:1.9,bevelEnabled:false,curveSegments:40}).translate(x,y,z),m);
  }
  gear(0,266,47,44,black);
  // P515 face plate: four scalloped ears on a 110 mm bolt circle.
  const spider=new T.Shape();
  for(let i=0;i<=240;i++){
    const a=tau*i/240,r=45+16*Math.pow(Math.abs(Math.sin(2*a)),10);
    if(i===0)spider.moveTo(r,0);else spider.lineTo(r*Math.cos(a),r*Math.sin(a));
  }
  add(new T.ExtrudeGeometry(spider,{depth:5,bevelEnabled:true,bevelThickness:1,bevelSize:1,bevelSegments:3}).translate(0,266,50),black);
  rod([0,266,55],[0,266,60],42,dark,39);
  for(let i=0;i<4;i++){
    const q=(i+.5)*tau/4,dx=Math.cos(q),dy=Math.sin(q);
    rod([52*dx,266+52*dy,47],[72*dx,266+72*dy,47],6,black);
    rod([55*dx,266+55*dy,55],[55*dx,266+55*dy,57],5,alloy);
    rod([55*dx,266+55*dy,57],[55*dx,266+55*dy,57.5],2.7,black);
  }
  blob([0,301,59],[8,4,1.3],black);
  for(const x of [-2.4,2.4])blob([x,301,60.4],[1.1,1.1,.45],mat("#c09b4e"));
  const faceFinish=mat("#303035",.42,.28);
  for(const s of [-1,1]){
    const angle=-.23+(s<0?Math.PI:0);
    // The measured side profile has a flatter face, rounded ends and a shallow taper.
    const arm=new T.Shape();
    arm.moveTo(0,22);arm.lineTo(170,14.6);arm.bezierCurveTo(189,14,189,-14,170,-14.6);
    arm.lineTo(0,-22);arm.bezierCurveTo(-29,-22,-29,22,0,22);
    const g=new T.ExtrudeGeometry(arm,{depth:10,bevelThickness:2.5,bevelSize:2.2,bevelSegments:5,curveSegments:32});
    g.translate(0,0,-5).rotateZ(angle).translate(0,266,s*71);
    add(g,faceFinish);
    const tip:Point=[170*Math.cos(angle),266+170*Math.sin(angle),s*79];
    const armLogo=new T.PlaneGeometry(118,21);
    armLogo.translate(97,-6.5,0).rotateZ(angle).translate(0,266,s*78.65);
    if(s===1)decal("teo-mark.png",armLogo,s);else armLogo.dispose();
    rod([0,266,s*78.6],[0,266,s*80.2],15.5,dark);
    hoop(0,266,s*80.5,10,1.6,alloy);
    const hex=new T.CylinderGeometry(6.4,6.4,1,6).rotateX(Math.PI/2).translate(0,266,s*81);
    add(hex,black);
    hoop(tip[0],tip[1],tip[2],7.1,1.6,alloy);
    rod(tip,[tip[0],tip[1],s*109],5,alloy);
    blob([tip[0],tip[1],s*125],[24,8,21],black);
  }
  buildDrivetrain(rear,axle,add,bike);
  for(const [m,gs] of batch){const merged=mergeGeometries(gs);bike.add(new T.Mesh(merged,m));gs.forEach(g=>g.dispose());}
  return bike;
}

