import React, { useState } from 'react';
import { View, Pressable, Text, Alert } from 'react-native';
import { Native } from './native';
import { useApp } from './state';
import { useColors, useT } from './ui';
export function Speech({ text }: { text: string }) {
  const c = useColors(),
    t = useT(),
    [speaking, setSpeaking] = useState(false);
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 16 }}>
      <Pressable
        accessibilityRole="button"
        onPress={async () => {
          try {
            await Native.speak(
              text.slice(0, 60000),
              useApp.getState().language,
            );
            setSpeaking(true);
          } catch (e: any) {
            Alert.alert(t('Listen', 'استمع'), e.message);
          }
        }}
        style={{ paddingVertical: 12, minHeight: 44 }}
      >
        <Text style={{ color: c.primary, fontWeight: '600' }}>
          {t('Listen', 'استمع')}
        </Text>
      </Pressable>
      {speaking && (
        <Pressable
          accessibilityRole="button"
          onPress={() => {
            void Native.stopSpeech();
            setSpeaking(false);
          }}
          style={{ paddingVertical: 12, minHeight: 44 }}
        >
          <Text style={{ color: c.muted }}>
            {t('Stop audio', 'أوقف الصوت')}
          </Text>
        </Pressable>
      )}
    </View>
  );
}
