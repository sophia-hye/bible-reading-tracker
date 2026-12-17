import { Ionicons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import React, { useCallback, useMemo, useState } from "react";
import {
  ActivityIndicator,
  FlatList,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { HIGHLIGHT_FILL } from "../components/HighlightPicker";
import { PremiumGate } from "../components/PremiumGate";
import { loadChapterText, type Translation } from "../lib/bibleText";
import { getDriver } from "../lib/db/database";
import { bookName, useLocale, useT } from "../lib/i18n";
import { usePremiumStore } from "../lib/store/premiumStore";
import { useReadingStore } from "../lib/store/readingStore";
import { BIBLE_BOOKS } from "../src/data/bibleData";
import {
  listChapterNotes,
  listVerseHighlights,
  WHOLE_CHAPTER,
} from "../src/db/noteRepo";
import { mergeMarks, type Mark } from "../src/domain/marks";
import { noteExcerpt } from "../src/domain/note";

/** 목록에 보여 줄 미리보기 길이 — 한 줄에 들어가는 만큼 */
const EXCERPT = 80;

/**
 * 본문에 남겨 둔 것들 — 메모와 하이라이트 (FR-22).
 *
 * 적어 두고 색칠만 할 수 있고 다시 찾을 수 없으면 쓸모가 없다. 장을 하나하나 넘겨 가며
 * 찾게 만들지 않는다. 누르면 그 장의 그 절로 간다.
 *
 * 날짜가 아니라 성경 차례로 늘어놓는 까닭은 src/domain/marks.ts에 적어 두었다.
 */
export default function NotesScreen() {
  const router = useRouter();
  const t = useT();
  const locale = useLocale();
  const userId = useReadingStore((s) => s.userId);
  const version = useReadingStore((s) => s.version);
  const premiumReady = usePremiumStore((s) => s.ready);
  const canNotes = usePremiumStore((s) => s.can("notes"));

  const { marks, noteCount, highlightCount } = useMemo(() => {
    const driver = getDriver();
    const notes = listChapterNotes(driver, userId);
    const highlights = listVerseHighlights(driver, userId);
    return {
      marks: mergeMarks(notes, highlights),
      noteCount: notes.length,
      highlightCount: highlights.length,
    };
  }, [userId]);

  const byOrder = useMemo(
    () => new Map(BIBLE_BOOKS.map((b) => [b.order, b])),
    [],
  );

  const open = useCallback(
    (mark: Mark) => {
      router.push({
        pathname: "/reader/[order]/[chapter]",
        params: {
          order: String(mark.bookOrder),
          chapter: String(mark.chapter),
          // 장 전체 메모는 가리키는 절이 없다
          ...(mark.verse === WHOLE_CHAPTER
            ? {}
            : { verse: String(mark.verse) }),
        },
      });
    },
    [router],
  );

  const whereLabel = useCallback(
    (mark: Mark) => {
      const book = byOrder.get(mark.bookOrder);
      const name =
        book === undefined ? `${mark.bookOrder}` : bookName(book, locale);
      const ch = locale === "en" ? `${mark.chapter}` : `${mark.chapter}장`;
      if (mark.verse === WHOLE_CHAPTER) return `${name} ${ch}`;
      return locale === "en"
        ? `${name} ${ch}:${mark.verse}`
        : `${name} ${ch} ${mark.verse}절`;
    },
    [byOrder, locale],
  );

  const header = (
    <View style={styles.header}>
      <Pressable
        onPress={() => router.back()}
        hitSlop={10}
        accessibilityRole="button"
      >
        <Ionicons name="chevron-back" size={26} color="#222" />
      </Pressable>
      <Text style={styles.headTitle}>{t("notes.title")}</Text>
      <View style={{ width: 26 }} />
    </View>
  );

  if (!premiumReady || !canNotes) {
    return (
      <SafeAreaView style={styles.safe} edges={["top"]}>
        {header}
        {premiumReady ? (
          <PremiumGate reason="notes" onDismiss={() => router.back()} />
        ) : (
          <ActivityIndicator style={styles.wait} color="#B91C1C" />
        )}
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.safe} edges={["top"]}>
      {header}
      {marks.length === 0 ? (
        <Text style={styles.empty}>{t("notes.empty")}</Text>
      ) : (
        <FlatList
          data={marks}
          keyExtractor={(m) =>
            `${m.kind}-${m.bookOrder}-${m.chapter}-${m.verse}`
          }
          contentContainerStyle={styles.content}
          ListHeaderComponent={
            <Text style={styles.count}>
              {t("notes.count", { n: noteCount })} ·{" "}
              {t("notes.highlightCount", { n: highlightCount })}
            </Text>
          }
          renderItem={({ item }) => (
            <Pressable
              style={styles.card}
              onPress={() => open(item)}
              accessibilityRole="button"
            >
              <View style={styles.cardHead}>
                {item.kind === "highlight" && (
                  <View
                    style={[
                      styles.swatch,
                      { backgroundColor: HIGHLIGHT_FILL[item.color] },
                    ]}
                  />
                )}
                <Text style={styles.where}>{whereLabel(item)}</Text>
              </View>
              {item.kind === "note" ? (
                <Text style={styles.body}>
                  {noteExcerpt(item.body, EXCERPT)}
                </Text>
              ) : (
                <HighlightedVerse
                  version={version}
                  bookOrder={item.bookOrder}
                  chapter={item.chapter}
                  verse={item.verse}
                />
              )}
            </Pressable>
          )}
        />
      )}
    </SafeAreaView>
  );
}

/**
 * 색칠해 둔 절의 본문.
 *
 * 자리만 적으면("창세기 1장 3절") 무엇을 색칠했는지 알 수 없어 다시 찾는 보람이 없다.
 * 하이라이트에는 본문이 저장되지 않으므로 지금 읽는 역본에서 가져온다 - 역본을 바꾸면
 * 같은 자리의 다른 번역이 보인다. 하이라이트는 역본과 무관하게 자리에 붙기 때문이다.
 *
 * 목록이 보이는 만큼만 불러온다(FlatList가 창 단위로 그린다). 본문을 못 읽으면 자리만
 * 보여 주고 넘어간다 - 목록 전체가 깨지는 쪽이 훨씬 나쁘다.
 */
function HighlightedVerse({
  version,
  bookOrder,
  chapter,
  verse,
}: {
  readonly version: Translation;
  readonly bookOrder: number;
  readonly chapter: number;
  readonly verse: number;
}) {
  const [text] = useState<string | null>(() => {
    try {
      return (
        loadChapterText(version, bookOrder, chapter).find(
          (v) => v.verse === verse,
        )?.text ?? null
      );
    } catch (error) {
      console.warn(
        `하이라이트 본문을 읽지 못했습니다: ${version} ${bookOrder}:${chapter}:${verse}`,
        error,
      );
      return null;
    }
  });

  if (text === null) return null;
  return (
    <Text style={styles.body} numberOfLines={3}>
      {text}
    </Text>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: "#FAF9F6" },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 16,
    paddingVertical: 10,
  },
  headTitle: { fontSize: 17, fontWeight: "700", color: "#111" },
  wait: { marginTop: 40 },
  content: { paddingHorizontal: 20, paddingBottom: 40 },
  empty: {
    marginTop: 40,
    textAlign: "center",
    fontSize: 14,
    color: "#8A8780",
    lineHeight: 21,
    paddingHorizontal: 20,
  },
  count: { fontSize: 12, color: "#A8A59E", marginBottom: 10 },
  card: {
    backgroundColor: "#FFFFFF",
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "#E7E4DC",
    padding: 14,
    marginBottom: 10,
  },
  cardHead: { flexDirection: "row", alignItems: "center", gap: 8 },
  swatch: { width: 12, height: 12, borderRadius: 3 },
  where: { fontSize: 13, fontWeight: "700", color: "#B91C1C" },
  body: { fontSize: 14, color: "#333", marginTop: 6, lineHeight: 21 },
});
