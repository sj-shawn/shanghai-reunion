"""Build game-visible, named public places. Catalog is not a list of filming permissions."""
from geography import *
from collections import Counter
import re, sys
def clean(name):
    return re.sub(r'\s+',' ',name.split(';')[0].split('；')[0].strip())
def classify(n,t):
    if len(n)<2 or len(n)>25 or not re.search(r'[\u4e00-\u9fff]',n):return
    if t.get('access') in ['private','no','residents','members'] or t.get('disused')=='yes':return
    if re.search(r'医院|公墓|陵园|墓地|殡仪|纪念碑|墓园|幼儿园|公安局|消防站|废弃|监狱|看守|学校|中学|小学|军营|建设中|在建|施工|暂未开放|售楼|待建|景观厕所|敬老院|旧称|已关闭|闭馆|烈士|私人|已拆|停车场|管理所|公厕|派出所|家属|治疗|测试|武警|营房|会所|宿舍|边检|海关监管|航站楼内|军事',n): return
    if t.get('railway') in ['station','halt'] and t.get('public_transport')!='stop_position':
        if t.get('station') in ['subway','light_rail','metro'] or (t.get('station')=='train' and '地铁' in n):return 'metro'
        if n.endswith('站') and ('上海' in n or '虹桥' in n):return 'transit'
    if t.get('amenity')=='ferry_terminal' or t.get('aeroway')=='aerodrome':return 'transit'
    if t.get('leisure') in ['park','garden'] and n not in ['公园','花园','菜园','绿地','街心花园']:return 'park'
    if t.get('tourism') in ['museum','gallery'] or t.get('amenity') in ['theatre','arts_centre','library'] and len(n)>=4:return 'culture'
    if t.get('tourism') in ['zoo','theme_park','aquarium','attraction','viewpoint'] and n not in ['观景台','观景平台','喷泉','游客中心','游船码头']:return 'sight'
    if t.get('historic') in ['building','monument','archaeological_site','heritage'] and len(n)>=3:return 'culture'
    if t.get('leisure') in ['stadium','sports_centre','sports_hall'] and re.search(r'体育|运动场|游泳馆|球场',n):return 'sport'
    if t.get('shop')=='mall' and len(n)>=3:return 'market'
    if t.get('place')=='square' and n not in ['广场','中心广场','喷泉广场','市民广场','南广场','北广场']:return 'sight'
    if t.get('place') in ['quarter','town','suburb'] and not n.endswith(('区','街道','开发区','工业园','工业园区')):return 'town'
def candidates(cache):
    ds,land,west=surfaces(cache)
    tree=g.STRtree(ds)
    result=[]
    for oid,n,x,y,t in read(cache,'places'):
        name=clean(n)
        kind=classify(name,t)
        if not kind:continue
        if kind=='metro' and not name.endswith('地铁站'):name+='地铁站'
        point=g.Point(x,y)
        idx=tree.query(point,predicate='intersects')
        if not len(idx):continue
        district=int(idx[0])
        result.append([district,kind,oid,name,*xy(x,y)])
    return result
if __name__=='__main__':
    folder=pathlib.Path(sys.argv[1])
    result=candidates(folder)
    write(folder/'candidates.json',result)
    print(len(result),Counter(q[1] for q in result))
    for i,area in enumerate(DISTRICTS):
        print(area,Counter(q[1] for q in result if q[0]==i))
        (folder/(str(i)+'.txt')).write_text('\n'.join(k+' '+' '.join(sorted(set(q[3] for q in result if q[0]==i and q[1]==k))) for k in ['sight','park','culture','sport','market','town','transit','metro']),encoding='utf8')
