import json,collections,statistics,runpy,math
from pathlib import Path
files=[json.load(open(d+'/audit-live250.json')) for d in ('prior86','audit86')]
old,new=[{x['symbol']:x for x in j['audit']} for j in files]
assert old.keys()==new.keys() and len(old)==250 and files[0]['now']==files[1]['now'] and not any(j['errors'] for j in files)
outdir=Path("r86/verification/r86")
checker=runpy.run_path(str(outdir/'atlas-check.py'))
research=json.load(open('audit86/research-live250.json'))
summary={'asOf':files[0]['now'],'matchedStocks':len(old),'description':'Paired replay of prior R86 and revised R86.1 on the same saved records. Relative changes compare methods, not subsequent stock returns.'}
for t,x in old.items():
 assert all(x.get(k)==new[t].get(k) for k in ('history','first','last','close','rawLast','sentiPrice','splitCount','sourceEPS','sentiEPS','sentiForward','sourceTarget','sentiTarget','analyst','multiples','estimateCount','settledClose','financialPeriod','business','pace','tech','technicalContext'))
 assert x.get('trailingEps',{})=={k:v for k,v in new[t].get('trailingEps',{}).items() if k!='ntm'}
delta=[];stress=0;add=0;cashError=0;blendError=0;opposed=0;changes=collections.Counter()
opposing=collections.Counter()
allcash=allblend=0
allchanges=collections.Counter()
for t,y in new.items():
 a,b=old[t]['atlas'],y['atlas']
 if len(b['methods'])==2:
  bases=[m['values'][1] for m in b['methods']]
  if min(bases)/b['price'] < .9 and max(bases)/b['price'] > 1.1:
   assert b['status']=='High sensitivity', t
   opposing['opposedTotal']+=1
   opposing['stressOnly' if max(bases)>2.5*min(bases) else 'combined']+=1
   if a['status']!=b['status']: opposing['newlySensitive']+=1
 if a['status']!=b['status']: allchanges[a['status']+' → '+b['status']]+=1
 if any(m['name']=='Cash-flow proxy' for m in b['methods']):
  proposed=checker['cash_proxy'](research[t],b['period'],summary['asOf'][:10])
  actual=next(m['values'] for m in b['methods']if m['name']=='Cash-flow proxy')
  allcash=max(allcash,max(abs(u-v) for u,v in zip(proposed,actual)))
  if len(b['methods'])==2:
   eps=next(m['values'] for m in b['methods'] if m['name']=='Earnings model')
   blended=[(u+v)/2 for u,v in zip(proposed,eps)] if max(eps[1],proposed[1])<=2.5*min(eps[1],proposed[1]) else eps
   allblend=max(allblend,max(abs(u-v) for u,v in zip(blended,b['cases'])))
  else: assert b['cases']==actual
 if len(a['methods'])==len(b['methods']):
  assert [m for m in a['methods'] if m['name']!='Cash-flow proxy']==[m for m in b['methods'] if m['name']!='Cash-flow proxy']
  if a['cases']==b['cases'] and a['status']!=b['status']: opposing['changedStatusWithoutChangedBase']+=1
  continue
 if a['methods']==b['methods']:
  assert a['cases']==b['cases'] and a['upside']==b['upside'],t
  if a['status']!=b['status']:
   assert b['status']=='High sensitivity'
   opposing['changedStatusWithoutChangedBase']+=1
  continue
 assert a['primaryMethod']=='Earnings model' and a['methods']==[m for m in b['methods'] if m['name']!='Cash-flow proxy']
 cash=next(m['values']for m in b['methods']if m['name']=='Cash-flow proxy')
 earnings=a['cases']
 assert b['family']=='operating-company'
 facts=research[t]['facts']
 end=b['period']
 scope='annual' if any(f['metric']=='revenue' and f['scope']=='annual' and f['end']==end for f in facts) else 'quarterly'
 dates=sorted({f['end'] for f in facts if f['scope']==scope and f['metric']=='revenue' and f['end']<=end},reverse=True)
 n=1 if scope=='annual' else 4
 us=[]
 for group in [dates[:n],dates[n:2*n]]:
  rows={(f['metric'],f['end']):f['value'] for f in facts if f['scope']==scope and f['end'] in group}
  assert sum(rows['netIncome',d] for d in group)>0 and sum(rows['operatingCashFlow',d]-abs(rows['capex',d]) for d in group)>0
  us.append(sum(rows['revenue',d] for d in group))
 assert us[0]/us[1]>1.4
 add+=1
 expected=checker['cash_proxy'](research[t],end,summary['asOf'][:10])
 cashError=max(cashError,max(abs(x-y) for x,y in zip(cash,expected)))
 if max(cash[1],earnings[1])>2.5*min(cash[1],earnings[1]):
  assert b['cases']==earnings and b['status']=='High sensitivity' and b['primaryMethod']=='Earnings model'
  stress+=1
 else:
  assert b['primaryMethod']=='Combined present value'
  blendError=max(blendError,max(abs((x+y)/2-z) for x,y,z in zip(earnings,expected,b['cases'])))
  delta.append(b['upside']-a['upside'])
  opposed+=int(min(cash[1],earnings[1]) < 0.9*b['price'] and max(cash[1],earnings[1])>1.1*b['price'])
 if a['status']!=b['status']: changes[a['status']+' → '+b['status']]+=1
assert max(cashError,blendError,allcash,allblend)<1e-6
summary['allCashMethods']={
 'cashReplayMaxErrorUsd':allcash,'blendReplayMaxErrorUsd':allblend,
 'policy':'Revenue growth drives the fade at a constant margin. First-year growth above 25% needs support from both reported cash and sales. Opposing estimates trigger high sensitivity.',
 'statusChanges':dict(allchanges),
 'changedTriples':sum(old[t]['atlas']['cases']!=new[t]['atlas']['cases']for t in old),
 'unchangedTriples':sum(old[t]['atlas']['cases']==new[t]['atlas']['cases']for t in old)
}
def counts(data):
 a=[x['atlas'] for x in data.values()]
 return {'primaryMethods':dict(collections.Counter(x['primaryMethod'] or 'None' for x in a)), 'allMethodTriples':sum(len(x['methods']) for x in a), 'statuses':dict(collections.Counter(x['status'] for x in a)), 'entry':dict(collections.Counter(x['entry'] for x in data.values())), 'holder':dict(collections.Counter(x['holder'] for x in data.values()))}
summary['sensitivityGuard']=dict(opposing)
summary.update({'before':counts(old),'after':counts(new),'acceleratedCash':{'added':add,'blended':len(delta),'stressOnly':stress,'unchangedTriplesAmongAdditions':add-len(delta),'baseIncreases':sum(x>0 for x in delta),'baseDecreases':sum(x<0 for x in delta),'medianAbsoluteShiftPercentagePoints':round(statistics.median(map(abs,delta)),3),'largestAbsoluteShiftPercentagePoints':round(max(map(abs,delta)),3),'opposingBaseCasesOutsideTenPercentBandAmongBlends':opposed,'statusChanges':dict(changes),'cashReplayMaxErrorUsd':cashError,'blendReplayMaxErrorUsd':blendError,'validation':'For each added cash estimate checked fast growth, two positive net income and free cash flow periods, unchanged dated earnings and an independent Python cash-flow replay. Recomputed the 2.5× divergence test and averaging rule.'},'allChanges':{k:sum(old[t].get(k)!=new[t].get(k) for t in old) for k in ('close','pace','tech','entry','holder','value','display')}, 'scope':'Entry and holder differences include separate decision-rule changes. These checks measure arithmetic and revised behavior only. They do not establish forecast accuracy or a preferred valuation policy.'})
summary['allChanges']['status']=sum(old[t]['atlas']['status']!=new[t]['atlas']['status'] for t in old)
(outdir/'changes-861.json').write_text(json.dumps(summary,indent=2,ensure_ascii=False)+'\n')
print(summary['acceleratedCash'])
