from pathlib import Path
import argparse
import tempfile
from io import BytesIO
from urllib.request import urlopen
import numpy as np
import trimesh
from scipy import ndimage as nd
from skimage import measure,morphology
from PIL import Image,ImageDraw
from trimesh.visual.material import PBRMaterial
# Offline asset recipe. Requires numpy, scipy, scikit-image, trimesh,
# fast-simplification and Pillow. Run from the repository root.
parser=argparse.ArgumentParser()
parser.add_argument("--reference-cache",type=Path,help="Optional directory for the five normalized reference images")
args=parser.parse_args()
temporary=tempfile.TemporaryDirectory() if args.reference_cache is None else None
P=args.reference_cache or Path(temporary.name)
P.mkdir(parents=True,exist_ok=True)
sram="https://www.sram.com/globalassets/image-hierarchy/sram-product-root-images/"
controls=sram+"shiftbrake-combo/ed-force-e1/productassets_ed-frc-e1_fg/"
rotors=sram+"rotors/rotors/rt-paceline-a1/"
sources={
 "part-0-16.jpg":("https://ueeshop.ly200-cdn.com/u_file/UPBC/UPBC678/2608/18/photo/8.png",(800,640)),
 "ed-frc-e114.png":(controls+"force-ed-side-1x-01.png?w=1000&quality=90&format=jpg",(1000,800)),
 "ed-frc-e112.png":(controls+"caliper-blk-polished-all-laser-front.png?w=1000&quality=90&format=jpg",(1000,800)),
 "rt-pln-a20.png":(rotors+"c160mmcenterlocksides.png",(1000,800)),
 "rt-pln-a24.png":(rotors+"c140mmcenterlocksides.png?w=800&quality=90&format=jpg",(1000,800)),
}
for filename,(url,size) in sources.items():
 if not (P/filename).exists():
  with urlopen(url,timeout=25) as response:
   im=Image.open(BytesIO(response.read())).convert("RGB" if filename.endswith(".jpg") else "RGBA")
   im.thumbnail(size)
   im.save(P/filename)
scene=trimesh.Scene()
def poly(size,pts):
 im=Image.new('L',size);ImageDraw.Draw(im).polygon(pts,fill=255);return np.asarray(im)>0
def mat(name,c,metal=.15,rough=.38,im=None):
 return PBRMaterial(name=name,baseColorFactor=[*c,255],metallicFactor=metal,roughnessFactor=rough,baseColorTexture=im)
def mesh_volume(field,world,material,name,uv=None,budget=11000):
 sigma=(1.8,1.8,1.4) if 'ortex' in name else ((.55,.55,.15) if 'Paceline' in name else (1.35,1.35,1.0))
 field=nd.gaussian_filter(field.astype('f'),sigma)
 vv,ff,_,_=measure.marching_cubes(field,0,allow_degenerate=False)
 m=trimesh.Trimesh(vertices=world(vv),faces=ff,process=True)
 if m.volume<0:m.invert()
 trimesh.smoothing.filter_taubin(m,iterations=12)
 if len(m.faces)>budget:m=m.simplify_quadric_decimation(face_count=budget)
 if uv is not None:m.visual=trimesh.visual.TextureVisuals(uv=uv(m.vertices),material=material)
 else:m.visual=trimesh.visual.TextureVisuals(material=material)
 _ = m.vertex_normals
 scene.add_geometry(m,node_name=name,geom_name=name)
 return m
def profile(mask,step,width,fillet=.95):
 d=(nd.distance_transform_edt(mask)-nd.distance_transform_edt(~mask))*step
 medial=morphology.skeletonize(mask); nearest=nd.distance_transform_edt(~medial,return_distances=False,return_indices=True)
 local=nd.gaussian_filter(np.maximum(d[tuple(nearest)],step*1.3),3.8)
 t=np.clip(d/(local*fillet),0,1)
 return d,width*np.sqrt(1-(1-t)**2)
def photo(fname):
 return Image.open(P/fname).convert('RGBA')
def texture(im,mask):
 rgb=np.asarray(im.convert('RGB'));nearest=nd.distance_transform_edt(~mask,return_distances=False,return_indices=True)
 return Image.fromarray(rgb[tuple(nearest)])
# The option 8 side illustration provides the axle and BB registration points.
ref=photo('part-0-16.jpg');rgba=np.asarray(ref).astype(float)
blue=(rgba[:,:,2]-rgba[:,:,0]>32)&(rgba[:,:,2]-rgba[:,:,1]>16)
blue=morphology.remove_small_holes(blue,max_size=3500)
# Protect the two open triangles when closing small holes (logos and axle openings).
blue[475:]=False
u=np.arange(18,680,1.6);v=np.arange(86,477,1.6);z=np.arange(-84,85,2.0,dtype='f')
U,V=np.meshgrid(u,v);scale=984/614
def sample(a):return a[np.rint(V).astype(int),np.rint(U).astype(int)]
def region(pts):return sample(blue & poly(ref.size,pts))
def bodyfield(mask,width,center=0,edge=.95):
 d,w=profile(mask,1.6*scale,width,edge)
 return np.minimum(d[:,:,None],w[:,:,None]-np.abs(z-np.asarray(center)[...,None]))
def blend(a,b,k):
 h=np.maximum(k-np.abs(a-b),0)/k
 return np.maximum(a,b)+k*.25*h*h
main=region([(180,120),(563,88),(583,179),(529,198),(336,447),(312,470),(254,463),(249,425),(263,415),(264,380),(241,287),(205,248),(195,225)])
# Width includes the asymmetric depth visible in the manufacturer's oblique views.
head=np.exp(-((U-541)/51)**2-((V-154)/68)**2)
bb=np.exp(-((U-291)/65)**2-((V-437)/49)**2)
down=np.exp(-((U-296-(446-V)*.86)/35)**2)
width=17+13*head+23*bb+13*down
field=bodyfield(main,width,edge=.99)
stays=region([(24,391),(207,228),(232,247),(250,287),(265,371),(271,411),(307,429),(304,467),(25,416)])
# The stays splay from a continuous seat cluster and BB shell to the axle faces.
seat=np.clip((390-V)/110,0,1)
travel=np.clip((U-42)/(248-48*seat),0,1)
offset=68-(53+8*seat)*(travel**1.55)
stay_width=8.3+4*np.clip((U-140)/150,0,1)
for sign in [-1,1]:field=blend(field,bodyfield(stays,stay_width,sign*offset,.87),5.0)
def frameworld(vertices):
 row,col,zz=vertices.T
 return np.column_stack(((u[0]+col*1.6-293.5)*scale,266+(446-v[0]-row*1.6)*scale,z[0]+zz*2))
# Generate one paint texture using just the printed wordmark as its own pigment.
paint=Image.new('RGB',ref.size,(35,67,168))
logo=Image.open('public/decals/vortex-wordmark.png').convert('RGBA')
paint.paste(logo,(346,192),logo)
frame_mat=mat('Cobalt clearcoat',[255]*3,.44,.24,paint)
def frameuv(verts):
 x,y,_=verts.T;return np.column_stack(((x/scale+293.5)/ref.width,1-(446-(y-266)/scale)/ref.height))
frame=mesh_volume(field,frameworld,frame_mat,'Vortex monocoque',frameuv,42000)
# The far side carries its own correctly oriented down-tube mark.
reverse_paint=Image.new('RGB',ref.size,(35,67,168));back=logo.rotate(180);reverse_paint.paste(back,(346,192),back)
back_mat=mat('Cobalt reverse',[255]*3,.44,.24,reverse_paint)
far=frame.triangles_center[:,2]<0
if np.any(far):
 m=frame.submesh([far],append=True);m.visual=trimesh.visual.TextureVisuals(uv=frameuv(m.vertices),material=back_mat)
 frame.update_faces(~far);frame.remove_unreferenced_vertices();scene.add_geometry(m,node_name='Reverse frame surface')
fork=region([(531,195),(579,181),(675,409),(637,416)])
fork_y=np.clip((V-184)/216,0,1)
spread=13+38*(1-np.exp(-fork_y*6.1))
half=11+7*(1-fork_y)**2
forkfield=blend(bodyfield(fork,half,spread,.96),bodyfield(fork,half,-spread,.96),5)
# A single crown flows into the two blades, leaving clearance over the tire.
crown=bodyfield(fork,25+4*(1-fork_y),0,.88)
crown=np.minimum(crown,((217-V)*scale)[:,:,None])
forkfield=blend(forkfield,crown,7)
# Use only the neutral VRT lettering from the reference.
region_rgb=np.asarray(ref)[275:362,589:647,:3].astype(float)
opacity=np.clip((np.min(region_rgb,axis=2)-45)*3,0,255)
opacity[np.max(region_rgb,axis=2)-np.min(region_rgb,axis=2)<4]=0
forkpaint=Image.new('RGB',ref.size,(35,67,168));forkpaint.paste((195,202,213),(589,275,647,362),Image.fromarray(opacity.astype('uint8')))
mesh_volume(forkfield,frameworld,mat('Fork paint',[255]*3,.44,.24,forkpaint),'Vortex fork',frameuv,18000)
# Controls are volume reconstructions of separated hood, blade and shift paddle masks.
control=photo('ed-frc-e114.png')
obj=np.min(np.asarray(control)[:,:,:3],axis=2)<215
def component(im,mask,scale,width,origin,mirror,matname,rough,metal,orientation=0,budget=8000,depth_step=.9,shape=.8):
 yy,xx=np.where(mask);stride=max(1,int(.70/scale));x0=xx.min()-stride*3;y0=yy.min()-stride*3
 xs=np.arange(x0,xx.max()+stride*4,stride);ys=np.arange(y0,yy.max()+stride*4,stride)
 u,v=np.meshgrid(xs,ys);m=mask[np.clip(v,0,im.height-1),np.clip(u,0,im.width-1)]
 half=width(u,v) if callable(width) else width
 d,w=profile(m,stride*scale,half,shape)
 depths=np.arange(-np.max(half)-2*depth_step,np.max(half)+3*depth_step,depth_step)
 field=np.minimum(d[:,:,None],w[:,:,None]-np.abs(depths))
 cx,cy,cz=origin;co=np.cos(orientation);si=np.sin(orientation)
 def world(a):
  row,col,z=a.T;lx=(x0+col*stride)*scale;ly=-(y0+row*stride)*scale
  return np.column_stack((cx+lx*co-ly*si,cy+lx*si+ly*co,cz+(depths[0]+z*depth_step)*mirror))
 def uv(a):
  x,y,_=a.T;x=x-cx;y=y-cy
  return np.column_stack(((co*x+si*y)/scale/im.width,1-((si*x-co*y)/scale/im.height)))
 return mesh_volume(field,world,mat(matname,[255]*3,metal,rough,texture(im,mask)),matname,uv,budget)
hood=obj&poly(control.size,[(90,150),(411,145),(476,43),(559,30),(660,112),(658,153),(628,144),(587,223),(552,282),(503,287),(478,320),(240,365),(102,297)])
blade=obj&poly(control.size,[(623,139),(646,152),(657,204),(633,425),(551,645),(539,666),(546,706),(572,749),(554,782),(532,765),(487,678),(493,641),(567,440),(584,401),(580,341),(554,279),(576,205)])
paddle=obj&poly(control.size,[(577,411),(581,416),(498,639),(488,658),(441,622),(460,494),(468,469)])
covers=obj&poly(control.size,[(627,143),(634,149),(588,255),(554,274),(493,286),(511,261)])
for side in [-1,1]:
 for name,mask,width,offset,rough,met in [('Hood',hood,lambda x,y:17+4*np.exp(-((x-480)/160)**2),0,.68,.03),('Lever',blade,lambda x,y:4+3.1*np.clip((550-y)/320,0,1),1.5,.32,.34),('Shift paddle',paddle,3,-4,.5,.09),('Pivot cover',covers,10,0,.37,.18)]:
  component(control,mask,.185,width,(510,874,side*(190+offset)),side,name+str(side),rough,met)
# Photo silhouettes preserve the Paceline swept spokes and staggered rounded vents.
def disc_mesh(im,mask,x,y,z,r,name):
 ys,xs=np.where(mask);cx=(xs.max()+xs.min())/2;cy=(ys.max()+ys.min())/2
 sc=2*r/max(np.ptp(xs),np.ptp(ys));dist=nd.distance_transform_edt(mask)-nd.distance_transform_edt(~mask)
 sampled=dist[::2,::2]*sc
 depths=np.array([-1.2,-.8,-.5,0,.5,.8,1.2])
 field=np.minimum(sampled[:,:,None],.84-np.abs(depths))
 def world(a):
  v,u,k=a.T;return np.column_stack((x-(u*2-cx)*sc,y-(v*2-cy)*sc,z+np.interp(k,np.arange(len(depths)),depths)))
 def uv(a):
  xx,yy,_=a.T;return np.column_stack((((x-xx)/sc+cx)/im.width,1-((y-yy)/sc+cy)/im.height))
 mesh_volume(field,world,mat(name,[255]*3,.49,.30,texture(im,mask)),name,uv,19000)
cal=photo('ed-frc-e112.png').transpose(Image.Transpose.FLIP_LEFT_RIGHT);cal_mask=np.min(np.asarray(cal)[:,:,:3],axis=2)<225
for front in [True,False]:
 x=581 if front else -403;r=80 if front else 70;im=photo('rt-pln-a20.png' if front else 'rt-pln-a24.png')
 mask=np.asarray(im)[:,:,3]>128 if front else np.min(np.asarray(im)[:,:,:3],axis=2)<222
 discz=-39 if front else -55
 disc_mesh(im,mask,x,340,discz,r,'Paceline '+str(r*2))
 angle=1.02 if front else -1.19
 xc=x-np.sin(angle)*(r-2);yc=340+np.cos(angle)*(r-2)
 sc=.093;ax=390*sc;ay=-396*sc
 for side in [-1,1]:
  # Opposed castings leave a real slot around the steel track.
  origin=(xc-ax*np.cos(angle)+ay*np.sin(angle),yc-ax*np.sin(angle)-ay*np.cos(angle),discz+side*7.7)
  casting=component(cal,cal_mask,sc,lambda u,v:4.1+1.7*np.exp(-((u-386)/118)**2-((v-434)/118)**2),origin,side,'Caliper '+str(front)+' '+str(side),.32,.4,angle,5500)
  # Only the outward casting faces carry the laser-etched Force artwork.
  inside=casting.face_normals[:,2]*side < .18
  inner=casting.submesh([inside],append=True)
  inner.visual=trimesh.visual.TextureVisuals(material=mat("Cast alloy",[42,43,46],.45,.34))
  casting.update_faces(~inside);casting.remove_unreferenced_vertices()
  scene.add_geometry(inner,node_name="Caliper inner wall "+str(front)+" "+str(side))
scene.export('public/models/vortex-hrd.glb',include_normals=True)
print(len(scene.geometry),'meshes',Path('public/models/vortex-hrd.glb').stat().st_size)

