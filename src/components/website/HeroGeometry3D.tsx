'use client';
import {useMemo,useRef} from 'react';
import {Canvas,useFrame} from '@react-three/fiber';
import {Float,Sparkles} from '@react-three/drei';
import {AdditiveBlending,BufferGeometry,Float32BufferAttribute,Line,LineBasicMaterial,type Group,type Mesh} from 'three';

/** "Mathematics studio" hero scene: a thin gilded ring behind the mentor portrait, Platonic solids drifting on
 * their own orbits, a unit circle with tick marks and a sine curve of light. Procedural geometry only, no assets. */
const TEAL='#0d8a7d',DEEP='#0d5f63',NAVY='#163a5c',GOLD='#d8b06a';

function Halo(){
 // A thin gilded ring that stays behind the portrait. (Owner 2026-12-19: the earlier thick teal knot looped across
 // the photo and read as a green smear beside the mentor's picture.)
 const ring=useRef<Mesh>(null);
 useFrame((_,delta)=>{if(ring.current)ring.current.rotation.z+=delta*.05;});
 return <mesh ref={ring} position={[0,0,-2.2]} rotation={[.18,-.12,0]}><torusGeometry args={[2.25,.022,16,220]}/><meshPhysicalMaterial color={GOLD} metalness={.85} roughness={.25} clearcoat={1} transparent opacity={.6}/></mesh>;
}

function UnitCircle(){
 const ring=useRef<Group>(null);
 const ticks=useMemo(()=>{const g=new BufferGeometry(),pts:number[]=[];for(let i=0;i<48;i++){const a=i/48*Math.PI*2,r1=2.55,r2=i%4===0?2.75:2.64;pts.push(Math.cos(a)*r1,Math.sin(a)*r1,0,Math.cos(a)*r2,Math.sin(a)*r2,0);}g.setAttribute('position',new Float32BufferAttribute(pts,3));return g;},[]);
 useFrame((_,delta)=>{if(ring.current)ring.current.rotation.z-=delta*.04;});
 return <group ref={ring} rotation={[.35,-.2,0]}>
  <mesh><torusGeometry args={[2.55,.006,6,180]}/><meshBasicMaterial color={NAVY} transparent opacity={.45}/></mesh>
  <lineSegments geometry={ticks}><lineBasicMaterial color={GOLD} transparent opacity={.7}/></lineSegments>
 </group>;
}

function SineWave({lite}:{lite:boolean}){
 // A THREE.Line object (the JSX <line> tag clashes with the SVG element type).
 const wave=useMemo(()=>{const g=new BufferGeometry(),pts:number[]=[];const n=lite?90:180;for(let i=0;i<=n;i++){const x=-4.2+i/n*8.4;pts.push(x,Math.sin(x*1.6)*.45,0);}g.setAttribute('position',new Float32BufferAttribute(pts,3));
  const l=new Line(g,new LineBasicMaterial({color:GOLD,transparent:true,opacity:.45,blending:AdditiveBlending}));l.position.set(0,-2.75,-.6);l.rotation.z=-.06;return l;},[lite]);
 const ref=useRef<Line>(null);
 useFrame(state=>{if(ref.current)ref.current.position.x=Math.sin(state.clock.elapsedTime*.25)*.4;});
 return <primitive ref={ref} object={wave}/>;
}

function Solids({lite}:{lite:boolean}){
 const shapes=useMemo(()=>[
  {position:[-2.9,1.6,-.6] as const,kind:'ico',color:NAVY,speed:1.1,scale:.42},
  {position:[2.9,-1.3,-.2] as const,kind:'oct',color:GOLD,speed:1.4,scale:.38},
  {position:[2.6,1.9,-1.2] as const,kind:'dodeca',color:TEAL,speed:1,scale:.36},
  {position:[-2.6,-1.7,0] as const,kind:'tetra',color:DEEP,speed:1.3,scale:.4},
  {position:[.2,2.65,-1.8] as const,kind:'cube',color:'#7fc8bd',speed:.9,scale:.26},
 ].slice(0,lite?3:5),[lite]);
 return <>{shapes.map((s,i)=><Float key={i} speed={s.speed} rotationIntensity={1.1} floatIntensity={1.3}><mesh position={s.position as unknown as [number,number,number]} scale={s.scale}>
  {s.kind==='ico'?<icosahedronGeometry args={[1,0]}/>:s.kind==='oct'?<octahedronGeometry args={[1,0]}/>:s.kind==='dodeca'?<dodecahedronGeometry args={[1,0]}/>:s.kind==='cube'?<boxGeometry args={[1.2,1.2,1.2]}/>:<tetrahedronGeometry args={[1,0]}/>}
  {s.kind==='ico'||s.kind==='cube'?<meshStandardMaterial color={s.color} wireframe transparent opacity={.8}/>:<meshPhysicalMaterial color={s.color} roughness={.28} metalness={.35} clearcoat={.9} flatShading/>}
 </mesh></Float>)}</>;
}

function Rig({pointer,children}:{pointer:{current:{x:number;y:number}};children:React.ReactNode}){
 const root=useRef<Group>(null);
 useFrame(()=>{if(root.current){root.current.rotation.y+=(pointer.current.x*.35-root.current.rotation.y)*.05;root.current.rotation.x+=(-pointer.current.y*.25-root.current.rotation.x)*.05;}});
 return <group ref={root}>{children}</group>;
}

export default function HeroGeometry3D({active,lite,pointer}:{active:boolean;lite:boolean;pointer:{current:{x:number;y:number}}}){
 return <Canvas frameloop={active?'always':'never'} dpr={[1,lite?1.25:1.5]} camera={{position:[0,0,7.4],fov:42}} gl={{alpha:true,antialias:!lite,powerPreference:'low-power'}} aria-hidden="true">
  <ambientLight intensity={.65}/>
  <hemisphereLight args={['#ffffff','#0d3b4a',1.3]}/>
  <directionalLight position={[3,4,5]} intensity={2.4} color="#fff1dc"/>
  <pointLight position={[-4,-2,3]} intensity={8} color="#fff1dc"/>
  <Rig pointer={pointer}><Halo/><UnitCircle/><SineWave lite={lite}/><Solids lite={lite}/></Rig>
  {!lite&&<Sparkles count={50} scale={[7,5,3]} size={2.2} speed={.3} color={GOLD} opacity={.6}/>}
 </Canvas>;
}
