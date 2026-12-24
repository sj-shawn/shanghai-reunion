"""Simplify the Shanghai extract at three display scales for the offline canvas."""
from geography import *
import gzip, math, sys
from collections import Counter
from locations import main as locations

def parts(geom,kind='Polygon'):
    if geom.is_empty:return
    if geom.geom_type==kind:yield geom
    elif hasattr(geom,'geoms'):
        for part in geom.geoms:
            yield from parts(part,kind)
def flatten(coords):
    path=[]
    for x,y in coords:
        xx,yy=round(x),round(y)
        if len(path)>1 and path[-2:]==[xx,yy]: continue
        path.extend([xx,yy])
    return path
def rings(shape,resolution):
    output=[]
    for part in parts(shape.simplify(resolution)):
        if part.area<500:continue
        for ring in [part.exterior,*part.interiors]:
            path=flatten(ring.coords)
            if len(path)>=8:output.append(path)
    return output
def pack(path,payload):
    write(path,payload)
    content=path.read_bytes()
    compressed=gzip.compress(content,compresslevel=7,mtime=0)
    path.with_suffix('.json.gz').write_bytes(compressed)
    print(path.name,'raw',len(content),'gzip',len(compressed),flush=True)

def build(cache,dest):
    dest=pathlib.Path(dest)
    ways=read(cache,'lines')
    ds,land,west=surfaces(cache,ways)
    ds=[project(g.make_valid(p)) for p in ds]
    land=project(land)
    g.prepare(land)
    frame=g.box(-80000,-70000,210000,210000)
    tiers=[[],[],[]]
    # Record individual bounds at runtime for efficient culling. Coordinates are in approximate metres.
    def put(i,style,name,path):
        if len(path)>=4:tiers[i].append([style,name,path])
    def segment(i,style,name,geometry,tolerance):
        for line in parts(geometry.simplify(tolerance),'LineString'):
            put(i,style,name,flatten(line.coords))
    # Regional outlines keep fine detail across zoom levels.
    regions=[rings(d,6) for d in ds]
    outlines=rings(land,9)
    neighbours=rings(project(west).intersection(frame),60)
    lines=defaultdict(list)
    # Local roads are drawn only at neighbourhood zoom. Merge adjacent same-name ways.
    for oid,flags,name,wkb in ways:
        for flag in flags:
            if flag in ('coast','border','w-stream'):continue
            if flag in ('h-unclassified','h-residential','h-pedestrian') and not name:continue
            line=project(g.from_wkb(wkb))
            if not land.intersects(line):continue
            if flag in ('h-motorway','h-trunk'):kind='express'
            elif flag=='h-primary':kind='avenue'
            elif flag=='h-secondary':kind='street'
            elif flag=='h-tertiary':kind='local'
            elif flag.startswith('h-'):kind='lane'
            elif flag.startswith('r-'):kind='metro' if flag!='r-rail' else 'rail'
            elif name=='黄浦江':kind='huangpu'
            elif name in ['苏州河','吴淞江','淀浦河','蕰藻浜','大治河','川杨河','赵家沟','龙华港','大芦线','油墩港','斜塘','泖河','圆泄泾','大泖港']:kind='channel'
            elif flag=='w-river':kind='river'
            else:kind='canal'
            lines[kind,name].append(line)
    # Merge waterways and roads once, not in the browser.
    for (kind,name),segs in lines.items():
        geom=ops.linemerge(segs)
        for line in parts(geom,'LineString'):
            length=line.length
            if kind in ('express','avenue') and length>=2500: tier=0
            elif kind in ('channel','huangpu'):tier=0
            elif kind in ('lane','local','canal') or length<250:tier=2
            else:tier=1
            if length<[60,100,38][tier]:continue
            if not land.covers(line):
                # Retain bridges and subway tunnels that connect urban districts across the estuary.
                if not (kind in ('express','metro') and line.bounds[2]<127000 and line.bounds[0]>10000):
                    line=line.intersection(land)
            segment(tier,kind,name,line,[8,5,3][tier])
    for oid,kind,name,wkb in read(cache,'shapes'):
        if kind=='island':continue
        poly=project(g.from_wkb(wkb))
        if poly.area<({'water':2800,'park':5600,'built':28000,'other':7500}.get(kind,8000)):continue
        if not land.intersects(poly):continue
        if not poly.is_valid:poly=g.make_valid(poly)
        if not land.covers(poly):poly=poly.intersection(land)
        for p in parts(poly):
            if p.area<2500:continue
            tier=0 if p.area>1000000 else 1 if p.area>80000 else 2
            if kind=='built':tier=max(1,tier)
            put(tier,kind,name if kind!='built' else '',flatten(p.simplify([10,6,4][tier]).exterior.coords))
    # Layer priority is fixed client-side, independent of input ordering.
    names=['overview','district','street']
    for i,items in enumerate(tiers):
        print(names[i],len(items),Counter(p[0] for p in items),flush=True)
        payload={'lines':items}
        if i==0:payload.update({'districts':regions,'outline':outlines,'west':neighbours,'names':DISTRICTS})
        pack(dest/(names[i]+'.json'),payload)

if __name__=='__main__':
    cache=pathlib.Path(sys.argv[1])
    root=pathlib.Path(__file__).resolve().parents[2]
    locations(cache,root/'shared/atlas.json')
    (root/'public/atlas').mkdir(exist_ok=True,parents=True)
    (root/'public/atlas/places.json').write_bytes((root/'shared/atlas.json').read_bytes())
    build(cache,root/'public/atlas')
