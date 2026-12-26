import React, { useDeferredValue, useEffect, useMemo, useState } from 'react';
import {
  clampConfig, loadStoredConfig, parseConfig, storeConfig,
  type Backdrop, type KnitConfig,
} from './config';
import { KnitMessage } from './KnitMessage';
import { SettingsPanel } from './SettingsPanel';
import { useKnitChat } from './useKnitChat';

const BACKDROPS: Record<Backdrop, string> = {
  transparent: 'transparent',
  cream: '#efe4cc',
  navy: '#1f3157',
  red: '#b93a2a',
  green: '#2c5a47',
};

/** Determine whether the pattern-book panel should start open based on the
 * URL query string alone, so localStorage or live typing never hides it. */
export function initialPanelOpen(search: string): boolean {
  const fromUrl = parseConfig(search);
  return (!fromUrl.channel && !fromUrl.demo) || fromUrl.panel;
}

export const App: React.FC = () => {
  // URL params describe an overlay fully. localStorage only seeds the
  // setup view (no channel, no demo), sketchy-chat style, so a stored
  // pattern can never leak into an OBS browser source.
  const [config, setConfig] = useState<KnitConfig>(() => {
    const fromUrl = parseConfig(window.location.search);
    if (!fromUrl.channel && !fromUrl.demo && !fromUrl.panel) {
      return parseConfig(window.location.search, loadStoredConfig());
    }
    return fromUrl;
  });
  const [panelOpen, setPanelOpen] = useState(() => initialPanelOpen(window.location.search));
  const setupView = !config.channel && !config.demo;
  const showPanel = panelOpen;

  useEffect(() => {
    if (showPanel) storeConfig(config);
  }, [config, showPanel]);

  const reducedMotion = config.motion === 'reduce' ||
    (config.motion === 'auto' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches);

  // The setup view previews with synthetic chat until a channel is chosen;
  // every pattern-book change re-knits the preview live.
  const effective = useMemo<KnitConfig>(
    () => (setupView ? { ...config, demo: true } : config),
    [config, setupView],
  );
  const { messages, state, error, remove } = useKnitChat(effective);

  const patch = (change: Partial<KnitConfig>) =>
    setConfig((previous) => clampConfig({ ...previous, ...change }, previous));

  // Defer width updates for the live swatch canvases so continuous slider
  // drags stay responsive and React can interrupt stale re-rasterizations.
  const previewWidth = useDeferredValue(config.width);
  const renderWidth = showPanel ? previewWidth : config.width;

  const overlay = (
    <main
      aria-live="polite"
      style={{
        width: renderWidth,
        maxWidth: showPanel ? undefined : '100%',
        padding: 8,
        boxSizing: 'border-box',
        height: showPanel ? undefined : '100%',
        maxHeight: showPanel ? '100%' : undefined,
        minHeight: 0,
        overflow: 'hidden',
        flex: showPanel ? '0 1 auto' : undefined,
        flexShrink: 0,
        background: BACKDROPS[config.backdrop],
        backgroundImage: config.backdrop === 'transparent' ? undefined :
          'repeating-linear-gradient(45deg, rgba(0,0,0,.13) 0 2px, transparent 2px 7px),' +
          'repeating-linear-gradient(-45deg, rgba(0,0,0,.13) 0 2px, transparent 2px 7px)',
        borderRadius: showPanel ? 14 : 0,
      }}
    >
      {state !== 'connected' && (
        <p style={{
          margin: '0 0 8px', padding: '6px 10px', borderRadius: 8,
          background: '#1f3157', color: '#f1e7d0', fontSize: 13,
        }}>
          {error ? `⚠ ${error}` : `🧶 ${state}…`}
        </p>
      )}
      <div style={{
        display: 'flex',
        flexDirection: config.align === 'top' ? 'column-reverse' : 'column',
        justifyContent: 'flex-end',
        gap: 10,
        height: showPanel ? '100%' : 'calc(100% - 16px)',
        minHeight: 0,
        overflow: 'hidden',
      }}>
        {messages.map(({ message, unravelAt }) => (
          <KnitMessage
            key={message.id}
            message={message}
            width={renderWidth - 16}
            unravelAt={unravelAt}
            reducedMotion={reducedMotion}
            config={config}
            onGone={remove}
          />
        ))}
      </div>
    </main>
  );

  if (!showPanel) {
    return (
      <>
        {overlay}
        {config.demo && (
          <button
            type="button"
            className="knit-sewn-btn"
            onClick={() => setPanelOpen(true)}
            aria-label="Open the pattern book settings"
            style={gearStyle}
          >
            <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true" style={{ flex: '0 0 auto' }}>
              <circle cx="8" cy="8" r="7" fill="#232938" stroke="#4c5a73" strokeWidth="1.2" />
              <circle cx="5.6" cy="5.6" r="1.2" fill="#0d1016" />
              <circle cx="10.4" cy="5.6" r="1.2" fill="#0d1016" />
              <circle cx="5.6" cy="10.4" r="1.2" fill="#0d1016" />
              <circle cx="10.4" cy="10.4" r="1.2" fill="#0d1016" />
              <line x1="5.6" y1="5.6" x2="10.4" y2="10.4" stroke="#e47b68" strokeWidth="1.1" strokeLinecap="round" />
              <line x1="10.4" y1="5.6" x2="5.6" y2="10.4" stroke="#e47b68" strokeWidth="1.1" strokeLinecap="round" />
            </svg>
            Pattern book
          </button>
        )}
      </>
    );
  }

  return (
    <div
      className="knit-panel"
      style={{
        display: 'flex', gap: 22, flexWrap: 'nowrap', alignItems: 'stretch',
        justifyContent: 'flex-start', padding: '20px 16px', boxSizing: 'border-box',
        overflow: 'hidden',
        background: '#14171f',
        color: '#ece4d3',
      }}
    >
      <div style={{
        flex: '0 0 clamp(320px, 42vw, 560px)', minWidth: 0,
        minHeight: 0, height: '100%', display: 'flex', flexDirection: 'column',
      }}>
        <SettingsPanel config={config} onChange={patch} />
      </div>
      <div
        aria-label="Live preview"
        style={{
          flex: '1 1 0', minWidth: 0, minHeight: 0, height: '100%',
          display: 'flex', flexDirection: 'column', alignItems: 'flex-start',
          overflowX: 'auto', overflowY: 'hidden',
        }}
      >
        <p style={{
          flex: '0 0 auto',
          margin: '0 0 8px', fontWeight: 800, color: '#ece4d3',
          background: '#232938', display: 'inline-block', padding: '4px 12px',
          borderRadius: 999, border: '1px solid #3a4559',
        }}>
          🪡 Live swatch preview
        </p>
        {overlay}
        {!setupView && (
          <button
            type="button"
            onClick={() => setPanelOpen(false)}
            style={{ ...gearStyle, position: 'static', flex: '0 0 auto', marginTop: 12 }}
          >
            Close pattern book
          </button>
        )}
      </div>
    </div>
  );
};

const gearStyle: React.CSSProperties = {
  position: 'fixed', right: 14, bottom: 14, zIndex: 10,
  display: 'inline-flex', alignItems: 'center', gap: 8,
  padding: '9px 16px', borderRadius: 999, border: '2px solid #4c5a73',
  background: 'radial-gradient(circle at 32% 28%, #2a3142 0%, #1c212c 68%, #151922 100%)',
  color: '#ece4d3', font: 'inherit', fontWeight: 800,
  cursor: 'pointer',
  boxShadow:
    'inset 0 0 0 2px #11151d,' +
    'inset 0 0 0 4px rgba(236, 228, 211, 0.1),' +
    '0 6px 18px rgba(0, 0, 0, 0.52),' +
    '0 2px 0 #0d1016',
};
