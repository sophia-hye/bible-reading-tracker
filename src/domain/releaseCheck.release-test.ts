import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { releaseBlockers } from './releaseCheck';

/*
  저장소에 적혀 있어야 할 값이 다 찼는지 본다. `npm run release-check`로만 돈다.

  사람이 해야 하는 일(법률 검토, 서류, 상표, 스토어 설문)은 여기서 가리지 못한다 -
  방침 문서 끝의 "게시 전 확인 목록"을 함께 보아야 한다.
*/

const ROOT = join(__dirname, '..', '..');

describe('출시 점검 — 저장소 쪽 준비', () => {
  it('막는 것이 남아 있지 않다', () => {
    const app = JSON.parse(readFileSync(join(ROOT, 'app.json'), 'utf8')) as {
      expo?: { extra?: unknown };
    };
    const policyText = readFileSync(join(ROOT, 'docs', 'legal', 'privacy-policy.md'), 'utf8');

    const blockers = releaseBlockers({ extra: app.expo?.extra, policyText });
    expect(blockers.map((b) => `${b.where} — ${b.what}`)).toEqual([]);
  });
});
