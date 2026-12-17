import React, { useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { CalendarBody } from "../../components/records/CalendarBody";
import { GridBody } from "../../components/records/GridBody";
import { useT } from "../../lib/i18n";

type RecordView = "calendar" | "grid";

/**
 * 기록 — "내가 얼마나 읽었나"에 답하는 한 자리.
 *
 * 달력과 66권 격자를 한 탭으로 합쳤다. 둘은 같은 질문에 답한다 — 하나는 날짜로,
 * 하나는 책으로. 따로 둘 때는 탭 다섯 칸 가운데 둘을 쓰면서도 "읽기"로 가는 길이
 * 홈의 단추 하나뿐이었다. 비운 칸은 성경 탭이 받는다(app/(tabs)/bible.tsx).
 *
 * 홈은 "오늘 뭘 읽지", 성경은 "지금 읽자", 여기는 "얼마나 읽었나"다.
 */
export default function RecordsScreen() {
  const t = useT();
  const [view, setView] = useState<RecordView>("calendar");

  return (
    <SafeAreaView style={styles.safe} edges={["top"]}>
      <View style={styles.head}>
        <Text style={styles.h1}>{t("tab.records")}</Text>
        <View style={styles.segment}>
          {(["calendar", "grid"] as const).map((key) => (
            <Pressable
              key={key}
              style={[styles.segmentBtn, view === key && styles.segmentBtnOn]}
              onPress={() => setView(key)}
              accessibilityRole="tab"
              accessibilityState={{ selected: view === key }}
            >
              <Text
                style={[
                  styles.segmentText,
                  view === key && styles.segmentTextOn,
                ]}
              >
                {t(
                  key === "calendar"
                    ? "records.viewCalendar"
                    : "records.viewGrid",
                )}
              </Text>
            </Pressable>
          ))}
        </View>
      </View>

      {view === "calendar" ? <CalendarBody /> : <GridBody />}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: "#FAF9F6" },
  head: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 20,
    paddingTop: 8,
    paddingBottom: 8,
    gap: 10,
  },
  h1: { fontSize: 24, fontWeight: "700", color: "#111" },
  segment: {
    flexDirection: "row",
    backgroundColor: "#EEECE6",
    borderRadius: 10,
    padding: 3,
  },
  segmentBtn: { paddingVertical: 7, paddingHorizontal: 14, borderRadius: 8 },
  segmentBtnOn: { backgroundColor: "#FFF" },
  segmentText: { fontSize: 13, fontWeight: "600", color: "#8A8780" },
  segmentTextOn: { color: "#111" },
});
