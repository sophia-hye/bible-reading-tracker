import React from 'react';
import { StyleSheet, View } from 'react-native';
import { useStyles, type Colors } from '../lib/theme';

export function BookProgressBar({ percent }: { percent: number }) {
  const styles = useStyles(makeStyles);
  const pct = Math.round(Math.min(Math.max(percent, 0), 1) * 100);
  return (
    <View style={styles.track}>
      <View style={[styles.fill, { width: `${pct}%` }]} />
    </View>
  );
}

const makeStyles = (c: Colors) =>
  StyleSheet.create({
    track: {
      height: 4,
      borderRadius: 2,
      backgroundColor: c.border,
      overflow: 'hidden',
    },
    fill: { height: 4, borderRadius: 2, backgroundColor: c.accent },
  });
