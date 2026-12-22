"""Check the actual named sRGB colors in both appearances, without the Apple SDK."""
import re
from pathlib import Path

root = Path(__file__).resolve().parent.parent / 'Auryn'
paint = (root / "Design.swift").read_text()

def rgb(code):
    return tuple(int(code[i:i+2], 16)/255 for i in (0, 2, 4))

def light(c):
    components = [x/12.92 if x <= .04045 else ((x + .055) / 1.055) ** 2.4 for x in c]
    return sum(x*y for x,y in zip(components, (.2126,.7152,.0722)))

def contrast(a,b):
    x,y = sorted((light(a),light(b)))
    return (y + .05)/(x + .05)

tints = {k:(rgb(a),rgb(b)) for k,a,b in re.findall(r'static let (\w+) = adaptive\(0x(\w{6}), 0x(\w{6})',paint)}
def colors(text):
    return [tuple(float(x) for x in group) for group in
        re.findall(r'Color\(red: ([\d.]+), green: ([\d.]+), blue: ([\d.]+)\)',text)]

def check(label,pairs):
    ratios=[contrast(a,b) for a,b in pairs]
    print(label, len(ratios), "pairs, minimum",round(min(ratios),2))
    assert min(ratios) >= 4.5, (label, min(ratios))

for i, label in enumerate(['Light','Dark']):
    check(label,[(tints[color][i],tints[surface][i]) for color in
        ['ink','muted','green','violet','loss','amber','blue','coral']
        for surface in ('canvas','paper','soft')] + [((1,1,1),tints['button'][i])])
levels = (root/'PaceStudio.swift').read_text().split('private enum PacePalette {',1)[1].split('\n}',1)[0]
palette = [(rgb(a),rgb(b)) for a,b in re.findall(r'Paint.adaptive\(0x(\w{6}), 0x(\w{6})',levels)]
assert len(palette) == 10
check("Pace levels",[(palette[n][i],palette[n+5][i]) for n in range(5) for i in (0,1)])
buttons=colors(paint.split('static let action = ',1)[1].split('\n',1)[0])
assert len(buttons)==2
check('Button endpoints', [((1,1,1),x) for x in buttons])
field=paint.split('struct PrismField: View',1)[1].split('struct PrismPanel',1)[0]
surfaces=[(rgb(a),rgb(b)) for a,b in re.findall(r'Paint.adaptive\(0x(\w{6}), 0x(\w{6})',field)]
assert len(surfaces)==3

def mix(a, b, fraction):
    return tuple(start + (end-start)*fraction for start, end in zip(a, b))

# Sample both the lateral hue transition and the vertical return to the
# parent surface. Include the flat fallback for increased contrast.
strong = {name:(rgb(day), rgb(night)) for name,day,night in
          re.findall(r'static let (\w+) = adaptive\(.*?highContrast: \(0x(\w{6}), 0x(\w{6})',paint)}
assert 'ink' in strong and 'muted' in strong
accents = ['ink','muted','green','violet','loss','amber','blue','coral']
for i, label in enumerate(['Light','Dark']):
    paper = tints['paper'][i]
    samples = [mix(mix(left[i],right[i],x/16),paper,y/16)
               for left,right in zip(surfaces,surfaces[1:])
               for x in range(17) for y in range(17)]
    check(label + ' lead panel gradient', [(tints[color][i],b)
          for color in accents for b in samples])
    check(label + ' high contrast panel', [(strong.get(color,tints[color])[i],paper)
          for color in accents])

# Include the light stroke over each dark dashboard surface.
for name, stops in re.findall(r'case \.(\w+): values = \[(.*?)\]', paint):
    for tone in ('ink', 'muted', 'green', 'loss', 'amber'):
        check(name+' '+tone, [(tints[tone][1],mix(rgb(c),tints['ink'][1],0.065)) for c in re.findall('0x([A-F0-9]{6})', stops)])
