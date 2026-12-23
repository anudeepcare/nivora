#!/bin/bash
set -eu
cd "$(dirname "$0")"
python3 - <<'PY'
from pathlib import Path
import re, shutil,sys
root=Path.cwd()
ios=(root/'Auryn.xcodeproj').is_dir()
dest=root.parent/('AURYN-QA-iOS' if ios else 'AURYN-QA-Web')
def ask(label):
    print(label,flush=True)
    with open('/dev/tty') as tty: return tty.readline().strip()
def check(ok):
    if not ok: sys.exit("Stopped. Check QA identity and use a clean original release folder.")
live='www.auryninvest.com'
ref='culqkfmyqfpcuklonnog'
check(not dest.exists() and root!=dest)
host=ask('Enter your separate QA hostname only, without https or paths').lower()
check(re.fullmatch(r'(?=.{4,253}$)(?:[a-z0-9][a-z0-9-]{0,61}[a-z0-9]?\.)+[a-z]{2,24}',host) and host not in (live,'auryninvest.com','getauryn.vercel.app','staging.auryninvest.com'))
changes={}
if ios:
    project=ask('Enter the isolated 20-character Supabase project reference')
    key=ask('Enter its public sb_publishable_ key only')
    check(re.fullmatch('[a-z0-9]{20}',project) and project!=ref and re.fullmatch('sb_publishable_[A-Za-z0-9_-]{16,}',key))
    config='Auryn/Build/Production.xcconfig'
    code='Auryn/Workspace.swift'
    src=Path(code).read_text()
    cfg=Path(config).read_text()
    check(src.count(live)==1 and src.count(ref)==3 and live in cfg and ref in cfg and key not in cfg)
    changes[code]=src.replace(live,host).replace(ref,project)
    changes[config]=re.sub('AURYN_PUBLISHABLE_KEY = .*','AURYN_PUBLISHABLE_KEY = '+key,cfg.replace(live,host).replace(ref,project)).replace('AURYN_DISPLAY_NAME = AURYN','AURYN_DISPLAY_NAME = AURYN QA')
else:
    for file in ('supabase/migrations/202612200002_alerts_schedule.sql','lib/alert-delivery.ts'):
        s=Path(file).read_text()
        check(live in s)
        changes[file]=s.replace(live,host)
def skip(directory,names):
    return [n for n in names if n in {'.git','.vercel','.next','node_modules','DerivedData','.build','xcuserdata','Prepare-QA.command'} or n.startswith('.env') and n!='.env.example' or n.endswith(('.p8','.p12','.pem','.tsbuildinfo')) or (Path(directory)/n).is_symlink()]
shutil.copytree(root,dest,ignore=skip)
for file,content in changes.items(): (dest/file).write_text(content)
print("Prepared local QA copy",dest)
print("Nothing deployed. Use a clean test device and isolated QA environment only. Never submit this copy.")
PY
