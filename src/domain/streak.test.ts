import { currentStreak, longestStreak, readDayCount } from "./streak";

describe("currentStreak (지금 이어 온 날)", () => {
  it("읽은 날이 없으면 0", () => {
    expect(currentStreak([], "2026-12-17")).toBe(0);
  });

  it("오늘 읽었으면 1부터", () => {
    expect(currentStreak(["2026-12-17"], "2026-12-17")).toBe(1);
  });

  it("오늘부터 거꾸로 이어진 만큼 센다", () => {
    const dates = ["2026-12-15", "2026-12-16", "2026-12-17"];
    expect(currentStreak(dates, "2026-12-17")).toBe(3);
  });

  it("오늘 아직 안 읽었어도 어제까지 이어졌으면 끊지 않는다", () => {
    // 아침에 앱을 열었을 때 "0일"이 보이면 어제까지 쌓은 것이 사라진 줄 안다
    const dates = ["2026-12-15", "2026-12-16"];
    expect(currentStreak(dates, "2026-12-17")).toBe(2);
  });

  it("그제까지만 읽었으면 끊긴 것이다", () => {
    expect(currentStreak(["2026-12-15"], "2026-12-17")).toBe(0);
  });

  it("중간에 빠진 날 앞은 세지 않는다", () => {
    const dates = ["2026-12-10", "2026-12-11", "2026-12-16", "2026-12-17"];
    expect(currentStreak(dates, "2026-12-17")).toBe(2);
  });

  it("달을 넘어 이어진다", () => {
    expect(currentStreak(["2026-11-30", "2026-12-01"], "2026-12-01")).toBe(2);
  });

  it("해를 넘어 이어진다", () => {
    expect(currentStreak(["2026-12-31", "2027-01-01"], "2027-01-01")).toBe(2);
  });

  it("윤년 2월 29일을 건너뛰지 않는다", () => {
    const dates = ["2024-02-28", "2024-02-29", "2024-03-01"];
    expect(currentStreak(dates, "2024-03-01")).toBe(3);
  });

  it("같은 날이 여러 번 들어와도 하루로 센다", () => {
    expect(currentStreak(["2026-12-17", "2026-12-17"], "2026-12-17")).toBe(1);
  });
});

describe("longestStreak (가장 길게 이어 온 날)", () => {
  it("읽은 날이 없으면 0", () => {
    expect(longestStreak([])).toBe(0);
  });

  it("하루만 읽었으면 1", () => {
    expect(longestStreak(["2026-12-17"])).toBe(1);
  });

  it("이어진 날 수를 센다", () => {
    expect(longestStreak(["2026-12-15", "2026-12-16", "2026-12-17"])).toBe(3);
  });

  it("끊긴 구간 가운데 가장 긴 쪽", () => {
    const dates = [
      "2026-12-01",
      "2026-12-02",
      "2026-12-05",
      "2026-12-06",
      "2026-12-07",
      "2026-12-08",
      "2026-12-11",
    ];
    expect(longestStreak(dates)).toBe(4);
  });

  it("지나간 기록이므로 오늘이 언제인지와 무관하다", () => {
    // 올해 끊겼어도 작년에 40일을 이어 갔다면 그 40일은 그대로 남는다
    const dates = ["2025-01-01", "2025-01-02", "2025-01-03"];
    expect(longestStreak(dates)).toBe(3);
  });

  it("순서가 뒤섞여 들어와도 같은 값", () => {
    const dates = ["2026-12-17", "2026-12-15", "2026-12-16"];
    expect(longestStreak(dates)).toBe(3);
  });

  it("같은 날이 여러 번 들어와도 하루로 센다", () => {
    expect(longestStreak(["2026-12-16", "2026-12-16", "2026-12-17"])).toBe(2);
  });

  it("달과 해를 넘어 이어진다", () => {
    const dates = ["2026-12-30", "2026-12-31", "2027-01-01", "2027-01-02"];
    expect(longestStreak(dates)).toBe(4);
  });

  it("윤년 2월 29일을 건너뛰지 않는다", () => {
    expect(longestStreak(["2024-02-28", "2024-02-29", "2024-03-01"])).toBe(3);
  });

  it("평년 2월에는 3월 1일로 바로 이어진다", () => {
    expect(longestStreak(["2026-02-28", "2026-03-01"])).toBe(2);
  });

  it("받은 목록을 건드리지 않는다", () => {
    const dates = ["2026-12-17", "2026-12-15", "2026-12-16"];
    longestStreak(dates);
    expect(dates).toEqual(["2026-12-17", "2026-12-15", "2026-12-16"]);
  });

  it("지금 이어 온 날이 가장 길면 그 값과 같다", () => {
    const dates = ["2026-12-15", "2026-12-16", "2026-12-17"];
    expect(longestStreak(dates)).toBe(currentStreak(dates, "2026-12-17"));
  });

  it("최장은 현재보다 작아지지 않는다", () => {
    const dates = [
      "2026-12-01",
      "2026-12-02",
      "2026-12-03",
      "2026-12-16",
      "2026-12-17",
    ];
    expect(longestStreak(dates)).toBeGreaterThanOrEqual(
      currentStreak(dates, "2026-12-17"),
    );
  });
});

describe("readDayCount (읽은 날 수)", () => {
  it("읽은 날이 없으면 0", () => {
    expect(readDayCount([])).toBe(0);
  });

  it("같은 날이 여러 번 들어와도 하루로 센다", () => {
    expect(readDayCount(["2026-12-17", "2026-12-17", "2026-12-16"])).toBe(2);
  });

  it("떨어져 있어도 다 센다 - 이어졌는지는 묻지 않는다", () => {
    expect(readDayCount(["2026-01-01", "2026-06-15", "2026-12-17"])).toBe(3);
  });
});
