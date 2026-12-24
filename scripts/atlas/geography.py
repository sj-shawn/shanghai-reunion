"""Keep OSM topological precision until clipping the municipal land surface."""
from collections import defaultdict
import pathlib, json
import shapely as g
import shapely.ops as ops
from shapely.affinity import affine_transform

# This order also indexes the illustrated regional sprite sheet.
DISTRICTS=['崇明区','嘉定区','宝山区','浦东新区','青浦区','松江区','闵行区','奉贤区',
           '金山区','黄浦区','徐汇区','静安区','长宁区','普陀区','虹口区','杨浦区']
def xy(lon,lat):
    return [round((lon-120.75)*95000),round((31.92-lat)*111000)]
def project(geometry):
    return affine_transform(geometry,[95000,0,0,-111000,-120.75*95000,31.92*111000])
def read(cache,file):
    return json.loads((pathlib.Path(cache)/(file+'.json')).read_text(encoding='utf8'))
def write(path,value):
    path.parent.mkdir(exist_ok=True,parents=True)
    path.write_text(json.dumps(value,separators=(',',':'),ensure_ascii=False)+'\n',encoding='utf8')
def surfaces(cache,ways=None):
    relations=read(cache,'relations')
    lines=defaultdict(list)
    coast=[]
    if ways is None:ways=read(cache,'lines')
    for oid,flags,name,wkb in ways:
        if 'border' in flags:
            for district,role in relations[str(oid)]:
                lines[district].append(g.from_wkb(wkb))
        if 'coast' in flags:coast.append(g.from_wkb(wkb))
    areas={}
    for name in [*DISTRICTS,'上海市']:
        area=g.Polygon()
        for ring in ops.polygonize(g.union_all(lines[name])):
            # Enclaves of the same administrative level are holes, regardless of line direction.
            area=area.symmetric_difference(g.Polygon(ring.exterior))
        areas[name]=area
    city=areas['上海市']
    pieces=[p for p in ops.polygonize(g.union_all([city.boundary,*coast])) if city.covers(p.representative_point())]
    sea=next(p for p in pieces if p.contains(g.Point(122.3,31.16)))
    surface=g.union_all([p for p in pieces if p!=sea])
    clipped=[areas[name].intersection(surface) for name in DISTRICTS]
    assert len(clipped)==16 and all(s.area>.001 and s.is_valid for s in clipped)
    assert sum(a.area for a in clipped)-g.union_all(clipped).area<.00001
    adjacent=max(ops.linemerge(coast).geoms,key=lambda l:l.length)
    west=list(adjacent.coords)
    if west[0][1]>west[-1][1]:west.reverse()
    # A quiet unlabelled continuation outside the game, with no playable sites.
    mainland=g.Polygon([*west,(120.0,32.1),(118.0,32.5),(118.0,28.0),(120.3,29.9),west[0]]).buffer(0)
    return clipped,surface,mainland
