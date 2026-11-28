"""Bake the XMCS Vortex flat Aero cockpit, in the preview's millimetre coordinates.

Reference: https://ueeshop.ly200-cdn.com/u_file/UPBC/UPBC678/2606/30/photo/d75ca06b9d.png
Uses the same offline scientific Python dependencies as build_reference_model.py.
"""
from pathlib import Path
import numpy as np
import trimesh
from scipy.interpolate import CubicSpline, PchipInterpolator
from scipy.spatial import cKDTree
from skimage.measure import marching_cubes

root = Path(__file__).resolve().parents[1]
spacing = 1.15
xs = np.arange(338, 562, spacing)
ys = np.arange(803, 866, spacing)
zs = np.arange(-213, 214, spacing)
x, y, z = np.ogrid[:len(xs), :len(ys), :len(zs)]
x, y, z = xs[x], ys[y], zs[z]

# The longitudinal section is measured along the 120 mm stem. The wing's
# leading edge is fuller than its trailing edge, as in the factory plan view.
wing_stations = np.array([
    [499, 848, 0, 24.5, 8.7], [499.7, 848.4, 65, 24, 8.3],
    [502, 849, 125, 22.8, 8.7], [506, 850, 155, 20, 9.0],
    [513, 850.5, 174, 16, 9.7], [525, 849.7, 185, 13.1, 10.6],
    [541, 846, 189.3, 11.5, 11.5], [548, 842.6, 190, 11.1, 11.5],
])
arc = np.r_[0, np.cumsum(np.linalg.norm(np.diff(wing_stations[:, [0,2]], axis=0), axis=1))]
centerline = CubicSpline(arc, wing_stations[:, [0,2]], bc_type=((1, [0,1]), "natural"))
sections = PchipInterpolator(arc, wing_stations[:, [1,3,4]])
samples = np.linspace(0, arc[-1], 900)
query = np.stack(np.broadcast_arrays(x[:,0,:], np.abs(z[:,0,:])), axis=-1)
station = samples[cKDTree(centerline(samples)).query(query)[1]]
tangent = centerline(station, 1)
station = np.clip(station + ((query-centerline(station))*tangent).sum(-1)/(tangent*tangent).sum(-1), 0, arc[-1])
tangent = centerline(station, 1)
tangent /= np.linalg.norm(tangent, axis=-1, keepdims=True)
delta = query-centerline(station)
chord = delta[:,:,0]*tangent[:,:,1] - delta[:,:,1]*tangent[:,:,0]
end_distance = np.maximum(0,(delta*tangent).sum(-1)) * (station >= arc[-1]-1e-7)
cy, half_chord, thickness = np.moveaxis(sections(station), -1, 0)
t = chord / half_chord
height = thickness * (1+.20*np.clip(t,-1,1))
wing = (1-np.sqrt(t[:,None,:]**2 + ((y-cy[:,None,:])/height[:,None,:])**2
                  + (end_distance[:,None,:]/11.1)**2))*thickness[:,None,:]

def union(a,b,r):
    h = np.maximum(r-np.abs(a-b),0)/r
    return np.maximum(a,b)+.25*r*h*h

# Top bearing at (381, 812), 72.5 degree steering axis.
angle = np.deg2rad(17.5)
forward = (x-381)*np.cos(angle)+(y-812)*np.sin(angle)
up = -(x-381)*np.sin(angle)+(y-812)*np.cos(angle)
clamp = (1-((abs(forward)/22.0)**2.8+(abs(z)/19.8)**2.8)**(1/2.8))*20
clamp = -union(-clamp, -np.minimum(up-9.0,45.4-up), 2.4)
sx = np.clip(x,377,500)
stem_width = PchipInterpolator([377,400,446,477,500],[18.3,17.7,16.5,18.2,26])(sx)
stem_height = PchipInterpolator([377,404,448,481,500],[14.8,12.8,10.7,9.2,8.8])(sx)
stem_axis = 836.5 + (sx-377)*.097
stem = (1-((abs(y-stem_axis)/stem_height)**2.65+(abs(z)/stem_width)**2.65
           + (abs(x-sx)/14)**2.65)**(1/2.65))*stem_height
field = union(union(clamp,stem,4.0),wing,10)
vertices, faces, _, _ = marching_cubes(field,0,allow_degenerate=False)
mesh = trimesh.Trimesh(vertices=vertices*spacing+[xs[0],ys[0],zs[0]],faces=faces)
if mesh.volume < 0:
    mesh.invert()
mesh = mesh.simplify_quadric_decimation(face_count=17500)
mesh.visual=trimesh.visual.TextureVisuals(material=trimesh.visual.material.PBRMaterial(
    name='Satin cockpit carbon',baseColorFactor=[4,5,6,255],metallicFactor=.22,roughnessFactor=.30))
scene=trimesh.Scene(mesh)
scene.export(root/'public/models/vortex-aero.glb',include_normals=True)
