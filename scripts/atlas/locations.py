"""Generate small, source-linked rows for use by both the browser and server."""
from geography import *
from catalog import classify,clean
from collections import Counter
import re,sys
from pypinyin import lazy_pinyin
BASE=pathlib.Path(__file__).parent
CLASSIC={'人民广场':'people','外滩':'bund','陆家嘴':'pudong','豫园':'yu','武康大楼':'wukang','外白渡桥':'bridge','新天地':'lane','滨江大道':'river'}
# Extra search anchors include common short names around the city. They are never
# used as a random start unless the director deliberately adds them to the pool.
EXTRA=[
 ('东方明珠','121.4952,31.2419',3,'sight'),('金茂大厦','a752151922',3,'sight'),
 ('上海博物馆东馆','上海博物馆东馆',3,'culture'),('浦东国际机场','121.805,31.151',3,'transit'),
 ('虹桥国际机场','121.34,31.194',12,'transit'),('上海虹桥站','121.32,31.194',6,'transit'),
 ('上海火车站','121.449,31.2479',11,'transit'),('上海南站','121.424,31.153',10,'transit'),
 ('上海国际旅游度假区','121.662,31.143',3,'sight'),
 ('横沙乡','横沙乡',0,'town'),('陆家嘴滨江绿地','陆家嘴绿地',3,'park'),
 ('朱家角镇','朱家角镇',4,'town'),('徐家汇书院','121.43087,31.1930',10,'culture'),
 ('黄浦江游览码头','121.4931,31.22885',9,'transit'),
 ('七宝老街','121.34485,31.1549',6,'town'),
 ('南京西路','121.4544,31.22825',11,'town'),('淮海中路','121.46711,31.22038',9,'town'),
 ('静安雕塑公园','121.456,31.236',11,'park'),
 ('临港新城','n89025120',3,'town'),('五角场万达广场','121.51035,31.3017',15,'market'),
]
def group(n):
    if re.search('码头|机场|车站',n):return 'transit'
    if re.search('公园|湿地|花园|绿地|沙滩|湖|森林|郊野|绿舟|植物园|园林|醉白池|秋霞圃|古猗园|豫园|曲水园|生态园|古华园|方塔园|上海之鱼|佘山|动物园',n):return 'park'
    if re.search('场馆|剧院|遗址|塔园|美术|旧址|故居|艺术|馆|书院|戏院|寺|庙|创意园|体艺',n):return 'culture'
    if re.search('体育|球场|运动场|赛车场',n):return 'sport'
    if re.search('古镇|老街|渔村|小镇|镇$',n):return 'town'
    return 'sight'
def main(cache,dest):
    ds,land,_=surfaces(cache)
    for shape in ds:g.prepare(shape)
    raw=read(cache,'places')
    by_id={q[0]:q for q in raw}
    by_name=defaultdict(list)
    for row in raw:by_name[row[1]].append(row)
    result=[]
    labels=set()
    used=set()
    seen=defaultdict(list)
    def append(oid,name,d,cat,lon,lat,featured,hint='',src=''):
        x,y=xy(lon,lat)
        key=CLASSIC.get(name,oid)
        if key in used or oid in used or (d,name) in labels:return False
        if not featured and any((x-a)**2+(y-b)**2<1600**2 for a,b in seen[name]):return False
        seen[name].append((x,y))
        roman=lazy_pinyin(name.replace('长宁','常宁').replace('长兴','常兴').replace('长风','常风').replace('长寿','常寿').replace('银行','银航').replace('佘山','蛇山').replace('闵行','敏杭'))
        pinyin=''.join(roman)+' '+''.join(word[0] for word in roman if word)
        result.append([key,name,d,cat,x,y,1 if featured else 0,hint,src or oid,pinyin.lower()])
        used.update([key,oid])
        labels.add((d,name))
        return True
    def selected(name,source,d,cat,hint=None):
        source=source or name
        if ',' in source:
            lon,lat=map(float,source.split(','))
            oid='p'+str(round(lon*1e5))+'x'+str(round(lat*1e5))
            if not ds[d].covers(g.Point(lon,lat)):
                print('OUTSIDE',name,DISTRICTS[d],[DISTRICTS[k] for k,shape in enumerate(ds) if shape.covers(g.Point(lon,lat))])
                return
        else:
            vals=[by_id[source]] if source in by_id else by_name[source]
            good=[row for row in vals if ds[d].covers(g.Point(row[2],row[3])) and row[4].get('railway') not in ['subway_entrance','stop'] and row[4].get('public_transport')!='stop_position']
            if not good:
                print('NO MATCH',name,source, DISTRICTS[d],[(v[0],v[2:4]) for v in vals[:3]])
                return
            good.sort(key=lambda v:(not bool(classify(v[1],v[4])),v[0][0]!='a',v[0]))
            oid,n,lon,lat,tags=good[0]
        if not append(oid,name,d,cat,lon,lat,hint!=None,hint or ''): print('DUP',name)
    for row in (BASE/'featured.txt').read_text(encoding='utf8').splitlines():
        if not row or row.startswith('#'):continue
        if row.startswith('['):
            d=DISTRICTS.index(row[1:-1])
            continue
        name,source,hint=row.split('|')
        selected(name,source,d,group(name),hint)
    for name,source,d,cat in EXTRA: selected(name,source,d,cat)
    rows=read(cache,'candidates')
    refs=set(p[1] for p in result)
    def priority(p):
        district,kind,oid,n,x,y=p
        return (kind=='town',kind=='metro',not oid.startswith('a'),n,oid)
    omitted=re.compile(r'水库|污水|大学|学院|海军|高中|教学|校园|办事处|幼|厂区|看台|毕业|学校|学校|学区|体校|少年|内部|居委|大院|幼儿|军事|司令部|军事|机关|公安|机场|遗体|烈士|抗战纪念|武警|空军|疗养|菜场|门诊|办公室|办公楼|党校|舰艇|军队|墓|新村|小区|家园|别墅|规划）|俱乐部|咨询|公司|物流|领事|大使馆|老年|殡葬|养老|宾馆|查验|所$|\d号楼|未知|建设中|^北区|^东区|^南区|^西区|^文化广场$|教学|^图书馆|^健身|^体育馆$|售票|^中心绿地$|^公共绿地$|^市民广场$|^健康步道|\d号门|[\u200b-\u200f]|待定|规划|实验楼|^社区|立交|网球场|游客中心|公寓|待拆|海关大楼|自来水|住区|疗养院')
    for district,kind,oid,n,x,y in sorted(rows,key=priority):
        if n in refs or omitted.search(n) or len(n)>18:continue
        if kind=='metro' and (district==0 or n in ('裕安地铁站','东滩地铁站','陈家镇地铁站')):continue
        if kind=='park' and not re.search('公园|园林|花园|绿地|森林|水博园|郊野|广场|草坪|步道|景区|滨江|山庄|游园|植物园|湿地',n):continue
        if kind=='culture' and not re.search('博物|展览|纪念馆|画廊|图书|美术|旧址|戏院|剧院|艺术|文物|故居|遗址|剧场|展馆|文化馆|天文馆|科技馆|展厅|音乐厅|展示|书院',n):continue
        if kind=='town' and not re.search('镇$|乡$|老街|古镇|古村|小镇',n):continue
        if kind=='sight' and not re.search('塔|馆|广场|老街|古镇|古桥|大桥|教堂|乐园|公园|水族|商圈|老城|码头|大厦|遗址|剧院|展览|外滩|花园|剧场|灯塔|滨江|历史|老码头|文化|海洋|街区|海滩|江边|滨海|美术|步行街|中心|景区|风景|河畔|步道',n):continue
        if kind=='sport' and not re.search('运动中心|体育中心|足球场|体育场|体育馆',n):continue
        if kind=='transit' and not re.search('码头|火车站|虹桥站|上海南站|上海西站',n):continue
        _,raw_name,lon,lat,tags=by_id[oid]
        if re.search('迪士尼|乐园',raw_name) and raw_name not in ['上海迪士尼乐园','上海迪士尼度假区','上海乐高乐园度假区','上海迪士尼乐园地铁站']:continue
        append(oid,n,district,kind,lon,lat,False)
    print('total',len(result),'features',sum(r[6] for r in result))
    print('counts',[(d,len([r for r in result if r[2]==i]),len([r for r in result if r[2]==i and r[6]])) for i,d in enumerate(DISTRICTS)])
    print('types',Counter(p[3] for p in result))
    assert all(sum(1 for x in result if x[2]==d and x[6])==12 for d in range(16))
    write(pathlib.Path(dest),result)
if __name__=='__main__':main(sys.argv[1],sys.argv[2])
