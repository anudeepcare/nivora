"""Reproduce an annual sales forecast from private EODHD exports, Python 3.10+.
Use python3 sales-study.py PRIMARY ADDITIONAL > sales-study.json
One company per *.fund.json. Never fit against a price or another valuation.
"""
import sys,math,json
from pathlib import Path
from datetime import date
from statistics import median,mean
cutoff="2026-12-24"
cut="2025-01-01"
def windows(doc):
    if doc['General']['Sector'] in ('Real Estate','Financial Services'):return
    inc=doc['Financials']['Income_Statement']['quarterly'] or {}
    ends=sorted(e for e in inc if e<=cutoff)
    for n in range(12,len(ends)+1):
        keys=ends[n-12:n]
        ds=list(map(date.fromisoformat,keys))
        if any(not 65<=(b-a).days<=115 for a,b in zip(ds,ds[1:])) or any(not 330<=(b-a).days<=400 for a,b in zip(ds,ds[4:])):continue
        try:
            facts=[inc[k] for k in keys]
            revenue=[float(f['totalRevenue']) for f in facts]
            if any(r<=0 or not math.isfinite(r) for r in revenue):continue
            filed=[f['filing_date'][:10] for f in facts]
            if any(f['currency_symbol']!='USD' or f['date']!=k or not k<=d<=cutoff for k,d,f in zip(keys,filed,facts)):continue
            if max(filed[:8])>=keys[8]:continue
        except (KeyError,ValueError,TypeError):continue
        a,b,c=[sum(revenue[i:i+4]) for i in (0,4,8)]
        yield (max(filed[:8]),max(filed),math.log(b/a),math.log(c/b))
def samples(directory):
    for p in sorted(Path(directory).glob('*.fund.json')):
        yield p.name,list(windows(json.loads(p.read_text())))
def cap(x):return max(-.25,min(.25,math.expm1(x)))
def score(rows):
    # halfBlend is an exploratory, post-comparison blend. It has no untouched validation.
    errors={k:[] for k in ('flat','repeat','cap25','robust','halfBlend')}
    for d1,d2,x,y in rows:
        for k,v in [('flat',0),('repeat',x),('cap25',math.log1p(cap(x))),('robust',forecast(x)),('halfBlend',(forecast(x)+math.log1p(cap(x)))/2)]:
            errors[k].append(100*(math.exp(v-y)-1))
    return dict(count=len(rows),**{k:dict(medianAbsPct=median(map(abs,v)),meanAbsPct=mean(map(abs,v)),medianSignedPct=median(v),beatsFlat=sum(abs(i)<abs(j) for i,j in zip(v,errors['flat'])),beatsCap=sum(abs(i)<abs(j) for i,j in zip(v,errors['cap25']))) for k,v in errors.items()}) if rows else {'count':0}
def last(data,accept):
    return [ys[-1] for t,xs in data if (ys:=[row for row in xs if accept(row)])]
def fit(xy):
    slopes=[(v-y)/(u-x) for i,(_,__,x,y) in enumerate(xy) for _,__,u,v in xy[:i] if abs(u-x)>1e-8]
    slope=median(slopes)
    return slope,median(y-slope*x for _,__,x,y in xy)
def forecast(x):return intercept+slope*min(max(x,lower),upper)
primary=list(samples(sys.argv[1]));extra=list(samples(sys.argv[2]))
assert len(primary)==250 and len(extra)==414 and not set(dict(primary)).intersection(dict(extra))
# Freeze on the latest complete observation available in 2024 per development company.
training=last(primary,lambda r:r[1]<cut)
slope,intercept=fit(training)
lower=min(x for _,__,x,y in training);upper=max(x for _,__,x,y in training)
report=dict(training={'n':len(training),'lastFiling':max(t[1] for t in training),'slope':slope,'intercept':intercept,'minLogGrowth':lower,'maxLogGrowth':upper},
             limits=['Theil-Sen slope with median residual intercept. Fit on annual log revenue growth known by end 2024 in the first group. Each issuer contributes at most one training row. Clamp only the predictor to the training domain.',
             'For each sample, compare next four quarters against the prior four, using latest eligible prediction per issuer after the time cut. Each uses two earlier four-quarter sales totals. Excludes negative or zero quarterly revenue, unmatched filings, financials and real estate. A prediction is after the latest starting filing and before the next quarter ends.',
             'The fixed historical selection can be affected by restatements and survivor bias. Firm names are disjoint across groups. Distinct tickers can represent related issuers. Same-quarter results can be correlated. These are sales errors, not price errors.'])
for name,data in [('laterPrimary',primary),('differentCompanies',extra)]:
    rows=last(data,lambda r:r[0]>=cut)
    report[name]=score(rows)
    report[name]['filings']=[min(x[0] for x in rows),max(x[0]for x in rows)]
    report[name]['outcomeFilings']=[min(x[1] for x in rows),max(x[1] for x in rows)]
print(json.dumps(report,indent=2,allow_nan=False))
