import React, { useMemo, useState } from 'react';
import { overlayUrl, parseConfig, type KnitConfig, type Platform } from './config';
import { KnitMessage } from './KnitMessage';
import { useKnitChat } from './useKnitChat';

const SetupPanel: React.FC<{ initial: KnitConfig }> = ({ initial }) => {
  const [platform, setPlatform] = useState<Platform>(initial.platform);
  const [channel, setChannel] = useState(initial.channel);
  const config: KnitConfig = { ...initial, platform, channel: channel.trim().toLowerCase(), demo: false };
  const url = overlayUrl(config, window.location.origin);
  return (
    <main style={panelStyle}>
      <h1 style={{ margin: '0 0 4px', fontSize: 34 }}>🧶 KnitChat</h1>
      <p style={{ marginTop: 0 }}>Chat, knitted live. Messages stitch in, expire by unravelling.</p>
      <label style={labelStyle}>
        Platform
        <select value={platform} onChange={(event) => setPlatform(event.target.value as Platform)} style={inputStyle}>
          <option value="twitch">Twitch</option>
          <option value="kick">Kick</option>
        </select>
      </label>
      <label style={labelStyle}>
        Channel
        <input value={channel} onChange={(event) => setChannel(event.target.value)} placeholder="channel name" style={inputStyle} />
      </label>
      <p>OBS Browser Source URL:</p>
      <code style={codeStyle}>{channel.trim() ? url : 'enter a channel…'}</code>
      <p>
        <a href="/?demo=1" style={{ color: '#b93a2a', fontWeight: 700 }}>▶ Watch the demo instead</a>
      </p>
      <p style={{ fontSize: 13, opacity: 0.75 }}>
        URL params: platform, channel, demo=1, max, ttl (seconds, 0 = keep), width, motion=reduce.
        Transparent background; size the browser source to the width you set.
      </p>
    </main>
  );
};

const panelStyle: React.CSSProperties = {
  maxWidth: 520, margin: '48px auto', padding: 28, borderRadius: 16,
  background: '#efe4cc', color: '#1f3157',
  backgroundImage:
    'repeating-linear-gradient(45deg, rgba(31,49,87,.08) 0 2px, transparent 2px 7px),' +
    'repeating-linear-gradient(-45deg, rgba(31,49,87,.08) 0 2px, transparent 2px 7px)',
  boxShadow: '0 12px 40px rgba(20,16,8,.35)',
};
const labelStyle: React.CSSProperties = { display: 'block', margin: '14px 0', fontWeight: 700 };
const inputStyle: React.CSSProperties = {
  display: 'block', width: '100%', marginTop: 6, padding: '9px 11px',
  borderRadius: 9, border: '2px solid #1f3157', background: '#f8f1de',
  color: '#1f3157', font: 'inherit', boxSizing: 'border-box',
};
const codeStyle: React.CSSProperties = {
  display: 'block', padding: 10, borderRadius: 9, background: '#1f3157',
  color: '#f1e7d0', wordBreak: 'break-all', fontSize: 13,
};

export const App: React.FC = () => {
  const config = useMemo(() => parseConfig(window.location.search), []);
  const reducedMotion = config.reducedMotion ||
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const { messages, state, error, remove } = useKnitChat(config);

  if (!config.demo && !config.channel) return <SetupPanel initial={config} />;

  return (
    <main aria-live="polite" style={{ width: config.width, padding: 8, boxSizing: 'border-box' }}>
      {state !== 'connected' && (
        <p style={{
          margin: '0 0 8px', padding: '6px 10px', borderRadius: 8,
          background: '#1f3157', color: '#f1e7d0', fontSize: 13,
        }}>
          {error ? `⚠ ${error}` : `🧶 ${state}…`}
        </p>
      )}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        {messages.map(({ message, unravelAt }) => (
          <KnitMessage
            key={message.id}
            message={message}
            width={config.width - 16}
            unravelAt={unravelAt}
            reducedMotion={reducedMotion}
            onGone={remove}
          />
        ))}
      </div>
    </main>
  );
};
