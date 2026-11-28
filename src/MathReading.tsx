import React, { useMemo, useState } from 'react';
import { View, Text, useWindowDimensions } from 'react-native';
import { WebView } from 'react-native-webview';
import { renderToString } from 'katex';
import { mathStyle } from './generated/mathStyle';
import { useColors } from './ui';
export function MathReading({ formula }: { formula: string }) {
  const c = useColors(),
    { fontScale } = useWindowDimensions(),
    [height, setHeight] = useState(72);
  const rendered = useMemo(() => {
    try {
      return renderToString(formula, {
        displayMode: true,
        throwOnError: true,
        trust: false,
        maxExpand: 100,
        maxSize: 20,
        output: 'htmlAndMathml',
      });
    } catch {
      return null;
    }
  }, [formula]);
  if (!rendered)
    return (
      <Text selectable style={{ color: c.text, fontSize: 16, lineHeight: 25 }}>
        {formula}
      </Text>
    );
  const html = `<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; font-src data:; script-src 'nonce-nexusMath'"><style>${mathStyle}body{margin:0;padding:8px;color:${
    c.text
  };background:${c.surface};font-size:${
    18 * Math.min(2, fontScale)
  }px} .katex-display{margin:0;overflow-x:auto;overflow-y:hidden;padding:4px} #math{min-height:32px}</style></head><body><div id="math">${rendered}</div><script nonce="nexusMath">function size(){window.ReactNativeWebView.postMessage(String(document.getElementById('math').scrollHeight+16))}size();document.fonts.ready.then(size);</script></body></html>`;
  return (
    <View
      accessible
      accessibilityLabel={formula}
      style={{
        height,
        borderRadius: 12,
        overflow: 'hidden',
        backgroundColor: c.surface,
      }}
    >
      <WebView
        key={`${formula}-${fontScale}-${c.surface}`}
        source={{ html }}
        originWhitelist={['*']}
        scrollEnabled={false}
        mixedContentMode="never"
        allowFileAccess={false}
        allowUniversalAccessFromFileURLs={false}
        javaScriptCanOpenWindowsAutomatically={false}
        setSupportMultipleWindows={false}
        onShouldStartLoadWithRequest={r => r.url === 'about:blank'}
        onMessage={e => {
          const n = Number(e.nativeEvent.data);
          if (Number.isFinite(n)) setHeight(Math.min(1600, Math.max(48, n)));
        }}
        style={{ backgroundColor: c.surface, height }}
      />
    </View>
  );
}
