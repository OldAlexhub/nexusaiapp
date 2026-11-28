import React from 'react';
import { Text, View, Linking, ScrollView } from 'react-native';
import { MathReading } from './MathReading';
import { useColors } from './ui';

function Inline({ text }: { text: string }) {
  const c = useColors();
  const pieces = text.split(
    /(\[[^\]]+\]\(https?:\/\/[^\s)]+\)|\*\*[^*]+\*\*)/g,
  );
  return (
    <>
      {pieces.map((part, i) => {
        const link = /^\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)$/.exec(part);
        if (link)
          return (
            <Text
              key={i}
              accessibilityRole="link"
              style={{ color: c.primary, textDecorationLine: 'underline' }}
              onPress={() => Linking.openURL(link[2]).catch(() => {})}
            >
              {link[1]}
            </Text>
          );
        if (part.startsWith('**') && part.endsWith('**'))
          return (
            <Text key={i} style={{ fontWeight: '700' }}>
              {part.slice(2, -2)}
            </Text>
          );
        return part;
      })}
    </>
  );
}
export function Reading({
  text,
  citations = [],
}: {
  text: string;
  citations?: any[];
}) {
  const c = useColors();
  // Substitute server-supplied citation ranges before paragraph rendering so each reference stays next to its claim.
  let display = text;
  const valid = citations
    .filter(
      v =>
        Number.isInteger(v.start_index) &&
        v.end_index > v.start_index &&
        v.end_index <= text.length &&
        /^https?:\/\//.test(v.url),
    )
    .sort((a, b) => b.start_index - a.start_index);
  let boundary = text.length;
  for (const v of valid) {
    if (v.end_index > boundary) continue;
    display =
      display.slice(0, v.start_index) +
      `[${v.title || 'Source'}](${v.url})` +
      display.slice(v.end_index);
    boundary = v.start_index;
  }
  return (
    <View style={{ gap: 10 }}>
      {display
        .split(
          /(```[\s\S]*?```|\$\$[\s\S]*?\$\$|\\\[[\s\S]*?\\\]|\\\([\s\S]*?\\\)|\n\s*\n)/,
        )
        .filter(Boolean)
        .map((part, i) => {
          if (!part.trim()) return null;
          if (part.startsWith('```')) {
            const code = part.replace(/^```[^\n]*\n?/, '').replace(/```$/, '');
            return (
              <ScrollView
                key={i}
                horizontal
                style={{ backgroundColor: c.surface, borderRadius: 12 }}
                contentContainerStyle={{ padding: 14 }}
              >
                <Text
                  selectable
                  style={{
                    fontFamily: 'monospace',
                    fontSize: 14,
                    lineHeight: 22,
                    color: c.text,
                  }}
                >
                  {code}
                </Text>
              </ScrollView>
            );
          }
          if (
            part.startsWith('$$') ||
            part.startsWith('\\[') ||
            part.startsWith('\\(')
          )
            return <MathReading key={i} formula={part.slice(2, -2)} />;
          const heading = /^#{1,4}\s+/.test(part);
          const content = part
            .replace(/^#{1,4}\s+/, '')
            .replace(/^[-*]\s+/gm, '• ');
          return (
            <Text
              key={i}
              selectable
              style={{
                fontSize: heading ? 18 : 16,
                lineHeight: heading ? 26 : 25,
                color: c.text,
                fontWeight: heading ? '700' : '400',
                writingDirection: 'auto',
              }}
            >
              <Inline text={content} />
            </Text>
          );
        })}
    </View>
  );
}
