import * as T from "three";

type Point = [number, number, number];
type Add = (geometry:T.BufferGeometry, material:T.Material)=>void;
const tau=Math.PI*2;
const finish=(color:string,roughness:number,metalness:number)=>new T.MeshStandardMaterial({color,roughness,metalness});

// Closed cross sections share vertices around the perimeter for continuous highlights.
function skin(rings:T.Vector3[][],reverse=false){
  const count=rings[0].length, indices:number[]=[];
  for(let i=1;i<rings.length;i++)for(let k=0;k<count;k++){
    const a=(i-1)*count+k,b=(i-1)*count+(k+1)%count;
    indices.push(a,a+count,b,b,a+count,b+count);
  }
  const last=(rings.length-1)*count;
  for(let k=1;k<count-1;k++)indices.push(0,k,k+1,last,last+k+1,last+k);
  if(reverse)for(let i=0;i<indices.length;i+=3)[indices[i],indices[i+1]]=[indices[i+1],indices[i]];
  const g=new T.BufferGeometry();
  g.setAttribute("position",new T.Float32BufferAttribute(rings.flatMap(r=>r.flatMap(p=>p.toArray())),3));
  g.setIndex(indices);g.computeVertexNormals();return g;
}

export function addSaddle(add:Add, frame:T.Object3D){
  const carbon=finish("#292d31",.34,.24),shell=finish("#212429",.41,.23);
  const leather=finish("#292728",.65,.03),seal=finish("#1c1d20",.72,.04);
  const rails=finish("#55575a",.26,.68),clamp=finish("#33363a",.34,.52);
  const steel=finish("#909196",.27,.68),recess=finish("#161719",.48,.22);
  const sections=72;
  const perimeter=(point:(t:number)=>T.Vector3)=>Array.from({length:sections},(_,k)=>point(tau*k/sections));
  const postX=(y:number)=>-149.5-(y-766)*.209;
  function blade(y:number,t:number,extra=0){
    const head=T.MathUtils.smoothstep(y,854,878);
    const c=Math.cos(t),s=Math.sin(t);
    // The short trailing radius and broader leading face follow the XMCS side and oblique views.
    const x=postX(y)-3*head+(18.6+extra+5.3*head)*Math.sign(c)*Math.pow(Math.abs(c),.87);
    const z=(10.5+extra+2.2*head)*(1+.19*c)*Math.sign(s)*Math.pow(Math.abs(s),.82);
    return new T.Vector3(x,y-4.1*head*s*s,z);
  }
  add(skin(Array.from({length:55},(_,i)=>perimeter(t=>blade(748+i*130/54,t)))),carbon);

  // Sample the actual painted cluster, including the slope across the side cheeks.
  const cluster:T.Object3D[]=[];
  frame.updateMatrixWorld(true);
  frame.traverse(o=>{if(o instanceof T.Mesh && o.material.name.startsWith("Cobalt"))cluster.push(o);});
  const ray=new T.Raycaster();
  const lip=(extra:number,height:number)=>perimeter(t=>{
    const p=blade(780,t,extra);
    ray.set(new T.Vector3(p.x,800,p.z),new T.Vector3(0,-1,0));
    const hit=ray.intersectObjects(cluster,false)[0];p.y=(hit?.point.y??780)+height;
    return p;
  });
  add(skin([lip(1.35,-.45),lip(1.35,.25),lip(.8,.55),lip(-.12,.32)]),seal);

  // Saddle side contour and plan half-width. Both the pad and supporting pan use the same rim.
  const outline=new T.CatmullRomCurve3([
    [-300,.15,916],[-297,21,915],[-285,48,912],[-264,66,908],[-242,71,905],
    [-215,63,903],[-190,49,902],[-161,31,902],[-135,20,903],[-105,17,905],
    [-77,15.4,906],[-63,12.6,906],[-58,6,906],[-57,.15,906],
  ].map(([x,width,y])=>new T.Vector3(x,width,y)),false,"centripetal");
  const rows=97,across=49,pad:number[]=[],pan:number[]=[],padIdx:number[]=[],panIdx:number[]=[];
  for(let i=0;i<rows;i++){
    const {x,y:w,z:rim}=outline.getPoint(i/(rows-1));
    const edge=Math.min(1,w/15);
    for(let j=0;j<across;j++){
      const a=Math.PI*j/(across-1),f=Math.cos(a),c=Math.sin(a);
      const relief=4.0*Math.exp(-((f*w/12)**2))*Math.exp(-(((x+205)/68)**4));
      pad.push(x,rim+edge*((7+w*.063)*c**.78-relief*c*c),f*w);
      pan.push(x,rim-edge*(3.9+w*.044)*c**.79,f*w);
      if(i&&j){
        const d=i*across+j,b=d-across;
        padIdx.push(b-1,d-1,b,b,d-1,d);panIdx.push(b-1,b,d-1,b,d,d-1);
      }
    }
  }
  function panel(vertices:number[],indices:number[],material:T.Material){
    const g=new T.BufferGeometry();g.setAttribute("position",new T.Float32BufferAttribute(vertices,3));
    g.setIndex(indices);g.computeVertexNormals();add(g,material);
  }
  // Across goes from +z to -z, so x crossed with that direction points upwards.
  panel(pad,padIdx,leather);panel(pan,panIdx,shell);

  const railY=878.6, railZ=21.5, axleX=postX(876)-2;
  function boss(p:Point,size:Point,material:T.Material){
    add(new T.SphereGeometry(1,36,20).scale(...size).translate(...p),material);
  }
  function crossBolt(z:number,r:number,len:number,m:T.Material,sides=48){
    add(new T.CylinderGeometry(r,r,len,sides).rotateX(Math.PI/2).translate(axleX,870,z),m);
  }
  for(const sign of [-1,1]){
    const path=new T.CatmullRomCurve3([
      [-261,904.7,46],[-252,896,41],[-236,885.2,30],[-216,879.4,22.5],
      [-199,railY,railZ],[-151,railY,railZ],[-137,880.5,20],[-118,888,16],
      [-99,897,12],[-89,903.2,8.8],
    ].map(([x,y,z])=>new T.Vector3(x,y,z*sign)),false,"centripetal");
    add(new T.TubeGeometry(path,128,3.45,20,false),rails);
    boss([-259,902.6,sign*45],[10.5,4.2,6.8],shell);
    boss([-91,902.2,sign*9],[12,3.8,5.8],shell);
  }
  // Crosswise slices carve a matching circular channel around each straight rail.
  for(const upper of [false,true]){
    const rings:T.Vector3[][]=[];
    for(let k=0;k<=120;k++){
      const z=-27.8+k*55.6/120, dz=Math.abs(Math.abs(z)-railZ);
      const groove=Math.sqrt(Math.max(0,3.65**2-dz**2));
      const end=T.MathUtils.smoothstep(Math.abs(z),24,27.8);
      const top=upper?railY+5.7-.85*end:railY-.27-groove;
      const bottom=upper?railY+.27+groove:railY-10+.9*end;
      const length=(upper?15.8:18.3)-2.1*end;
      rings.push(perimeter(t=>{
        const c=Math.cos(t),s=Math.sin(t);
        return new T.Vector3(axleX+length*Math.sign(c)*Math.abs(c)**.52,
          (top+bottom)/2+(top-bottom)*.5*Math.sign(s)*Math.abs(s)**.43,z);
      }));
    }
    add(skin(rings,true),clamp);
  }
  crossBolt(0,5.9,51,clamp);
  for(const side of [-1,1]){
    crossBolt(side*26,6.6,3.5,clamp);
    crossBolt(side*28.1,4.8,1.4,steel);
    crossBolt(side*28.85,2.55,.2,recess,6);
  }
}
