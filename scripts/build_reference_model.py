from pathlib import Path
import argparse
import tempfile
from io import BytesIO
from urllib.request import urlopen
import numpy as np
import trimesh
from scipy import ndimage as nd
from scipy.interpolate import PchipInterpolator, CubicSpline
from scipy.spatial import cKDTree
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
 sigma=(.85,.85,.75) if 'ortex' in name else ((.55,.55,.15) if 'Paceline' in name else (1.35,1.35,1.0))
 field=nd.gaussian_filter(field.astype('f'),sigma)
 vv,ff,_,_=measure.marching_cubes(field,0,allow_degenerate=False)
 m=trimesh.Trimesh(vertices=world(vv),faces=ff,process=True)
 if m.volume<0:m.invert()
 trimesh.smoothing.filter_taubin(m,iterations=6 if 'ortex' in name else 12)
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
ref=photo('part-0-16.jpg')
u=np.arange(18,680,1.6);v=np.arange(86,477,1.6);z=np.arange(-84,85,2.0,dtype='f')
U,V=np.meshgrid(u,v);scale=984/614

def panel_section(depth_fraction, width_fraction, corner):
 """Rounded intersections of three planes: face, edge and diagonal shoulder.
 Fractions are in local section coordinates so the bevel tapers with the tube.
 """
 face=np.maximum(depth_fraction,width_fraction)
 shoulder=(depth_fraction+width_fraction+corner)*.5
 radius=.065
 separation=np.maximum(radius-np.abs(face-shoulder),0)
 return np.maximum(face,shoulder)+separation**2/(4*radius)

def tube(stations, corner):
 """Sweep a fair oval along the elevation. Each station gives image x/y,
 lateral offset (mm), outline half-depth (pixels), and half-width (mm).
 Fit the centerline independently of the taper so straight runs stay straight.
 """
 stations=np.asarray(stations,dtype=float)
 arc=np.r_[0,np.cumsum(np.linalg.norm(np.diff(stations[:,:2],axis=0),axis=1))]
 center=CubicSpline(arc,stations[:,:2],bc_type="natural")
 section=PchipInterpolator(arc,stations[:,2:])
 samples=np.linspace(0,arc[-1],int(np.ceil(arc[-1]*2))+1)
 _,idx=cKDTree(center(samples)).query(np.stack((U,V),axis=-1))
 t=samples[idx]
 tangent=center(t,1)
 delta=np.stack((U,V),axis=-1)-center(t)
 t=np.clip(t+(delta*tangent).sum(axis=2)/(tangent*tangent).sum(axis=2),0,arc[-1])
 axis=center(t)
 offset,depth,width=np.moveaxis(section(t),-1,0)
 radial=((U-axis[:,:,0])**2+(V-axis[:,:,1])**2)/depth**2
 section_distance=panel_section(np.sqrt(radial)[:,:,None],abs((z-offset[:,:,None])/width[:,:,None]),corner)
 return ((1-section_distance)*np.minimum(depth*scale,width)[:,:,None]).astype("f")

def blend(a,b,k):
 h=np.maximum(k-np.abs(a-b),0)/k
 return np.maximum(a,b)+k*.25*h*h

# Stations are registered to the Vortex side elevation. Continuous sections
# prevent image pixel boundaries from becoming ridges in the clearcoat.
# Register the supplied side photo by its axle centers (721,928) and
# (1377,930). Retain the size-M headset, seatpost and crank interfaces.
# Convert observed points on the 2048 x 1536 drive-side photograph into
# the side-elevation coordinates used by the mesh. The tiny roll is set by
# the rear and front axle centers; offsets below are transverse millimetres.
def photo_station(px,py,lateral,half_depth,half_width):
 dx,dy=px-721,py-928
 gain=984/(656**2+2**2)
 x=-403+gain*(656*dx+2*dy)
 y=340+gain*(2*dx-656*dy)
 return (293.5+x/scale,446-(y-266)/scale,lateral,half_depth*1.5/scale,half_width)

top=tube([photo_station(*row) for row in [
 (893,639.5,0,5.3,16),(965,635.4,0,4.4,17.4),(1050,630,0,5.0,18.2),
 (1150,625.6,0,6.2,19.7),(1185,624.3,0,7.3,20.5),(1233,617,0,10.2,23)
]],.31)
seat=tube([(200,129,0,17.8,15.7),(213,207,0,16.6,16.2),
           (221,240,0,15.7,17.5),(249,292,0,12.7,18.8),
           (271,345,0,14.7,24.5),(282,391,0,18,31),(293,444,0,20,38)],.37)
# Side-view depth and front-view width are independent: a deep panel in
# profile, with a pronounced waist between the upper and lower bearing seats.
levels=[99,109,124,147,170,188,202]
def at_height(values):
 return PchipInterpolator(levels,values)(np.clip(V,levels[0],levels[-1]))
rear_edge=at_height([521,507,494,495,501,503,515])
front_edge=at_height([547,555,560,565,573,580,583])
mid=(front_edge+rear_edge)/2
depth=(front_edge-rear_edge)*.5
width=at_height([25,26.5,23,18.8,19.4,23.2,25.2])
head=(1-panel_section(abs((U-mid)/depth)[:,:,None],abs(z)/width[:,:,None],.28))*width[:,:,None]
parting=(np.minimum(194.6,192.7-.29*(U-550))-V)*scale
head=np.minimum(head,parting[:,:,None])
# The photographed top edge rises continuously into the headset seat.
upper_outline=np.array([photo_station(x,y,0,0,0)[:2] for x,y in
 [(1150,619),(1180,617),(1198,615.5),(1214,613.2),(1225,610),(1257,600),(1270,610)]])
upper_u,upper_v=upper_outline.T
head_cap=(V-PchipInterpolator(upper_u,upper_v)(np.clip(U,upper_u[0],upper_u[-1])))*scale
head=np.minimum(head,head_cap[:,:,None])
down=tube([(293,444,0,17,37),(341,386,0,19.5,32),(428,282,0,20,27),
           (505,192,0,20.4,25),(534,177,0,18,24)],.31)
field=blend(blend(top,seat,5.8),head,8)
field=blend(field,down,9)
field=np.where((U>upper_u[0])[:,:,None],np.minimum(field,head_cap[:,:,None]),field)
for sign in [-1,1]:
 upper=tube([(42,401,68*sign,7.5,8.2),(99,347,59*sign,6.7,8.1),
             (167,284,39*sign,7.3,9),(215,239,14*sign,8.4,11)],.37)
 lower=tube([(42,401,68*sign,7.7,8),(114,412,61*sign,7,9.8),
             (218,431,46*sign,10.6,13),(291,444,23*sign,16,16)],.33)
 field=blend(field,blend(upper,lower,6),10)
def tire_clearance(axle_x):
 x=(U-293.5)*scale
 y=266+(446-V)*scale
 radial=np.hypot(x-axle_x,y-340)-325
 return np.hypot(radial[:,:,None],z)-20.5
# A smoothly blended relief follows the tire through the dropped stay junction.
field=-blend(-field,-tire_clearance(-403),3.5)
# Trim the head bearing seats and seatpost collar to their mating planes.

seat_cap=(V-125+.045*(U-201))*scale
field=np.where((U<225)[:,:,None],np.minimum(field,seat_cap[:,:,None]),field)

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
# Cut at the symmetry plane before assigning paint. A long triangle can span
# both flanks of a flat panel; centroid-based assignment tears the wordmark.
scene.delete_geometry("Vortex monocoque")
for side,material,name in [(1,frame_mat,"Vortex monocoque"),(-1,back_mat,"Reverse frame surface")]:
 vertices,faces,_=trimesh.intersections.slice_faces_plane(frame.vertices,frame.faces,[0,0,side],[0,0,0])
 flank=trimesh.Trimesh(vertices=vertices,faces=faces,process=True)
 flank.visual=trimesh.visual.TextureVisuals(uv=frameuv(flank.vertices),material=material)
 scene.add_geometry(flank,node_name=name,geom_name=name)
# Two continuous blades taper into the axle bosses and share one crown.
def blade(side):
 # Trace the loaded near blade; the far blade is partly visible behind it.
 return tube([photo_station(*row) for row in [
  (1271,704,side*14,18.4,15.4),(1283,728,side*25,21.0,12),
  (1301,767,side*33,20.0,9.5),(1315,799,side*38,18.9,8.8),
  (1342,861,side*45,16.7,8.2),(1372,920,side*50,13.6,8.4),
  (1377,930,side*51,8.3,8.4)
 ]],.37)

forkfield=blend(blade(1),blade(-1),8)
# Rounded arch in the frontal photo, with a planar headset/fork parting line.
crown=tube([(550,189,0,17,24),(558,201,0,16.5,28),(563,210,0,15,28)],.32)
forkfield=blend(forkfield,crown,6)
forkfield=np.minimum(forkfield,-parting[:,:,None]-1.15)
forkfield=-blend(-forkfield,-tire_clearance(581),3.5)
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
  component(control,mask,.185,width,(505,890,side*(190+offset)),side,name+str(side),rough,met)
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

