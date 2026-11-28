"use client";
import {Canvas,useLoader,useThree} from "@react-three/fiber";
import {useEffect,useRef,useState} from "react";
import {GLTFLoader} from "three/examples/jsm/loaders/GLTFLoader.js";
import {RoomEnvironment} from "three/examples/jsm/environments/RoomEnvironment.js";
import {OrbitControls} from "three/examples/jsm/controls/OrbitControls.js";
import * as T from "three";
import {buildBike} from "./bike";

const parts=[
  {name:"Vortex",brand:"XMCS",category:"Frameset",note:"Aero road frame",target:[66,540,0],distance:1340,direction:[.55,.22,1]},
  {name:"CS-RDW-50-31",brand:"XMCS",category:"Wheels",note:"50 mm carbon · 20 spokes",target:[590,351,0],distance:1080},
  {name:"Force XPLR AXS",brand:"SRAM",category:"Drivetrain",note:"E1 · 1 × 13 · 10–46T",target:[-389,300,51],distance:578},
  {name:"TEO P515",brand:"MAGENE",category:"Cranks",note:"Carbon arms · power meter",target:[54,270,56],distance:365},
  {name:"Force AXS HRD",brand:"SRAM",category:"Shifters",note:"E1 · hood, lever and paddle",target:[584,838,190],distance:275,direction:[.34,.16,1]},
  {name:"Paceline",brand:"SRAM",category:"Front brake",note:"Force caliper · 160 mm rotor",target:[571,354,-42],distance:340,direction:[-.62,.11,-1]},
  {name:"Paceline",brand:"SRAM",category:"Rear brake",note:"Force caliper · 140 mm rotor",target:[-390,348,-55],distance:310,direction:[.49,.10,-1]},
  {name:"Vortex Aero",brand:"XMCS",category:"Cockpit",note:"120 mm stem · 380 mm at hoods",target:[440,820,0],distance:560,direction:[-.63,.64,1]},
  {name:"Vortex seatpost",brand:"XMCS",category:"Saddle & seatpost",note:"Aero post · road saddle",target:[-178,841,0],distance:385,direction:[-.36,.045,1]},
];
type Action={part:number,zoom:number,serial:number};
function Scene({action,onReady}:{action:Action,onReady:()=>void}){
  const {scene,camera,gl,size,invalidate,set}=useThree();
  const [reference,cockpit]=useLoader(GLTFLoader,["/models/vortex-hrd.glb","/models/vortex-aero.glb"]);
  const ctrl=useRef<OrbitControls|null>(null);
  useEffect(()=>{
    const generator=new T.PMREMGenerator(gl);
    const studio=new RoomEnvironment();
    const reflection=generator.fromScene(studio,.04);
    scene.environment=reflection.texture;
    scene.environmentIntensity=.22;
    studio.dispose();generator.dispose();
    const bike=buildBike(invalidate,reference.scene);scene.add(bike);
    const controls=new OrbitControls(camera,gl.domElement);ctrl.current=controls;set({controls});
    controls.minDistance=95;controls.maxDistance=5500;controls.maxPolarAngle=Math.PI*.91;controls.zoomSpeed=.85;
    controls.addEventListener("change",()=>invalidate());
    onReady();invalidate();
    return ()=>{scene.environment=null;reflection.dispose();controls.dispose();ctrl.current=null;scene.remove(bike);bike.traverse(obj=>{if(obj instanceof T.Mesh){obj.geometry.dispose();obj.material.map?.dispose();obj.material.dispose();}});};
  },[camera,gl,scene,invalidate,onReady,set,reference]);
  useEffect(()=>{
    const controls=ctrl.current;if(!controls)return;
    const part=parts[action.part];
    const target=part?new T.Vector3(...part.target):new T.Vector3(80,465,0);
    const dist=(part?.distance??2010)*Math.max(1,1.75/(size.width/size.height));
    if(action.zoom){camera.position.sub(controls.target).multiplyScalar(action.zoom).clampLength(95,5500).add(controls.target);}
    else {controls.target.copy(target);camera.position.copy(target).add(new T.Vector3(...(part?.direction??[action.part===2 ? .52 : .24,.10,1])).normalize().multiplyScalar(dist));}
    controls.update();invalidate();
  },[action,size,camera,invalidate]);
  return <><primitive object={reference.scene} dispose={null}/><primitive object={cockpit.scene} dispose={null}/><hemisphereLight args={["#ffffff","#aaa59a",2.25]}/><directionalLight position={[900,1300,1200]} intensity={2.7}/><directionalLight position={[-300,850,-950]} intensity={2}/></>;
}
const markReady=()=>{};
export default function Home(){
  const [action,setAction]=useState<Action>({part:-1,zoom:0,serial:0});
  const [ready,setReady]=useState(false);
  const [error,setError]=useState(false);
  useEffect(()=>{const c=document.createElement("canvas");const ctx=c.getContext("webgl2");if(!ctx)setError(true);else ctx.getExtension("WEBGL_lose_context")?.loseContext();setReady(true);},[]);
  const focus=(part:number)=>setAction(a=>({part,zoom:0,serial:a.serial+1}));
  const zoom=(factor:number)=>setAction(a=>({...a,zoom:factor,serial:a.serial+1}));
  return <main><header><div className="wordmark"><i/>Bike Studio</div><span>Road bike builder</span></header>
  <section className="workspace"><div className="stage"><div className="heading" hidden={action.part>=0}><div className="eyebrow">XMCS &nbsp;/&nbsp; ROAD</div><h1>Vortex<span>.</span></h1></div>
  <div className="viewer" tabIndex={0} aria-label="Interactive 3D road bike. Drag to rotate or use arrow keys here. Plus and minus to zoom." onKeyDown={e=>{if(e.key==="+"||e.key==="=")zoom(.8);if(e.key==="-")zoom(1.25);if(e.key==="Home")focus(-1);if(e.key.startsWith("Arrow")){e.preventDefault();const key=e.key;window.dispatchEvent(new CustomEvent("orbit-bike",{detail:key}));}}}>
  {ready && !error && <Canvas frameloop="demand" dpr={[1,2]} camera={{fov:36,near:2,far:12000}} gl={{antialias:true,alpha:true}}><Scene action={action} onReady={markReady}/><Keys/></Canvas>}
  {error&&<p>Enable WebGL 2 in your browser to view the bike.</p>}</div>
  <div className="stagefoot"><span>Drag to rotate <b>·</b> Scroll or pinch to zoom</span><div className="controls"><button aria-label="Zoom out" onClick={()=>zoom(1.25)}>−</button><button aria-label="Zoom in" onClick={()=>zoom(.8)}>+</button><button onClick={()=>focus(-1)}>Reset view</button></div></div></div>
  <aside><div className="eyebrow">BUILD DETAILS</div><h2>Components</h2><p>Select a part for a closer look.</p><div className="parts">{parts.map((p,i)=><button key={p.category} aria-pressed={action.part===i} onClick={()=>focus(i)}><small>{p.category}</small><strong>{p.brand} {p.name}</strong><span>{p.note}</span><i aria-hidden>↗</i></button>)}</div>
  <details><summary>Model references</summary><p>Size M Vortex in factory blue option 8. Frame contours, wheel graphics and TEO crank faces follow the manufacturer photos. The saddle is an unbranded visual approximation. Rail hardware, tube widths, hydraulic fittings and hidden spoke connections are estimated. The preview uses 170 mm arms and a 44T ring.</p><a href="https://www.xmcarbonspeed.cc/products/xmcs-vrt-vortex-aero-road-racing-frameset">XMCS Vortex ↗</a><a href="https://ueeshop.ly200-cdn.com/u_file/UPBC/UPBC678/2606/30/photo/d75ca06b9d.png">XMCS Aero cockpit geometry ↗</a><a href="https://www.sram.com/en/sram/models/ed-frc-e1">Force E1 controls and calipers ↗</a><a href="https://www.sram.com/en/sram/models/rt-pln-a2">Paceline rotors ↗</a><a href="https://xmcarbonspeed.cc/products/carbon-speed-700c-t1100-carbon-spokes-24mm-internal-wide-disc-brake-road-gravel-bike-carbon-wheelsets-with-20-20h-straight-through-version-hubs">XMCS wheels ↗</a><a href="https://www.sram.com/en/sram/gravel/series/force-xplr">SRAM Force XPLR ↗</a><a href="https://www.sram.com/en/sram/models/rd-frc-1e-e1">Rear derailleur gallery ↗</a><a href="https://www.sram.com/en/sram/models/cs-xg-1371-e1">XG-1371 cassette ↗</a><a href="https://www.sram.com/en/sram/models/cn-frc-e1">Force Flattop chain ↗</a><a href="https://uk.magene.com/gb/power-meters/238-teo-p515-power-meter-set.html">Magene TEO P515 gallery ↗</a></details></aside></section></main>;
}
function Keys(){
  const {camera,controls,invalidate}=useThree();
  useEffect(()=>{
    function orbit(e:Event){
      const c=controls as OrbitControls|null;if(!c)return;
      const key=(e as CustomEvent<string>).detail;
      const s=new T.Spherical().setFromVector3(camera.position.clone().sub(c.target));
      if(key==="ArrowRight")s.theta+=.12;if(key==="ArrowLeft")s.theta-=.12;
      if(key==="ArrowUp")s.phi-=.12;if(key==="ArrowDown")s.phi+=.12;
      s.makeSafe();camera.position.setFromSpherical(s).add(c.target);c.update();invalidate();
    }
    window.addEventListener("orbit-bike",orbit);return ()=>window.removeEventListener("orbit-bike",orbit);
  },[camera,controls,invalidate]);return null;
}





