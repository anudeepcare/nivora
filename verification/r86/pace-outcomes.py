"""Short-window follow-through, kept separate from the entry engine and any calibration."""
from pathlib import Path
from datetime import datetime,date
from statistics import median
from collections import defaultdict
import json,runpy,os
here=Path(__file__).resolve().parent
eod=Path(os.environ.get('EODHD_EXPORT_DIR',here.parents[2]/'eod250'))
mod=runpy.run_path(str(here/'pace-check.py'))
by=defaultdict(list)
now=datetime.fromisoformat("2026-12-25T01:15:00+00:00")
cut=date(2026,11,30)
rows=[]
for row in json.loads((here/'pace-check.json').read_text())['rows']:
    symbol=row['ticker']
    dates,_=mod['read_source'](eod,symbol,now,{})
    past=[bar for bar in dates if bar[0]<=cut]
    view,_=mod['readings'](past,now)
    signal=view.get('closed')
    if signal is None or signal[0]!=cut:
        rows.append(dict(ticker=symbol,zone=None))
        continue
    assert past[-1][0]==cut and dates[-1][0]==date(2026,12,24)
    # The same adjustment basis is used on both sides of any split. No dividends.
    change=100*(dates[-1][1][3]/past[-1][1][3]-1)
    by['P'+str(signal[1])].append(change)
    by['all'].append(change)
    rows.append(dict(ticker=symbol,zone=signal[1],changePct=round(change,4)))
summary={k:dict(tickers=len(v),positive=sum(x>0 for x in v),medianPct=round(median(v),3)) for k,v in sorted(by.items())}
assert len(rows)==250
output=dict(description="One completed month end after the frozen classifier became available. Observed split-only closing price changes Nov 30 to Dec 24, 2026. Membership fixed to this audit universe. All signals use input observations through Nov 30 only. This measures one short interval for technical zones, excludes unavailable zones, and omits trading costs and dividends. It is neither a portfolio return nor a validation of Buy actions or future forecast accuracy.",summary=summary,rows=rows)
print(summary)
(here/'pace-outcomes.json').write_text(json.dumps(output,indent=2)+'\n')
