"""Independent daily studies from EODHD export prices, using Python standard library.
Arguments are technicals.mjs output, report file, and one or more EODHD export folders.
"""
import json,math,csv,datetime,sys
from collections import Counter
from statistics import fmean,pstdev
from pathlib import Path
assert __debug__
src,dest,*roots=sys.argv[1:]
data=json.loads(Path(src).read_text())
def averages(x,n,k):
 if len(x)<n:return []
 seq=[fmean(x[:n])]
 for a in x[n:]:seq.append(k*a+(1-k)*seq[-1])
 return seq
def last(x):return x[-1] if x else None
def ema(x,n):return averages(x,n,2/(n+1))
def wild(x):return averages(x,14,1/14)
tested=Counter();missing=Counter();errors=[];delta={}
def compare(key,v):
 y=published[key]
 if v is None or y is None:
  if v==y:missing[key]+=1
  else:errors.append([s,key,v,y])
 elif not math.isclose(v,y,rel_tol=1e-9,abs_tol=1e-8):errors.append([s,key,v,y])
 else:
  tested[key]+=1
  delta[key]=max(delta.get(key,0),abs(v-y))
for s,published in data.items():
 root,=[Path(root) for root in roots if (Path(root)/(s+'.daily.csv')).exists()]
 splits=json.loads((root/(s+'.splits.json')).read_text())
 factors=[(a['date'],float(a['split'].split('/')[1])/float(a['split'].split('/')[0])) for a in splits if a['date']<='2026-12-24']
 with (root/(s+'.daily.csv')).open() as ff:
  bars=sorted((row['Date'],*[float(row[f])*math.prod(z for d,z in factors if d>row['Date']) for f in ('High','Low','Close')],float(row['Volume'])) for row in csv.DictReader(ff) if row['Date']<='2026-12-24')
 dates,hi,lo,c,v=map(list,zip(*bars))
 macd=[u-w for u,w in zip(ema(c,12)[14:],ema(c,26))]
 signal=last(ema(macd,9))
 compare('ema20',last(ema(c,20)));compare('macd',last(macd));compare('signal',signal)
 compare('macdHistogram',None if signal is None else macd[-1]-signal)
 for name,k in [('lower',-2),('upper',2)]:compare(name,fmean(c[-20:])+k*pstdev(c[-20:]) if len(c)>=20 else None)
 tr=[];pos=[];neg=[]
 for i in range(1,len(c)):
  tr.append(max(hi[i],c[i-1])-min(lo[i],c[i-1]))
  u=hi[i]-hi[i-1];d=lo[i-1]-lo[i]
  pos.append(u if u>max(0,d) else 0)
  neg.append(d if d>max(0,u) else 0)
 atr=wild(tr);plus=wild(pos);minus=wild(neg)
 compare('atr',last(atr));compare('atrPct',100*atr[-1]/c[-1] if atr else None)
 for name,a in [('plusDI',plus),('minusDI',minus)]:compare(name,100*a[-1]/atr[-1] if atr and atr[-1] else 0 if atr else None)
 dx=[100*abs(a-b)/(a+b) if a+b else 0 for a,b in zip(plus,minus)]
 compare('adx',last(wild(dx)))
 stoch=[]
 for i in range(max(14,len(c)-2),len(c)+1):
  l=min(lo[i-14:i]);h=max(hi[i-14:i]);stoch.append(100*(c[i-1]-l)/(h-l) if h!=l else None)
 compare('k',last(stoch));compare('d',fmean(stoch) if len(stoch)==3 and None not in stoch else None)
 compare('roc',100*(c[-1]/c[-21]-1) if len(c)>=21 else None)
 compare('relativeVolume',v[-1]/fmean(v[-21:-1]) if len(v)>=21 and min(v[-21:])>0 else None)
 start=(datetime.date.fromisoformat(dates[-1])-datetime.timedelta(weeks=52)).isoformat()
 compare('drawdown',100*(c[-1]/max(p for day,p in zip(dates,c) if day>=start)-1))
assert len(data)==664
report=dict(symbols=len(data),numericPairs=tested,unavailablePairs=missing,maxAbsoluteDifference=delta,errors=errors)
Path(dest).write_text(json.dumps(report,indent=2)+'\n')
print(len(data),sum(tested.values()),'values,',sum(missing.values()),'unavailable pairs,',len(errors),'errors',errors[:3])
assert not errors and sum(tested.values())+sum(missing.values())==16*len(data)
