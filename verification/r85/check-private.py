import json,csv,math,statistics as st,collections,datetime as dt
from pathlib import Path
base={x['symbol']:x for x in json.load(open('audit84/audit-live53.json'))['audit']}
new={x['symbol']:x for x in json.load(open('audit85/audit-live250.json'))['audit']}
out=[];errs=[];counts=collections.Counter(); deviations=[]; replays=[]; statementDiff=[]; targetDiff=[]
def eq(x,y):
 return (x is None and y is None) or (x is not None and y is not None and math.isclose(x,y,rel_tol=1e-9,abs_tol=1e-8))
def cmp(sym,name,x,y):
 if not eq(x,y):errs.append([sym,name,x,y])
 else:counts[name]+=1
def pct(a,b):return a/b-1
# A valid weekly observation must be the actual market week end. The last
# print of a ticker with missing sessions cannot stand in for a Friday close.
days=collections.Counter(l.split(',')[0] for sym in new for l in open(f'eod250/{sym}.daily.csv') if l.startswith('20'))
week_end={}
for date in sorted(d for d in days if days[d]>=.75*len(new) and d<='2026-12-24'):
 d=dt.date.fromisoformat(date);week_end[d-dt.timedelta(days=d.weekday())]=date
for sym,x in new.items():
 old=base.get(sym)
 raw=list(csv.DictReader(open(f'eod250/{sym}.daily.csv')))
 splits={q['date']:math.prod([float(q['split'].split('/')[0]),1/float(q['split'].split('/')[1])]) for q in json.load(open(f'eod250/{sym}.splits.json')) if q['date']<='2026-12-24'}
 candles=[]
 for r in raw:
  if r['Date']>'2026-12-24':continue
  factor=math.prod(1/v for d,v in splits.items() if d>r['Date'])
  candles.append((r['Date'],float(r['Close'])*factor,float(r['High'])*factor,float(r['Low'])*factor,float(r['Volume'])))
 candles.sort();cl=[r[1] for r in candles]
 t=x['tech'];c=x['technicalContext']
 cmp(sym,'close',cl[-1],x['close'])
 if x.get('sentiPrice') is not None:counts['SentiSense close within half cent']+=1 if abs(x['close']-x['sentiPrice'])<=.00500001 else 0
 if x.get('sentiPrice') is not None and abs(x['close']-x['sentiPrice'])>.00500001:errs.append([sym,'SentiSense close',x['close'],x['sentiPrice']])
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
  cmp(sym,'Analyst displayed mean',band['target'],x['sentiTarget'])
  if x.get('sourceTarget') is not None and abs(x['sourceTarget']-x['sentiTarget'])<=.011:counts['EODHD target within cent']+=1
 if x.get('sourceTarget') and x.get('sentiTarget'):
  counts['EODHD and SentiSense target pair']+=1
  if abs(x['sourceTarget']/x['sentiTarget']-1)<=.05:counts['EODHD target within 5%']+=1
  if abs(x['sourceTarget']-x['sentiTarget'])>.011:targetDiff.append(sym)
 d=json.load(open(f'senti250/{sym}.json')).get('quarter',{}).get('data',{}); f=json.load(open(f'eod250/{sym}.fund.json')); stt=d.get('statements') or {}; end=((d.get('pe') or {}).get('trailing') or {}).get('periodEndDate')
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
from collections import defaultdict
def before(rows,f):
 ep=[i['eps'] for i in rows];last=ep[-1]
 if len(rows)>=6 and .5<=f/last<=2 and max(ep)/min(ep)>=2 and (f/st.median(ep)<.67 or f/st.median(ep)>1.5) and .5<=f/st.median(ep) and f<=2*max(ep):
  pairs=sorted((x['multiple'],1/(abs(math.log(f/x['eps']))+.2)**2) for x in rows)
  total=sum(w for _,w in pairs);acc=0
  for pe,w in pairs:
   acc+=w
   if acc>=total*.5:return pe*f
 return st.median(i['multiple'] for i in rows)*f
def after(rows,f):
 ep=[i['eps'] for i in rows[-8:]]; norm=min(1,max(0,(max(f/st.median(ep),st.median(ep)/f)-1.25)/.75))*.5
 w=[.5**(i/2) for i,x in enumerate(rows[::-1])];return math.exp(sum(w[i]*(math.log(x['multiple']*f)+norm*math.log(x['eps']/f)) for i,x in enumerate(rows[::-1]))/sum(w))
diagnostic=[]
def unchanged(rows,f):return rows[-1]['multiple']*f
for gap in (1,4):
 for original in (True,False):
  errors=defaultdict(list);companies=set()
  for sym,row in new.items():
   if (sym in base)!=original:continue
   z=row['multiples']
   for j in range(4+gap-1,len(z)):
    past=z[:j-gap+1];target=z[j]
    if target['priceDate']<'2026' or not all(65<=(dt.date.fromisoformat(y['period'])-dt.date.fromisoformat(x['period'])).days<=115 and y['priceDate']>x['priceDate'] for x,y in zip(z[j-gap:j],z[j-gap+1:j+1])):continue
    actual=target['multiple']*target['eps'];f=past[-1]['eps']
    companies.add(sym)
    for method in [before,after,unchanged]:
     pred=method(past,f); errors[method.__name__].append(100*abs(pred/actual-1))
  if errors:diagnostic.append(dict(quarters=gap,cohort='original' if original else 'expansion',tickers=len(companies),observations=len(errors['before']),medianAbsolutePercentageError={k:round(st.median(v),3) for k,v in errors.items()}))
report=dict(tickers=len(new),counts=counts,errors=errs,rawStatementGaps=statementDiff,targetDifferences=targetDiff,technicalNotes="Missing matched history is a valid null. Tolerances for paired vendor checks are half a cent for close and the larger of $1000 or 1% for comparable statements.",walkForward=diagnostic,limitations="Positive historical earnings windows in the available data only. 2026 post-report closes, previous trailing EPS carried forward. Earlier provider records can be revised. Overlapping windows and current universe. No archived forward forecast or investment result. Before uses the R84 historical heuristic, after uses R85. Unchanged holds the prior price.")
Path(__file__).with_name("audit.json").write_text(json.dumps(report,indent=2)+"\n")
print(len(new),counts,errs[:5],diagnostic)
assert not errs and len(new)==250
