"""Offline forward input comparison. Supply private audit and EODHD folders, expected count, then output file."""
from pathlib import Path
from datetime import datetime,timezone
from collections import Counter
import csv, json, re, runpy, math

import sys
assert __debug__
auditdir,eod,count,output=sys.argv[1:]
root = Path(__file__).resolve().parents[3]
out = root / 'r86/verification/r86'
checker = runpy.run_path(str(out/'atlas-check.py'))
audit = json.loads((Path(auditdir)/'audit-live250.json').read_text())
now = datetime.fromisoformat(audit['now'].replace('Z','+00:00'))
research = json.loads((Path(auditdir)/'research-live250.json').read_text())
def stamp(d):
    return datetime.fromisoformat(d).replace(tzinfo=timezone.utc)
def number(x):
    if x is None: return None
    v=float(x)
    assert math.isfinite(v)
    return int(v) if v.is_integer() else v
def growth(a,b):
    if a and a>0 and b and b>0:
        return round(100*(b/a-1),4)
    return None
result={}
errors=[]
calendar=[]
for rec in audit['audit']:
    t=rec['symbol']
    vendor=json.loads((Path(eod)/f'{t}.fund.json').read_text())
    g=vendor['General']
    assert g['Code']==t and g['CurrencyCode']=='USD'
    currency=((vendor.get('Financials') or {}).get('Income_Statement') or {}).get('currency_symbol')
    data=research[t]
    evidence=data['evidence']
    asof=g['UpdatedAt']
    age=(now-stamp(asof)).total_seconds()/86400
    fresh=0<=age<=120
    split=vendor['SplitsDividends'].get('LastSplitDate')
    fiscal=g.get('FiscalYearEnd')
    annual=[]
    for k,f in ((vendor.get('Earnings') or {}).get('Trend') or {}).items():
        if not re.fullmatch(r'([+-]?\d+y|FY\s*\d{4})',f.get('period',''),re.I):continue
        end=f['date']
        if (f.get('currency') or currency)!='USD' or stamp(end)<=now:continue
        assert k==end and (not f.get('code') or f['code'] in (t,t+'.US'))
        entry={'date':end,'days':(stamp(end)-now).total_seconds()/86400}
        for prefix,metric in [('earningsEstimate','eps'),('revenueEstimate','revenue')]:
            for field,key in [('Avg',''),('Low','Low'),('High','High'),('NumberOfAnalysts','Analysts')]:
                entry[metric+key]=number(f.get(prefix+field))
        if entry['eps'] is not None or entry['revenue'] is not None: annual.append(entry)
    annual.sort(key=lambda x:x['date'])
    displayed=annual[:2]
    conflict=len(annual)>2 and len({stamp(f['date']).month for f in annual})>1
    if conflict:
        calendar.append(t)
        regular=[f for f in annual if stamp(f['date']).strftime('%B')==fiscal]
        if len(regular)>=2:displayed=regular[:2]
    first,second=(displayed+[{},{}])[:2]
    under=bool(first and first['days']<90)
    row={'observedDate':asof,'ageDays':int(age),'fresh':fresh,
         'currencyBasis':currency,'under90Days':under,'calendarConflict':conflict,
         'usedMetric':None,'usedDate':None,'usedValue':None,'status':'not_used',
         'usage':('Cash flow only' if rec['atlas']['cases'] else 'No annual input used')}
    for idx,f in enumerate([first,second],1):
        for key in ('date','eps','revenue'):
            row['fy'+str(idx)+key.capitalize()]=f.get(key)
    for field in ('eps','revenue'):
        valid_span=first and second and 330<=(second['days']-first['days'])<=400
        row[field+'GrowthPct']=growth(first[field],second[field]) if valid_span else None
    if conflict: row['usage']+=' · multiple calendars'
    if not first: row['usage']+=' · no eligible USD forecast'
    for model in rec['atlas']['methods']:
        if model['name'] not in ('Earnings model','Sales model'):continue
        assert row['usedMetric'] is None
        sales=model['name']=='Sales model'
        metric='revenue' if sales else 'eps'
        selected=next(f for f in annual if f[metric] is not None and 90<=f['days']<= (1.5 if sales else 4)*365.25)
        norm=next(f for f in evidence['estimates'] if f['date']==selected['date'] and f['frequency']=='Annual' and f['currency']=='USD')
        checks={'fresh':fresh and evidence['updatedAt']==asof,'split':not split or split<=asof,
                'date':model['inputs'].startswith('FY ending '+selected['date']+' '),
                'analystCoverage':selected[metric+'Analysts']>=3 and norm['revenueAnalysts' if sales else 'analysts']==selected[metric+'Analysts'],
                'source':evidence['source']=='EODHD' and not evidence.get('estimateObservation'),
                'values':all(norm[metric+s]==selected[metric+s] for s in ['','Low','High'])}
        with (Path(eod)/f'{t}.daily.csv').open() as stream:
            closes={f['Date']:float(f['Close']) for f in csv.DictReader(stream) if f['Date']<=rec['last']}
        rebuilt,_,_,end=checker['relative'](data,vendor,closes,now,sales,rec['multiples'])
        residual=max(abs(x-y) for x,y in zip(rebuilt,model['values']))
        errors.append(residual)
        checks['replay']=end==selected['date'] and residual<=1e-6
        methods=rec['atlas']['primaryMethod']
        row.update({'usedMetric':'Revenue' if sales else 'EPS','usedDate':selected['date'],'usedValue':selected[metric],
                    'status':'match' if all(checks.values()) else 'mismatch',
                    'usage':'Revenue per projected share' if sales else 'EPS with cash flow' if methods=='Combined present value' else 'Earnings reference',
                    'analysts':selected[metric+'Analysts']})
        if not all(checks.values()):row['exceptions']=[k for k,v in checks.items() if not v]
    result[t]=row

assert len(result)==int(count)
rows=list(result.values())
summary={'tickers':len(rows),'status':dict(Counter(x['status'] for x in rows)),
         'usedMetric':dict(Counter(x['usedMetric'] or 'none' for x in rows)),
         'fy1Available':sum(bool(x['fy1Date']) for x in rows),'fy2Available':sum(bool(x['fy2Date']) for x in rows),
         'under90Days':sum(x['under90Days'] for x in rows),
         'usedFY1':sum(bool(x['usedDate']) and x['usedDate']==x['fy1Date'] for x in rows),
         'usedFY2':sum(bool(x['usedDate']) and x['usedDate']==x['fy2Date'] for x in rows),
         'usedUnder90Days':sum(bool(x['usedDate']) and (stamp(x['usedDate'])-now).total_seconds()<90*86400 for x in rows),
         'maxReplayErrorUsd':max(errors),'ageDays':dict(Counter(x['ageDays']for x in rows)),
         'staleUsed':sum(bool(x['usedDate']) and not x['fresh'] for x in rows),
         'calendarConflict':calendar}
notes=[
    'Both fiscal years come from EODHD Earnings.Trend annual means. Dates are future fiscal ends. Amounts are USD per share for EPS and total USD for revenue. An absent forecast currency falls back to the income statement currency. Other currencies and missing currency evidence are excluded.',
    'Observed date is EODHD General.UpdatedAt. It dates the fundamentals snapshot, not each contributing analyst revision. Age uses completed days. The freshness test uses elapsed time up to 120 days. EPS accounting basis is not independently identified. SentiSense next-12-month adjusted EPS is a separate measure.',
    'The first two eligible USD calendar rows include the nearest annual end even inside 90 days. Where more than two rows present competing calendars, display uses the provider fiscal month. Growth compares positive means 330 to 400 days apart and is omitted across losses or incomplete inputs.',
    'Atlas uses the nearest qualifying annual input at least 90 days out. The earnings maximum is four years and sales maximum is 1.5 years. Matching requires normalized means and bounds, dated observations, analyst coverage, split timing, the selected date and an independent Python replay of all three values within $0.000001.',
    'Earnings may use stressed bounds. Revenue is divided by projected shares before applying P/S. Cash-only and unavailable models do not consume these forward inputs. These checks establish arithmetic consistency with the saved data and do not assess future accuracy.'
]
payload={'asOf':audit['now'],'summary':summary,'method':notes,'rows':result}
Path(output).write_text(json.dumps(payload,indent=2,ensure_ascii=False,allow_nan=False)+'\n')
print(summary)
print([(k,x.get('exceptions')) for k,x in result.items() if x['status']=='mismatch'])

assert not summary['status'].get('mismatch') and not summary['staleUsed'] and not summary['usedUnder90Days']
