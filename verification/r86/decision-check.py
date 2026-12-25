"""Run with the normalized private replay. Audits combined policy, independently of forecasts."""
from collections import Counter
from pathlib import Path
import json, math, os
here = Path(__file__).resolve().parent
records = Path(os.getenv('AURYN_AUDIT_DIR',here.parents[2]/'audit86'))
rows = json.loads((records/'audit-live250.json').read_text())['audit']
assert len(rows) == len(set(x['symbol'] for x in rows)) == 250
counts, reasons, checked = Counter(), Counter(), []
for x in rows:
    sym, p, d, a = x['symbol'], x['pace'], x['display'], x['atlas']
    current, allowed = p['level'], p['eligibleLevel']
    assert x['entry'] in {'Buy','Review','Wait','Watch','Avoid'} and x['reason'].strip()
    assert math.isfinite(x['close']) and x['close']>0
    case = d['values']
    assert all(math.isfinite(n) and n>0 for n in case) and case[0]<=case[1]<=case[2]
    if d['basis']=='atlas':
        assert case==a['cases'] and abs(x['close']-a['price'])<.005
    else:
        assert d['basis']=='analyst-band' and x['value']=='unassessed'
    if a['status']=='High sensitivity':
        assert x['value']=='unassessed',sym
    if x['entry']=='Buy':
        assert x['value']!='expensive' and allowed not in (0,None),sym
        if x['value']=='unassessed':
            assert allowed>=2 and 'Valuation unconfirmed' in x['reason'],sym
        reasons[x['value']]+=1
    counts[x['entry']]+=1
    checked.append(dict(ticker=sym,model=a['status'],display=d['basis'],value=x['value'],provisional=current,eligible=allowed,action=x['entry'],holder=x['holder'],reason=x['reason']))
out={'coverage':len(rows),'entries':counts,'buyByValuation':reasons,'rows':checked}
(here/'decision-check.json').write_text(json.dumps(out,indent=2)+'\n')
print(counts,reasons)
