"""Reconcile a private AURYN replay against source records. Run from the web root.
Pass normalized audit directory, EODHD folder, SentiSense folder, expected number and report path.
The export suffix is retained for compatibility. The asserted number is mandatory.
"""
import json,csv,math,statistics as st,collections,datetime as dt,sys
from pathlib import Path
assert __debug__
folder,eod,senti,expected,report=sys.argv[1:]
snapshot=json.loads((Path(folder)/'audit-live250.json').read_text())
new={row['symbol']:row for row in snapshot['audit']}
assert not snapshot['errors'] and len(new)==len(snapshot['audit'])==int(expected)
counts=collections.Counter()
errs=[];deviations=[];statementDiff=[];targetDiff=[];vendorPriceDiff=[]; details=[];base={}
def eq(x,y):
 return (x is None and y is None) or (x is not None and y is not None and math.isclose(x,y,rel_tol=1e-9,abs_tol=1e-8))
def cmp(sym,name,x,y):
 if not eq(x,y):errs.append([sym,name,x,y])
 else:counts[name]+=1
def pct(a,b):return a/b-1
# A valid weekly observation must be the actual market week end. The last
# print of a ticker with missing sessions cannot stand in for a Friday close.
days=collections.Counter(l.split(',')[0] for sym in new for l in open(f'{eod}/{sym}.daily.csv') if l.startswith('20'))
week_end={}
for date in sorted(d for d in days if days[d]>=.75*len(new) and d<='2026-12-24'):
 d=dt.date.fromisoformat(date);week_end[d-dt.timedelta(days=d.weekday())]=date
for sym,x in new.items():
 old=base.get(sym)
 raw=list(csv.DictReader(open(f'{eod}/{sym}.daily.csv')))
 splits={q['date']:math.prod([float(q['split'].split('/')[0]),1/float(q['split'].split('/')[1])]) for q in json.load(open(f'{eod}/{sym}.splits.json')) if q['date']<='2026-12-24'}
 candles=[]
 for r in raw:
  if r['Date']>'2026-12-24':continue
  factor=math.prod(1/v for d,v in splits.items() if d>r['Date'])
  candles.append((r['Date'],float(r['Close'])*factor,float(r['High'])*factor,float(r['Low'])*factor,float(r['Volume'])))
 candles.sort();cl=[r[1] for r in candles]
 t=x['tech'];c=x['technicalContext']
 cmp(sym,'close',cl[-1],x['close'])
 if x.get('sentiPrice') is not None:counts['SentiSense close within half cent']+=1 if abs(x['close']-x['sentiPrice'])<=.00500001 else 0
 if x.get('sentiPrice') is not None and abs(x['close']-x['sentiPrice'])>.00500001:vendorPriceDiff.append([sym,x['close'],x['sentiPrice']])
 for n in [50,200]:cmp(sym,f'SMA{n}',st.mean(cl[-n:]) if len(cl)>=n else None,t[f'ma{n}'])
 if len(cl)>=15:
  d=[b-a for a,b in zip(cl,cl[1:])];g=st.mean([max(0,i) for i in d[:14]]);l=st.mean([max(0,-i) for i in d[:14]])
  for i in d[14:]:g=(g*13+max(0,i))/14;l=(l*13+max(0,-i))/14
  rsi=50 if g==l==0 else 100 if l==0 else 100-100/(1+g/l)
 else:rsi=None
 cmp(sym,'Wilder RSI14',rsi,t['rsi'])
 cmp(sym,'126-day low',min(r[3] for r in candles[-126:]),t['low']);cmp(sym,'126-day high',max(r[2] for r in candles[-126:]),t['high'])
 for f in t['fib']:
  cmp(sym,'Fibonacci level',max(r[2] for r in candles[-126:])-(max(r[2] for r in candles[-126:])-min(r[3] for r in candles[-126:]))*f['ratio'],f['price'])
 weeks={}
 for r in candles:
  d=dt.date.fromisoformat(r[0]);w=d-dt.timedelta(days=d.weekday());weeks[w]=r
 weekly=[(w,r) for w,r in weeks.items() if week_end.get(w)==r[0]]
 for n in [50,200]:
  selected=weekly[-n:]
  consecutive= len(selected)==n and all((b[0]-a[0]).days==7 for a,b in zip(selected,selected[1:]))
  wma=sum((i+1)*r[1][1] for i,r in enumerate(selected))/(n*(n+1)/2) if consecutive else None
  cmp(sym,f'WMA{n} week',wma,c[f'wma{n}Week'])
 a=x['pace'];expected=None if a['level'] is None else (min(a['level'],a['historicalLevel']) if a['historicalLevel'] is not None else a['level'] if a['level']<=1 else None)
 cmp(sym,'Pace eligibility',expected,a['eligibleLevel'])
 v=x['atlas']['cases']; price=x['atlas']['price']
 if v:
  cmp(sym,'Atlas upside',100*(v[1]/price-1),x['atlas']['upside'])
  if not (0<v[0]<=v[1]<=v[2]):errs.append([sym,'case ordering',v])
  else:counts['Atlas ordered cases']+=1
 band=x.get('analyst')
 if band and band.get('target') and x.get('sentiTarget'):
  if band.get('low') is not None:
   cmp(sym,'Analyst displayed mean',band['target'],x['sentiTarget'])
   assert band['low']<band['target']<band['high']
  else:
   cmp(sym,'Analyst single target',band['target'],x['sourceTarget'])
  if x.get('sourceTarget') is not None and abs(x['sourceTarget']-x['sentiTarget'])<=.011:counts['EODHD target within cent']+=1
 if x.get('sourceTarget') and x.get('sentiTarget'):
  counts['EODHD and SentiSense target pair']+=1
  if abs(x['sourceTarget']/x['sentiTarget']-1)<=.05:counts['EODHD target within 5%']+=1
  if abs(x['sourceTarget']-x['sentiTarget'])>.011:targetDiff.append(sym)
 d=json.load(open(f'{senti}/{sym}.json')).get('quarter',{}).get('data',{}); f=json.load(open(f'{eod}/{sym}.fund.json')); stt=d.get('statements') or {}; end=((d.get('pe') or {}).get('trailing') or {}).get('periodEndDate')
 p=stt['periods'][0] if stt.get('periods') else {}; inc=p.get('income',{}); bal=p.get('balance',{}); cf=p.get('cashFlow',{})
 fin=f.get('Financials',{}); E=lambda k:fin.get(k,{}).get('quarterly',{}).get(end,{})
 if (stt.get('currency') or {}).get('code')=='USD' and end and p.get('periodEndDate',end)==end:
  for name,sv,z in [('Revenue',inc.get('revenue'),E('Income_Statement').get('totalRevenue')),('Net income',inc.get('netIncome'),E('Income_Statement').get('netIncome')),('Operating income',inc.get('operatingIncome'),E('Income_Statement').get('operatingIncome')),('Operating cash',cf.get('operatingCashFlow'),E('Cash_Flow').get('totalCashFromOperatingActivities')),('Total assets',bal.get('totalAssets'),E('Balance_Sheet').get('totalAssets'))]:
   if sv is not None and z is not None:
    z=float(z); counts[name+' comparable']+=1
    if abs(sv-z)<=max(1000,abs(sv)*.01):counts[name+' within 1%']+=1
    else:statementDiff.append(dict(ticker=sym,metric=name,sourceGapPercent=100*(z/sv-1) if sv else None))
 if isinstance(x.get('sourceEPS'),(int,float)) and isinstance(x.get('sentiEPS'),(int,float)):
  counts['EPS pair']+=1
  if abs(x['sourceEPS']-x['sentiEPS'])>max(.1,.05*abs(x['sentiEPS'])):deviations.append(sym)
 if x['last']!='2026-12-24': errs.append([sym,'close date'])
 if f['General']['Code']!=sym:errs.append([sym,'listing identity'])
 if x['display']['basis']=='atlas':
  for k,val in enumerate(v):cmp(sym,'display maps to model',val,x['display']['values'][k])
 if x['atlas']['price'] is not None:cmp(sym,'Atlas close',x['atlas']['price'],cl[-1])

 entry=x['entry']; disp=x['display']; val=x['value']; cases=disp['values']
 assert entry in ['Buy','Watch','Wait','Review','Avoid'] and x['reason'].strip(),sym
 assert math.isfinite(x['close']) and x['close']>0
 if disp['basis']=='unavailable':
  assert cases is None and val=='unassessed',sym
 else:
  assert cases and len(cases)==3 and all(math.isfinite(n) and n>0 for n in cases) and cases[0]<=cases[1]<=cases[2],sym
  if disp['basis']=='atlas':
   assert cases==v and abs(price-x['close'])<.005,sym
  else:
   assert disp['basis']=='analyst-band' and val=='unassessed' and cases==[band['low'],band['target'],band['high']],sym
 if x['atlas']['status']=='High sensitivity':
  assert val=='unassessed' and entry!='Buy',sym
 if entry=='Buy':
  assert val!='expensive' and a['eligibleLevel']!=0,sym
  if a['eligibleLevel'] is None:
   # The separate valuation-only rule is permitted solely with a valid dated quote,
   # supportive business evidence, no forming or expired zone and a supported discount.
   assert x['code']=='entry' and val=='attractive' and x['business']=='strong',sym
   assert not a['awaitingClose'] and a['historicalLevel'] is None and a['level'] is None,sym
   assert disp['basis']=='atlas' and x['atlas']['status']=='Undervalued' and price>0 and price==x['close'],sym
   assert t['rsi'] is None or t['rsi']<75,sym
   counts['Valuation only (no Pace)']+=1
  if val=='unassessed':
   assert a['eligibleLevel']>=2 and 'Valuation unconfirmed' in x['reason'],sym
 if x.get('recoveryChecks') and x['code']=='steady':
  assert all(c in x['reason'] for c in x['recoveryChecks']),sym
 for label,k in [('ttm','value'),('ntm','ntm')]:
  pe=(x.get('closeMultiples') or {}).get(label)
  numerator=(x.get('trailingEps') or {}).get(k)
  if isinstance(numerator,dict):numerator=numerator.get('value')
  if pe is not None:
   assert numerator and numerator>0, (sym,label)
   cmp(sym,label+' P/E',x['close']/numerator,pe)
 year=[r[1] for r in candles if (dt.date.fromisoformat(x['last'])-dt.date.fromisoformat(r[0])).days<=364]
 assert min(year)<=cl[-1]<=max(year)
 details.append(dict(symbol=sym,rangeLow=min(year),rangeHigh=max(year),sessions=len(year),display=disp['basis'],entry=entry,confirmed=a['eligibleLevel'],forming=a['level']))
out=dict(asOf=snapshot['now'],checked=len(new),counts=counts,entries=collections.Counter(x['entry'] for x in details),display=collections.Counter(x['display'] for x in details),sourcePriceDifferences=vendorPriceDiff,sourceEPSDifferences=deviations,statementDifferences=statementDiff,sourceTargetDifferences=targetDiff,errors=errs,rows=details)
Path(report).write_text(json.dumps(out,indent=2)+'\n')
print(len(new),counts,'replay failures',len(errs),errs[:8],'source price discrepancies',vendorPriceDiff[:8])
if errs:raise SystemExit(1)
