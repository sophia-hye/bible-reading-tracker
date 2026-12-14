"""한장한절 앱 아이콘을 다시 만든다.  사용법: python3 scripts/make-icons.py assets

모양은 새로 지어내지 않고 트래커에서 가져왔다. components/DotMatrix.tsx는 장 길이에
따라 점 지름을 10·14·18로 바꾸고, 읽은 점은 #111111로 채우고, 안 읽은 점은 #CBC9C4
테두리만 남긴다. 아이콘도 같은 문법이다 - 지름 세 단계를 5x5에 흩고, 가운데 일곱 자리를
십자가로 삼아 붉게 칠한다.

십자가는 크기가 아니라 **색으로만** 드러난다. 붉은 점에만 큰 지름을 몰아주면 불규칙이
아니라 강조가 되어, 트래커에서 가져온 결이 사라진다.

아래 표는 무작위로 뽑은 한 벌을 그대로 박아 둔 것이다(seed 1). 다시 뽑지 않는 이유는
상표 때문이다 - 실행할 때마다 그림이 달라지면 도형 상표로 쓸 수 없다. 모양을 바꾸고
싶으면 이 표를 고친다.
"""
import subprocess
import sys
from pathlib import Path

GRID = 5
PAD = 96
# 안드로이드 적응형은 바깥 34%가 잘릴 수 있어 여백을 따로 둔다
PAD_SAFE = 270

SIZE = [
    [0.46, 0.78, 0.46, 0.62, 0.46],
    [0.62, 0.62, 0.62, 0.78, 0.62],
    [0.46, 0.46, 0.62, 0.46, 0.62],
    [0.62, 0.78, 0.46, 0.78, 0.62],
    [0.62, 0.78, 0.46, 0.78, 0.46],
]
CROSS = {(0, 2), (1, 1), (1, 2), (1, 3), (2, 2), (3, 2), (4, 2)}
UNREAD = {(0, 0), (3, 0), (4, 1), (4, 3)}

VARIANTS = {
    # 파일 이름        배경        읽은 점      미독 테두리   십자가       여백
    'icon':            ('#FAF9F6', '#111111', '#CBC9C4', '#B91C1C', PAD),
    'icon-dark':       ('#1A1A1A', '#F2F0EB', '#4A4741', '#DC4040', PAD),
    'icon-tinted':     ('#1A1A1A', '#D8D8D8', '#5A5A5A', '#FFFFFF', PAD),
    'adaptive-icon':   (None,      '#111111', '#CBC9C4', '#B91C1C', PAD_SAFE),
    'monochrome-icon': (None,      '#FFFFFF', '#FFFFFF', '#FFFFFF', PAD_SAFE),
    # 스플래시는 아이콘의 둥근 네모 없이 마크만 놓는다 - 바탕은 플러그인이 칠한다
    'splash-icon':     (None,      '#111111', '#CBC9C4', '#B91C1C', 0),
}


def svg(bg: str | None, read: str, unread: str, cross: str, pad: int) -> str:
    pitch = (1024 - 2 * pad) / GRID
    out = ['<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024" viewBox="0 0 1024 1024">']
    if bg:
        out.append(f'  <rect width="1024" height="1024" fill="{bg}"/>')
    for row in range(GRID):
        for col in range(GRID):
            cx = pad + pitch * (col + 0.5)
            cy = pad + pitch * (row + 0.5)
            r = pitch * SIZE[row][col] / 2
            if (row, col) in CROSS:
                out.append(f'  <circle cx="{cx:.1f}" cy="{cy:.1f}" r="{r:.1f}" fill="{cross}"/>')
            elif (row, col) in UNREAD:
                out.append(
                    f'  <circle cx="{cx:.1f}" cy="{cy:.1f}" r="{max(r - 7, 10):.1f}" '
                    f'fill="none" stroke="{unread}" stroke-width="14"/>'
                )
            else:
                out.append(f'  <circle cx="{cx:.1f}" cy="{cy:.1f}" r="{r:.1f}" fill="{read}"/>')
    out.append('</svg>')
    return '\n'.join(out) + '\n'


def render(markup: str, size: int, target: Path) -> None:
    subprocess.run(
        ['rsvg-convert', '-w', str(size), '-h', str(size), '-o', str(target), '-'],
        input=markup.encode(), check=True,
    )


def main() -> None:
    out = Path(sys.argv[1] if len(sys.argv) > 1 else 'assets')
    out.mkdir(parents=True, exist_ok=True)
    for name, args in VARIANTS.items():
        render(svg(*args), 1024, out / f'{name}.png')
    render(svg(*VARIANTS['icon']), 48, out / 'favicon.png')
    print('만든 파일:', ', '.join(sorted(p.name for p in out.glob('*.png'))))


if __name__ == '__main__':
    main()
