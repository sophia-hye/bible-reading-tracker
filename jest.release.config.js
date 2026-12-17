/*
  출시 점검 전용 설정.

  평소 `npm test`에는 섞지 않는다 - 아직 채우지 못한 값(공개 URL 등)이 있는 동안에는
  반드시 빨갛고, 그러면 개발 중에 테스트가 늘 깨져 있게 된다. 빨간 것이 일상이 되면
  진짜 깨짐을 못 알아본다.

  쓰는 법: npm run release-check
*/
const base = require('./jest.config');

/** @type {import('ts-jest').JestConfigWithTsJest} */
module.exports = {
  ...base,
  testMatch: ['**/*.release-test.ts'],
};
