"""Read a Shanghai OSM PBF into the local build cache. No network or player data."""
import json
import pathlib
import sys
from collections import defaultdict
import osmium as osm
import shapely as geo

source = pathlib.Path(sys.argv[1])
output = pathlib.Path(sys.argv[2])
output.mkdir(parents=True, exist_ok=True)
factory = osm.geom.WKBFactory()
districts = ['崇明区','嘉定区','宝山区','浦东新区','青浦区','松江区','闵行区','奉贤区',
             '金山区','黄浦区','徐汇区','静安区','长宁区','普陀区','虹口区','杨浦区']
boundary_members = defaultdict(list)
for r in osm.FileProcessor(source, osm.osm.RELATION):
    tags = r.tags
    if tags.get('boundary')=='administrative' and tags.get('admin_level') in ('4','6') and tags.get('name') in [*districts,'上海市']:
        for m in r.members:
            if m.type=='w':
                boundary_members[m.ref].append([tags.get('name'),m.role])

def get_name(tags):
    return tags.get('name:zh-Hans') or tags.get('name:zh') or tags.get('name') or ''

lines=[]
shapes=[]
places=[]
def add_place(e, point):
    tags=e.tags
    name=get_name(tags)
    if not name: return
    wanted=['place','railway','station','public_transport','tourism','leisure','historic','amenity',
            'natural','shop','building','landuse','access','attraction','name:en','aeroway','disused','operator']
    meta={k:tags.get(k) for k in wanted if k in tags}
    if meta:
        places.append([e.type_str()+str(e.id),name,round(point[0],7),round(point[1],7),meta])

# WKB avoids changing the precision of shared nodes in district and coastline relations.
for e in osm.FileProcessor(source).with_areas():
    tags=e.tags
    if e.is_node():
        if 'name' in tags: add_place(e,(e.location.lon,e.location.lat))
    elif e.is_way():
        flags=[]
        if e.id in boundary_members:flags.append('border')
        if tags.get('natural')=='coastline':flags.append('coast')
        if tags.get('highway') in ('motorway','trunk','primary','secondary','tertiary','residential','unclassified','pedestrian'):
            flags.append('h-'+tags.get('highway'))
        if tags.get('waterway') in ('river','canal','stream'):flags.append('w-'+tags.get('waterway'))
        if tags.get('railway') in ('rail','subway','light_rail','maglev','tram'):flags.append('r-'+tags.get('railway'))
        if not flags:continue
        try:
            wkb=factory.create_linestring(e)
            lines.append([e.id,flags,get_name(tags),wkb])
        except (RuntimeError,osm.InvalidLocationError):
            continue
    elif e.is_area():
        category=None
        if tags.get('natural')=='water' or tags.get('waterway')=='riverbank' or tags.get('landuse')=='reservoir':category='water'
        elif tags.get('place') in ('island','islet'):category='island'
        elif tags.get('natural') in ('wood','scrub','wetland','grassland') or tags.get('leisure') in ('park','garden','golf_course','nature_reserve') or tags.get('landuse') in ('forest','grass','meadow','recreation_ground','orchard'):category='park'
        elif tags.get('landuse') in ('residential','retail','commercial'):category='built'
        elif tags.get('aeroway')=='aerodrome' or tags.get('natural')=='sand':category='other'
        if category or 'name' in tags:
            try:
                wkb=factory.create_multipolygon(e)
                if category:shapes.append([e.id,category,get_name(tags),wkb])
                if 'name' in tags:
                    g=geo.from_wkb(wkb)
                    if not g.is_empty:
                        p=g.centroid if g.covers(g.centroid) else g.representative_point()
                        add_place(e,(p.x,p.y))
            except (RuntimeError,osm.InvalidLocationError):
                continue
for filename,items in [('places',places),('lines',lines),('shapes',shapes),('relations',boundary_members)]:
    print(filename,len(items),flush=True)
    (output/(filename+'.json')).write_text(json.dumps(items,separators=(',',':'),ensure_ascii=False),encoding='utf-8')
