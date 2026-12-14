"""한장한절 앱 아이콘 — 트래커의 점 매트릭스에서 가져온 모양.

점 지름이 장 길이에 따라 달라지는 DotMatrix의 문법을 그대로 쓴다(지름 10·14·18,
읽은 점 #111111, 미독 점은 #CBC9C4 테두리만). 지름은 무작위가 아니라 아래 표로
고정한다 - 다시 뽑아도 같은 그림이 나와야 상표로 쓸 수 있다.
"""
import subprocess, sys
from pathlib import Path

OUT = Path(sys.argv[1])
PITCH_N, PAD = 5, 96
SIZE = [[.50,.66,0,.58,.44],
        [.62,0,0,0,.52],
        [.46,.58,0,.66,.50],
        [.60,.48,0,.54,.64],
        [.52,.64,0,.46,.58]]
CROSS = {(0,2):.78,(1,1):.74,(1,2):.90,(1,3):.80,(2,2):.76,(3,2):.86,(4,2):.80}
UNREAD = {(0,0),(2,0),(3,4),(4,4),(0,4)}

def svg(bg, read, unread, cross, pad=PAD):
    pitch = (1024-2*pad)/PITCH_N
    body = ['<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024" viewBox="0 0 1024 1024">']
    if bg:
        body.append(f'  <rect width="1024" height="1024" fill="{bg}"/>')
    for r in range(PITCH_N):
        for c in range(PITCH_N):
            cx, cy = pad+pitch*(c+.5), pad+pitch*(r+.5)
            if (r, c) in CROSS:
                body.append(f'  <circle cx="{cx:.1f}" cy="{cy:.1f}" r="{pitch*CROSS[(r,c)]/2:.1f}" fill="{cross}"/>')
            elif (r, c) in UNREAD:
                body.append(f'  <circle cx="{cx:.1f}" cy="{cy:.1f}" r="{pitch*SIZE[r][c]/2-7:.1f}" fill="none" stroke="{unread}" stroke-width="14"/>')
            else:
                body.append(f'  <circle cx="{cx:.1f}" cy="{cy:.1f}" r="{pitch*SIZE[r][c]/2:.1f}" fill="{read}"/>')
    body.append('</svg>')
    return '\n'.join(body)+'\n'

# 안드로이드 적응형은 바깥 34%가 잘릴 수 있다 - 여백을 키워 안쪽 원에 넣는다
VARIANTS = {
    'icon':            dict(bg='#FAF9F6', read='#111111', unread='#CBC9C4', cross='#B91C1C'),
    'icon-dark':       dict(bg='#1A1A1A', read='#F2F0EB', unread='#4A4741', cross='#DC4040'),
    'icon-tinted':     dict(bg='#1A1A1A', read='#D8D8D8', unread='#5A5A5A', cross='#FFFFFF'),
    'adaptive-icon':   dict(bg=None,      read='#111111', unread='#CBC9C4', cross='#B91C1C', pad=270),
    'monochrome-icon': dict(bg=None,      read='#FFFFFF', unread='#FFFFFF', cross='#FFFFFF', pad=270),
}
for name, kw in VARIANTS.items():
    src = OUT / f'{name}.svg'
    src.write_text(svg(**kw), encoding='utf-8')
    subprocess.run(['rsvg-convert','-w','1024','-h','1024',str(src),'-o',str(OUT/f'{name}.png')], check=True)
    src.unlink()
# 파비콘
subprocess.run(['rsvg-convert','-w','48','-h','48','-o',str(OUT/'favicon.png'),'-'],
               input=svg(**VARIANTS['icon']).encode(), check=True)
print('만든 파일:', ', '.join(sorted(p.name for p in OUT.glob('*.png'))))
