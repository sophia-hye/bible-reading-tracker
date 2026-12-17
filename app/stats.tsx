import { Ionicons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import React, { useMemo } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { NativeAdSlot } from "../components/NativeAdSlot";
import { labelFor } from "../lib/bibleText";
import { bookName, useLocale, useT } from "../lib/i18n";
import { usePremiumStore } from "../lib/store/premiumStore";
import { useReadingStore } from "../lib/store/readingStore";
import { BIBLE_BOOKS } from "../src/data/bibleData";
import { defaultMissionTarget, depthByChapter } from "../src/domain/cycle";
import { cyclesByBook, nextCycleProgress } from "../src/domain/cycleDepth";
import { allBookProgress, progressSummary } from "../src/domain/progress";
import {
  currentStreak,
  longestStreak,
  readDayCount,
} from "../src/domain/streak";
import { todayISO } from "../lib/today";

function StatRow({ label, value }: { label: string; value: string | number }) {
  return (
    <View style={styles.row}>
      <Text style={styles.label}>{label}</Text>
      <Text style={styles.value}>{value}</Text>
    </View>
  );
}

export default function StatsScreen() {
  const router = useRouter();
  const t = useT();
  const locale = useLocale();
  const { entries, cycle, completed, readDates, settings, version } =
    useReadingStore();
  const canBookCycles = usePremiumStore((s) => s.can("bookCycles"));
  const summary = progressSummary(entries, cycle);
  const streakNow = useMemo(
    () => currentStreak(readDates, todayISO()),
    [readDates],
  );
  const streakBest = useMemo(() => longestStreak(readDates), [readDates]);
  const dayCount = useMemo(() => readDayCount(readDates), [readDates]);
  const missionTarget =
    settings.missionTarget ?? defaultMissionTarget(completed + 1);

  // 회독은 장별 깊이에서 센다 — 범위를 바꿔도 같은 자료로 셀 수 있다(FR-58)
  const depth = useMemo(() => depthByChapter(entries), [entries]);
  const toward = useMemo(() => nextCycleProgress(depth, BIBLE_BOOKS), [depth]);
  // 권별은 프리미엄이라 잠겨 있으면 세지도 않는다
  const byBook = useMemo(() => {
    if (!canBookCycles) return [];
    const counts = cyclesByBook(depth, BIBLE_BOOKS);
    return (
      BIBLE_BOOKS.filter((b) => (counts.get(b.order) ?? 0) > 0)
        .map((b) => ({ book: b, cycles: counts.get(b.order) ?? 0 }))
        // 많이 읽은 권부터. 같으면 정경 순을 지킨다
        .sort((a, b) => b.cycles - a.cycles || a.book.order - b.book.order)
    );
  }, [depth, canBookCycles]);

  // 권마다 세면 읽은 기록 전체를 66번 훑는다. 한 번만 훑고 다 읽은 권을 센다.
  const completedBooks = useMemo(() => {
    let n = 0;
    for (const bp of allBookProgress(entries, cycle, BIBLE_BOOKS).values()) {
      if (bp.total > 0 && bp.read >= bp.total) n += 1;
    }
    return n;
  }, [entries, cycle]);

  return (
    <SafeAreaView style={styles.safe} edges={["top"]}>
      <View style={styles.header}>
        <Pressable onPress={() => router.back()} hitSlop={10}>
          <Ionicons name="chevron-back" size={26} color="#222" />
        </Pressable>
        <Text style={styles.title}>{t("stats.title")}</Text>
        <View style={{ width: 26 }} />
      </View>

      <ScrollView contentContainerStyle={styles.content}>
        <Text style={styles.sub}>
          {t("stats.basis", { version: labelFor(version), n: cycle })}
        </Text>

        <View style={styles.group}>
          <Text style={styles.groupTitle}>{t("stats.progress")}</Text>
          <StatRow
            label={t("stats.overall")}
            value={`${Math.round(summary.percent * 100)}%`}
          />
          <StatRow
            label={t("stats.readChapters")}
            value={`${summary.read} / ${summary.total}`}
          />
          <StatRow label={t("home.ot")} value={`${summary.otRead}`} />
          <StatRow label={t("home.nt")} value={`${summary.ntRead}`} />
          <StatRow
            label={t("stats.completedBooks")}
            value={`${completedBooks} / 66`}
          />
        </View>

        {/*
          꾸준함은 역본·회차와 무관하다 - 읽은 날은 하나뿐이기 때문이다. 그래서 위의
          '기준' 줄(stats.basis)에 매이지 않는 묶음으로 따로 둔다.
        */}
        <View style={styles.group}>
          <Text style={styles.groupTitle}>{t("stats.streakGroup")}</Text>
          <StatRow
            label={t("stats.currentStreak")}
            value={t("stats.days", { n: streakNow })}
          />
          <StatRow
            label={t("stats.longestStreak")}
            value={t("stats.days", { n: streakBest })}
          />
          <StatRow
            label={t("stats.readDays")}
            value={t("stats.days", { n: dayCount })}
          />
        </View>

        <View style={styles.group}>
          <Text style={styles.groupTitle}>{t("stats.cycleGroup")}</Text>
          {/* 기본 셈법은 성경 전체다 — 1,189장 중 가장 적게 읽은 장이 회독 수를 정한다 */}
          <StatRow
            label={t("stats.wholeCycles")}
            value={t("stats.wholeCyclesValue", { n: completed })}
          />
          <StatRow
            label={t("stats.towardNext", { n: toward.target })}
            value={`${toward.read} / ${toward.total}`}
          />
          <StatRow label={t("stats.currentCycle")} value={`${cycle}`} />
          <StatRow
            label={t("stats.nextMission")}
            value={
              missionTarget != null ? `${missionTarget}` : t("home.setGoal")
            }
          />
        </View>

        {/* 권별 회독 — 프리미엄(FR-58). 전체 회독은 위에 무료로 남는다 */}
        <View style={styles.group}>
          <Text style={styles.groupTitle}>{t("stats.bookCycles")}</Text>
          {!canBookCycles ? (
            <Pressable
              style={styles.lockedRow}
              onPress={() =>
                router.push({
                  pathname: "/premium",
                  params: { reason: "bookCycles" },
                })
              }
              accessibilityRole="button"
            >
              <Text style={styles.lockedText}>
                {t("stats.bookCyclesLocked")}
              </Text>
              <Ionicons name="lock-closed-outline" size={16} color="#B91C1C" />
            </Pressable>
          ) : byBook.length === 0 ? (
            <Text style={styles.emptyText}>{t("stats.bookCyclesNone")}</Text>
          ) : (
            <>
              <StatRow
                label={t("stats.bookCyclesCount", { n: byBook.length })}
                value={t("stats.wholeCyclesValue", { n: completed })}
              />
              {byBook.map(({ book, cycles }) => (
                <StatRow
                  key={book.order}
                  label={bookName(book, locale)}
                  value={t("stats.bookCycleValue", { n: cycles })}
                />
              ))}
            </>
          )}
        </View>

        {/* 무료 사용자에게만 — 통계 화면 하단 네이티브 광고 (FR-47) */}
        <NativeAdSlot placement="stats" />
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: "#FAF9F6" },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 16,
    paddingTop: 4,
  },
  title: { fontSize: 20, fontWeight: "700", color: "#111" },
  content: { padding: 20, paddingBottom: 40 },
  sub: { fontSize: 14, color: "#8A8780", marginTop: 2, marginBottom: 16 },
  group: {
    backgroundColor: "#FFF",
    borderRadius: 14,
    padding: 6,
    marginBottom: 16,
    borderWidth: 1,
    borderColor: "#EFEDE7",
  },
  groupTitle: {
    fontSize: 12,
    fontWeight: "700",
    color: "#8A8780",
    letterSpacing: 1,
    textTransform: "uppercase",
    padding: 12,
    paddingBottom: 6,
  },
  row: {
    flexDirection: "row",
    justifyContent: "space-between",
    paddingHorizontal: 12,
    paddingVertical: 12,
    borderTopWidth: 1,
    borderTopColor: "#F2F0EB",
  },
  label: { fontSize: 15, color: "#444" },
  value: { fontSize: 15, fontWeight: "600", color: "#111" },
  lockedRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 10,
    paddingHorizontal: 12,
    paddingVertical: 14,
    borderTopWidth: 1,
    borderTopColor: "#F2F0EB",
  },
  lockedText: { fontSize: 15, color: "#B91C1C", flex: 1 },
  emptyText: {
    fontSize: 14,
    color: "#8A8780",
    lineHeight: 21,
    padding: 12,
    paddingTop: 6,
  },
});
