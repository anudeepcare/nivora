# Run from a private audit directory containing eod53/, senti53/, audit-live53-r82.json, and audit-live53.json.
import json,csv,math,statistics as st,collections,datetime as dt,os
from pathlib import Path
base={x['symbol']:x for x in json.load(open('audit-live53-r82.json'))['audit']}
new={x['symbol']:x for x in json.load(open('audit-live53.json'))['audit']}
out=[];errs=[];counts=collections.Counter(); deviations=[]; replays=[]; statementDiff=[]; targetDiff=[]
def eq(x,y):
 return (x is None and y is None) or (x is not None and y is not None and math.isclose(x,y,rel_tol=1e-9,abs_tol=1e-8))
def cmp(sym,name,x,y):
 if not eq(x,y):errs.append([sym,name,x,y])
 else:counts[name]+=1
def pct(a,b):return a/b-1
for sym,x in new.items():
 old=base[sym]
 raw=list(csv.DictReader(open(f'eod53/{sym}.daily.csv')))
 splits={q['date']:math.prod([float(q['split'].split('/')[0]),1/float(q['split'].split('/')[1])]) for q in json.load(open(f'eod53/{sym}.splits.json')) if q['date']<='2026-12-24'}
 candles=[]
 for r in raw:
  if r['Date']>'2026-12-24':continue
  factor=math.prod(1/v for d,v in splits.items() if d>r['Date'])
  candles.append((r['Date'],float(r['Close'])*factor,float(r['High'])*factor,float(r['Low'])*factor,float(r['Volume'])))
 candles.sort();cl=[r[1] for r in candles]
 t=x['tech'];c=x['technicalContext']
 cmp(sym,'close',cl[-1],x['close']);counts['SentiSense close within half cent']+=1 if abs(x['close']-x['sentiPrice'])<=.00500001 else 0
 if abs(x['close']-x['sentiPrice'])>.00500001:errs.append([sym,'SentiSense close',x['close'],x['sentiPrice']])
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
 weekly=list(weeks.items())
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
 d=json.load(open(f'senti53/{sym}.json'))['quarter']['data']; f=json.load(open(f'eod53/{sym}.fund.json')); stt=d['statements']; end=d.get('pe',{}).get('trailing',{}).get('periodEndDate')
 p=stt['periods'][0] if stt.get('periods') else {}; inc=p.get('income',{}); bal=p.get('balance',{}); cf=p.get('cashFlow',{})
 fin=f.get('Financials',{}); E=lambda k:fin.get(k,{}).get('quarterly',{}).get(end,{})
 if stt.get('currency',{}).get('code')=='USD' and end:
  for name,sv,z in [('Revenue',inc.get('revenue'),E('Income_Statement').get('totalRevenue')),('Net income',inc.get('netIncome'),E('Income_Statement').get('netIncome')),('Operating income',inc.get('operatingIncome'),E('Income_Statement').get('operatingIncome')),('Operating cash',cf.get('operatingCashFlow'),E('Cash_Flow').get('totalCashFromOperatingActivities')),('Total assets',bal.get('totalAssets'),E('Balance_Sheet').get('totalAssets'))]:
   if sv is not None and z is not None:
    z=float(z); counts[name+' comparable']+=1
    if abs(sv-z)<=max(1000,abs(sv)*.01):counts[name+' within 1%']+=1
    else:statementDiff.append(dict(ticker=sym,metric=name,sourceGapPercent=100*(z/sv-1) if sv else None))
 if isinstance(x.get('sourceEPS'),(int,float)) and isinstance(x.get('sentiEPS'),(int,float)):
  counts['EPS pair']+=1
  if abs(x['sourceEPS']-x['sentiEPS'])>max(.1,.05*abs(x['sentiEPS'])):deviations.append(sym)
 # Expanding window: realized EPS, not forecast archives. Same eligibility as R83.
 mult=x['multiples']
 for i in range(6,len(mult)):
  past=mult[:i];actual=mult[i];eps=[q['eps'] for q in past];f=actual['eps'];median=st.median(eps);last=eps[-1]
  plain=st.median(q['multiple'] for q in past);weighted=plain
  if max(eps)/min(eps)>=2 and (f/median<.67 or f/median>1.5) and .5<=f/median and f<=2*max(eps) and .5<=f/last<=2:
   pairs=sorted((q['multiple'],1/(abs(math.log(f/q['eps']))+.2)**2) for q in past)
   total=sum(w for _,w in pairs);acc=0
   for pe,w in pairs:
    acc+=w
    if acc>=total*.5:weighted=pe;break
   replays.append((sym,abs(math.log(plain/actual['multiple'])),abs(math.log(weighted/actual['multiple']))))
 out.append(dict(ticker=sym,settledClose=x['close'],priorAtlasBase=old['atlas']['cases'][1] if old['atlas']['cases'] else None,atlasBear=v[0] if v else None,atlasBase=v[1] if v else None,atlasBull=v[2] if v else None,atlasStatus=x['atlas']['status'],displayBasis=x['display']['basis'],pace=a['level'],eligible=a['eligibleLevel'],priorEntry=old['entry'],entry=x['entry'],reason=x['reason'],epsDifference=sym in deviations,analystMean=x.get("sentiTarget"),sma50=t["ma50"],sma200=t["ma200"],rsi=t["rsi"],wma50=c["wma50Week"],wma200=c["wma200Week"],atlasMethod=x["atlas"]["primaryMethod"]))
print('counts',counts,'errors',errs,'EPS',deviations)
print('regime folds',len(replays),len(set(s for s,*_ in replays)), 'median',st.median(x[1] for x in replays),st.median(x[2] for x in replays),'mean',st.mean(x[1] for x in replays),st.mean(x[2] for x in replays))
print('entry',collections.Counter(x['entry'] for x in out),'display',collections.Counter(x['displayBasis'] for x in out))
Path('.').mkdir(exist_ok=True)
json.dump(dict(counts=counts,errors=errs,epsDifferences=deviations,statementDifferences=statementDiff,targetDifferences=targetDiff,regimeStudy=dict(folds=len(replays),stocks=len(set(s for s,*_ in replays)),medianAbsoluteLogPriceErrorBefore=st.median(x[1] for x in replays),medianAbsoluteLogPriceErrorAfter=st.median(x[2] for x in replays),meanAbsoluteLogPriceErrorBefore=st.mean(x[1] for x in replays),meanAbsoluteLogPriceErrorAfter=st.mean(x[2] for x in replays)),rows=out),open('./audit.json','w'),indent=2)
