"""Fixed same-close valuation comparison. Uses only stdlib and archived audit exports.
python verification/r86.3/paired.py R862_PRIVATE_AUDIT R863_PRIVATE_AUDIT [OUTPUT_JSON]
Never include the private, raw audit inputs in a public deployment.
"""
from pathlib import Path
import json, sys, statistics, collections, math, re
here=Path(__file__).resolve().parent
read=lambda path: json.loads(Path(path).read_text())
ref=read(here.parent/'r86.2'/'external-reference.json')['rows']
def bucket(path):
    doc=read(path)
    rows={r['symbol']:r for r in doc['audit']}
    if doc['errors'] or len(rows)!=len(doc['audit']) or len(rows)!=250:raise ValueError('Expected 250 unique, checked companies')
    return rows
old=bucket(sys.argv[1])
new=bucket(sys.argv[2])
matched=sorted(t for t,v in ref.items() if v['gapChangePct'] is not None)
if len(matched)!=207 or set(old)!=set(new):raise ValueError('Fixed universe changed')
paired=[]
for t in matched:
    a,b,v=old[t],new[t],ref[t]
    m=b['atlas']
    prev=a['atlas']['cases'][1]
    low,base,high=m['cases']
    anchor=v['footnteFair']
    if not (a['last']==b['last']==m['priceDate']=='2026-12-24' and b['close']==a['close']==m['price'] and abs(m['price']-v['footnteClose'])<=.0050001 and min(base,prev,anchor)>0 and abs(prev-v['atlasBase'])<1e-5):raise ValueError('Unaligned record '+t)
    method={i['name']:i for i in m['methods']}
    def value(key):
        return method[key]['values'][1] if key in method else None
    published=b['display']['basis']=='atlas'
    directional=published and m['status'] in ('Undervalued','Overvalued')
    ftBand=v['footnteBand']
    opp=directional and ftBand in ('Undervalued','Overvalued') and ftBand!=m['status']
    gap=100*abs(base/anchor-1)
    pgap=100*abs(prev/anchor-1)
    change=gap-pgap
    out=dict(symbol=t,close=m['price'],auryn=base,footnte=anchor,published=published,directional=directional,
             prior=prev,bear=low,bull=high,status=m['status'],method=m['primaryMethod'],family=m['family'],band=ftBand,opposite=opp,
             oldGap=pgap,gap=gap,change=change,symmetric=200*abs(base-anchor)/(base+anchor),gapClose=100*abs(base-anchor)/m['price'],inside=low<=anchor<=high,
             target=v['analystTarget'],externalTarget=v['footnteTarget'],eps=v['eps'],externalEps=v['footnteEps'],epsDate=v['epsPeriodEnd'],forward=v['forwardPE'],externalForward=v['footnteForwardPE'],
             source=v['closeSource'],quoteStatus=v['closeStatus'],cash=value('Cash-flow proxy'),earnings=value('Earnings model'),sales=value('Sales model'),
             fiscal=any('fiscal-end share proxy' in row['inputs'] for row in method.values()),
             reason=[r for r in m['reasons'] if not r.startswith('When the methods agree')],note=b['display'].get('methodNote'))
    paired.append(out)
def stats(x):
    med=lambda key:statistics.median(r[key] for r in x)
    return {'n':len(x),'oldMedian':med('oldGap'),'median':med('gap'),'medianVsClose':med('gapClose'),'symmetric':med('symmetric'),
            'closer':sum(r['change']< -1e-6 for r in x),'wider':sum(r['change']>1e-6 for r in x),'unchanged':sum(abs(r['change'])<=1e-6 for r in x),
            'opposite':sum(r['opposite'] for r in x),'directional':sum(r['directional'] for r in x),'inside':sum(r['inside'] for r in x),'greater':sum(r['auryn']>r['footnte'] for r in x),
            'within10':sum(r['gap']<=10 for r in x),'over50':sum(r['gap']>=50 for r in x),'fiscal':sum(r['fiscal'] for r in x)}
summary={'all':stats(paired),'published':stats([r for r in paired if r['published']]),'directional':stats([r for r in paired if r['directional']]),'byMethod':{k:stats([r for r in paired if r['method']==k]) for k in sorted(set(r['method'] for r in paired))}}
out=Path(sys.argv[3]) if len(sys.argv)>3 else here/'paired.json'
out.write_text(json.dumps({'asOf':'2026-12-24','summary':summary,'rows':paired},ensure_ascii=False,allow_nan=False,indent=2)+'\n')
print(summary['all'],summary['published'])
