"""Estimate historical log-multiple persistence on endpoints before 2026 only.
No current quote, price target or company identity is a regressor. This file
uses a retrospective snapshot, subject to revision and survivor bias.
"""
import json, runpy, math, datetime, statistics, os
from pathlib import Path
from collections import defaultdict
here=Path(__file__).resolve().parent
source=Path(os.getenv('AURYN_AUDIT_DIR',here.parents[2]/'audit86'))
records=json.loads((source/'audit-live250.json').read_text())['audit']
fit=runpy.run_path(str(here/'atlas-check.py'))['fit']
# Last report's multiple receives up to 100% incremental weight. Use
# bounded historical dispersion to constrain outliers even for full persistence.
grid=[0,.25,.5,.75,.9,1]
def calculate(past):
    last=past[-1]['eps']
    pts=[(x['eps'],x['eps']*x['multiple']) for x in past]
    center=fit(pts,last,0)[0][1]
    y=[math.log(px/math.sqrt(x*last)) for x,px in pts[-8:]]
    m=statistics.median(y)
    bound=2.5*max(math.log(1.1),1.4826*statistics.median(abs(x-m) for x in y))
    recent=math.exp(max(m-bound,min(m+bound,y[-1])))
    confidence = bound/max(bound,abs(y[-1]-m))
    return {w: last*center**(1-w*confidence)*recent**(w*confidence) for w in grid}
def valid(x,y):
    day=datetime.date.fromisoformat
    return 65<=(day(y['period'])-day(x['period'])).days<=115 and x['priceDate']<y['priceDate']
def evaluate():
    result=[]
    for h in (1,4):
        scores=defaultdict(list);seen=set()
        for record in records:
            z=[row for row in record['multiples'] if row['priceDate']<'2026-01-01']
            for j in range(3+h,len(z)):
                if not all(valid(x,y) for x,y in zip(z[j-h:j],z[j-h+1:j+1])):continue
                past=z[:j-h+1]
                expected=z[j]['eps']*z[j]['multiple']
                pred=calculate(past)
                pred['lastPrice']=past[-1]['eps']*past[-1]['multiple']
                seen.add(record['symbol'])
                for w,v in pred.items():scores[w].append(abs(v/expected-1)*100)
        result.append(dict(reports=h,issuers=len(seen),observations=len(scores[0]),errorPct={str(k):dict(median=round(statistics.median(v),3),p90=round(statistics.quantiles(v,n=10,method='inclusive')[8],3)) for k,v in scores.items()}))
    return result
if __name__=='__main__':
    result=evaluate()
    print(result)
    (here/'selection.json').write_text(json.dumps(result,indent=2)+'\n')
