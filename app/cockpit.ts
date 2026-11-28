import * as T from "three";

type AddMesh = (geometry:T.BufferGeometry, material:T.Material)=>void;
const radians = 17.5 * Math.PI / 180;
const steering = new T.Vector3(-Math.sin(radians),Math.cos(radians),0);
const forward = new T.Vector3(Math.cos(radians),Math.sin(radians),0);
const bearing = new T.Vector3(381,812,0);
const turn = Math.PI*2;

export function addCockpitDetails(add:AddMesh, frame:T.Object3D){
  const finish=(color:string,roughness:number,metalness=.2)=>new T.MeshStandardMaterial({color,roughness,metalness});
  const cover=finish("#26292b",.39), spacer=finish("#1e2124",.39);
  const tape=finish("#262628",.84,.03),plug=finish("#191b1d",.53);
  const fastener=finish("#83888b",.30,.70);
  function disc(center:T.Vector3,axis:T.Vector3,radius:number,height:number,material:T.Material,sides=48){
    const geometry=new T.CylinderGeometry(radius,radius,height,sides);
    geometry.applyQuaternion(new T.Quaternion().setFromUnitVectors(new T.Vector3(0,1,0),axis));
    add(geometry.translate(center.x,center.y,center.z),material);
  }
  // Sample the painted head surface beneath the flared cover. The upper rings
  // follow the steerer axis; the lower lip follows the molded head tube.
  frame.updateMatrixWorld(true);
  const tubeSurfaces:T.Object3D[]=[];
  frame.traverse(obj=>{if(obj instanceof T.Mesh && obj.material.name.startsWith("Cobalt"))tubeSurfaces.push(obj);});
  const ray=new T.Raycaster();
  const count=80;
  function ring(h:number,length:number,width:number){
    return Array.from({length:count},(_,i)=>{
      const a=turn*i/count;
      return bearing.clone().addScaledVector(steering,h).addScaledVector(forward,length*Math.cos(a))
        .add(new T.Vector3(0,0,width*Math.sin(a)));
    });
  }
  function skin(rings:T.Vector3[][],material:T.Material){
    const positions=rings.flatMap(r=>r.flatMap(p=>p.toArray()));
    const indices:number[]=[];
    for(let i=1;i<rings.length;i++)for(let j=0;j<count;j++){
      const a=(i-1)*count+j,b=(i-1)*count+(j+1)%count;
      indices.push(a,a+count,b,b,a+count,b+count);
    }
    for(let i=1;i<count-1;i++){
      const end=(rings.length-1)*count;
      indices.push(end,end+i+1,end+i,0,i,i+1);
    }
    const g=new T.BufferGeometry();
    g.setAttribute("position",new T.Float32BufferAttribute(positions,3));g.setIndex(indices);g.computeVertexNormals();add(g,material);
  }
  const lip=ring(0,27,23);
  for(const p of lip){
    ray.set(new T.Vector3(p.x,875,p.z),new T.Vector3(0,-1,0));
    const hit=ray.intersectObjects(tubeSurfaces,false)[0];
    if(hit)p.y=Math.min(p.y+1,hit.point.y)-.45;
  }
  skin([lip,ring(3.1,24,21.2),ring(5.1,22.1,20)],cover);
  skin([ring(5.0,21.5,19.5),ring(5.6,22,19.9),ring(8.65,22,19.9),ring(9.3,21.5,19.5)],spacer);
  const top=bearing.clone().addScaledVector(steering,45.7);
  disc(top,steering,15.1,.9,spacer);
  disc(top.clone().addScaledVector(steering,.65),steering,13.7,.65,cover);
  disc(top.clone().addScaledVector(steering,1.12),steering,3.8,.35,fastener);
  disc(top.clone().addScaledVector(steering,1.37),steering,2.1,.18,plug,6);
  for(const h of [18,33]){
    const bolt=bearing.clone().addScaledVector(steering,h).addScaledVector(forward,-14);
    bolt.z=17.55;
    disc(bolt,new T.Vector3(0,0,1),3.6,1.0,fastener);
    bolt.z+=.55;disc(bolt,new T.Vector3(0,0,1),2.0,.3,plug,6);
  }
  // 77 mm reach and 130 mm drop; the grip centerlines flare to 405 mm.
  for(const side of [-1,1]){
    const points=[[542,846,189.5],[553,839,190],[572,820,191.5],[576,795,194],
      [568,761,197.5],[547,735,200],[514,720,202],[486,718,202.5],[451,718,202.5]];
    const path=new T.CatmullRomCurve3(points.map(([x,y,z])=>new T.Vector3(x,y,z*side)));
    const segments=320,sides=40,frames=path.computeFrenetFrames(segments,false);
    const positions:number[]=[],indices:number[]=[],length=path.getLength();
    for(let i=0;i<=segments;i++){
      const t=i/segments,center=path.getPointAt(t);
      for(let j=0;j<sides;j++){
        const angle=turn*j/sides;
        const phase=t*length/14+side*j/sides;
        const overlap=Math.pow(.5+.5*Math.cos(turn*phase),6);
        const r=12.35+.36*overlap;
        const pt=center.clone().addScaledVector(frames.normals[i],r*Math.cos(angle))
          .addScaledVector(frames.binormals[i],r*Math.sin(angle));
        positions.push(...pt.toArray());
        if(i){
          const a=(i-1)*sides+j,b=(i-1)*sides+(j+1)%sides;
          indices.push(a,b,a+sides,b,b+sides,a+sides);
        }
      }
    }
    const g=new T.BufferGeometry();g.setAttribute("position",new T.Float32BufferAttribute(positions,3));
    g.setIndex(indices);g.computeVertexNormals();add(g,tape);
    disc(path.getPointAt(1),path.getTangentAt(1),12.65,2.8,plug);
  }
}
