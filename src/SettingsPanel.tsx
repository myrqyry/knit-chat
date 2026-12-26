import React, { useState } from 'react';
import {
  DEFAULT_CONFIG, fieldBounds, legibleGauge, overlayUrl,
  type AlignMode, type Backdrop, type EmoteSnapMode, type KnitConfig,
  type MotionMode, type Platform, type StitchPattern, type YarnMode,
} from './config';
import { STITCH_PATTERNS } from './knitRender';
import { COLOURWAYS } from './yarn';
import {
  BUILTIN_PATTERNS, applyPattern, deletePattern, exportPatternJson,
  importPatternJson, loadUserPatterns, makeUserPattern, renamePattern,
  storeUserPatterns, styleFromConfig, styleMatches,
  type PatternStyle, type UserPattern,
} from './presets';

interface Props {
  config: KnitConfig;
  onChange: (patch: Partial<KnitConfig>) => void;
}

/** The pattern book: every knob that shapes the knitting, live-applied.
 * Settings serialize into the OBS URL; the setup view also persists them
 * to localStorage (sketchy-chat style). */
export const SettingsPanel: React.FC<Props> = ({ config, onChange }) => {
  const [copied, setCopied] = useState(false);
  const url = overlayUrl({ ...config, panel: false }, window.location.origin);
  const ready = config.demo || config.channel.trim().length > 0;

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
    }
  };

  return (
    <section aria-label="KnitChat pattern book settings" style={panelStyle}>
      <style>{`
        .knit-panel { color-scheme: dark; scrollbar-color: #4c5a73 #14171f; }
        .knit-panel ::-webkit-scrollbar { width: 10px; height: 10px; }
        .knit-panel ::-webkit-scrollbar-track { background: #14171f; }
        .knit-panel ::-webkit-scrollbar-thumb { background: #3a4559; border-radius: 6px; border: 2px solid #14171f; }
        .knit-panel ::-webkit-scrollbar-thumb:hover { background: #4c5a73; }
        .knit-panel input:focus-visible, .knit-panel select:focus-visible, .knit-panel textarea:focus-visible,
        .knit-panel button:focus-visible, .knit-panel a:focus-visible {
          outline: 3px solid #e47b68; outline-offset: 2px;
        }
        .knit-panel input[type="range"] { accent-color: #d95f4c; }
        .knit-panel input[type="checkbox"] { accent-color: #4fa07e; width: 18px; height: 18px; }
        .knit-panel input::placeholder, .knit-panel textarea::placeholder { color: #8c96a8; }
        .knit-panel button:disabled { opacity: 0.45; cursor: not-allowed; }
      `}</style>
      <h1 style={{
        margin: '0 0 2px', fontSize: 32, color: '#f5efe2',
        fontFamily: "Georgia, 'Times New Roman', serif",
      }}>🧶 KnitChat</h1>
      <p style={{ marginTop: 0, color: '#c4bca9' }}>
        The pattern book. Pick your yarn, set your gauge — chat knits itself in,
        and unravels when it expires.
      </p>

      <Patterns config={config} onChange={onChange} />

      <h2 style={headingStyle}>🧵 The chat</h2>
      <div style={rowStyle}>
        <label style={fieldStyle}>
          Platform
          <select
            value={config.platform}
            onChange={(event) => onChange({ platform: event.target.value as Platform, demo: false })}
            style={inputStyle}
          >
            <option value="twitch">Twitch</option>
            <option value="kick">Kick</option>
          </select>
        </label>
        <label style={fieldStyle}>
          Channel
          <input
            value={config.channel}
            onChange={(event) => onChange({
              channel: event.target.value.trim().replace(/^#/, '').toLowerCase(),
              demo: false,
            })}
            placeholder="channel name"
            style={inputStyle}
          />
        </label>
      </div>
      <Toggle
        label="Demo chat (synthetic, no channel needed)"
        checked={config.demo}
        onChange={(demo) => onChange({ demo })}
      />

      <h2 style={headingStyle}>🧶 Yarn &amp; gauge</h2>
      <fieldset style={fieldsetStyle}>
        <legend style={legendStyle}>Yarn for everyone ({COLOURWAYS.length} colourways), or a ball per chatter</legend>
        <div style={swatchGridStyle}>
          <YarnSwatch
            compact
            label="Per chatter"
            bg="conic-gradient(#efe4cc 0 25%, #1f3157 0 50%, #b93a2a 0 75%, #2c5a47 0)"
            ink="#e47b68"
            checked={config.yarn === 'per-user'}
            onChange={() => onChange({ yarn: 'per-user' as YarnMode })}
          />
          {COLOURWAYS.map((colourway) => (
            <YarnSwatch
              key={colourway.name}
              compact
              label={colourway.name.replace('-', ' / ')}
              bg={colourway.bg}
              ink={colourway.accent}
              textDot={colourway.ink}
              checked={config.yarn === colourway.name}
              onChange={() => onChange({ yarn: colourway.name as YarnMode })}
            />
          ))}
        </div>
      </fieldset>
      <div style={rowStyle}>
        <label style={fieldStyle}>
          Stitch pattern
          <select
            value={config.stitch}
            onChange={(event) => onChange({ stitch: event.target.value as StitchPattern })}
            style={inputStyle}
          >
            {STITCH_PATTERNS.map((spec) => (
              <option key={spec.id} value={spec.id}>{spec.label}</option>
            ))}
          </select>
        </label>
        <label style={fieldStyle}>
          Emote colourwork
          <select
            value={config.emoteSnap}
            onChange={(event) => onChange({ emoteSnap: event.target.value as EmoteSnapMode })}
            style={inputStyle}
          >
            <option value="colourwork">True colourwork</option>
            <option value="yarn">Yarn-snapped (3-yarn)</option>
          </select>
        </label>
      </div>
      <Slider
        label="Stitch gauge (chunkiness)"
        value={config.gauge}
        min={fieldBounds('gauge').min}
        max={Math.max(fieldBounds('gauge').min, legibleGauge(config.fontSize, fieldBounds('gauge').max))}
        step={fieldBounds('gauge').step}
        format={(v) => `${Math.round(v)}px stitches`}
        onChange={(gauge) => onChange({ gauge })}
      />
      <Slider label="Text size" value={config.fontSize} {...fieldBounds('fontSize')}
        format={(v) => `${v}px`}
        onChange={(fontSize) => onChange({ fontSize, gauge: legibleGauge(fontSize, config.gauge) })} />
      <Slider label="Emote size multiplier" value={config.emoteScale} {...fieldBounds('emoteScale')}
        format={(v) => `${Number(v.toFixed(2))}x`}
        onChange={(emoteScale) => onChange({ emoteScale })} />
      <Slider label="Panel width" value={config.width} {...fieldBounds('width')}
        format={(v) => `${v}px`}
        onChange={(width) => onChange({ width })} />

      <h2 style={headingStyle}>🪡 The knitting</h2>
      <Slider label="Knit-in time" value={config.knitMs} {...fieldBounds('knitMs')}
        format={(v) => `${(v / 1000).toFixed(2)}s`}
        onChange={(knitMs) => onChange({ knitMs })} />
      <Slider label="Unravel time" value={config.unravelMs} {...fieldBounds('unravelMs')}
        format={(v) => `${(v / 1000).toFixed(2)}s`}
        onChange={(unravelMs) => onChange({ unravelMs })} />
      <Slider label="Swatches on the needles (max)" value={config.maxMessages} {...fieldBounds('maxMessages')}
        format={(v) => `${v}`}
        onChange={(maxMessages) => onChange({ maxMessages })} />
      <Slider label="Keep each swatch (0 = forever)" value={config.ttlSeconds} {...fieldBounds('ttlSeconds')}
        format={(v) => (v === 0 ? 'forever' : `${v}s`)}
        onChange={(ttlSeconds) => onChange({ ttlSeconds })} />
      <div style={rowStyle}>
        <label style={fieldStyle}>
          Newest swatch
          <select
            value={config.align}
            onChange={(event) => onChange({ align: event.target.value as AlignMode })}
            style={inputStyle}
          >
            <option value="bottom">At the bottom</option>
            <option value="top">At the top</option>
          </select>
        </label>
        <label style={fieldStyle}>
          Motion
          <select
            value={config.motion}
            onChange={(event) => onChange({ motion: event.target.value as MotionMode })}
            style={inputStyle}
          >
            <option value="auto">Follow my system</option>
            <option value="full">Full knitting</option>
            <option value="reduce">Reduced (no animation)</option>
          </select>
        </label>
      </div>
      <Toggle label="Needles, trailing yarn & yarn ball" checked={config.needles}
        onChange={(needles) => onChange({ needles })} />
      <Toggle label="Fair-isle bands for mods & subs" checked={config.bands}
        onChange={(bands) => onChange({ bands })} />
      <Toggle label="Timestamps on each swatch" checked={config.timestamps}
        onChange={(timestamps) => onChange({ timestamps })} />

      <h2 style={headingStyle}>🧣 The backdrop</h2>
      <fieldset style={fieldsetStyle}>
        <legend style={legendStyle}>Behind the swatches (transparent is OBS-ready)</legend>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          {([
            ['transparent', 'Transparent', 'repeating-conic-gradient(#4b5563 0 25%, #2a313e 0 50%) 0 0/14px 14px'],
            ['cream', 'Cream knit', '#efe4cc'],
            ['navy', 'Navy knit', '#1f3157'],
            ['red', 'Red knit', '#b93a2a'],
            ['green', 'Green knit', '#2c5a47'],
          ] as Array<[Backdrop, string, string]>).map(([value, label, bg]) => (
            <YarnSwatch
              key={value}
              label={label}
              bg={bg}
              ink="#e47b68"
              checked={config.backdrop === value}
              onChange={() => onChange({ backdrop: value })}
            />
          ))}
        </div>
      </fieldset>

      <h2 style={headingStyle}>📋 Take it to OBS</h2>
      <p style={{ margin: '4px 0' }}>OBS Browser Source URL (every setting above is in it):</p>
      <code style={codeStyle}>{ready ? url : 'enter a channel, or turn on demo chat…'}</code>
      <div style={{ display: 'flex', gap: 10, marginTop: 12, flexWrap: 'wrap' }}>
        <button type="button" onClick={copy} disabled={!ready} style={buttonStyle}>
          {copied ? '✓ Copied — happy knitting!' : 'Copy OBS URL'}
        </button>
        <button
          type="button"
          onClick={() => onChange({ ...DEFAULT_CONFIG, platform: config.platform, channel: config.channel, demo: config.demo })}
          style={ghostButtonStyle}
        >
          Frog it (reset pattern)
        </button>
      </div>
      <p style={{ fontSize: 13, opacity: 0.75 }}>
        Size the browser source to your panel width. Settings you pick here are
        remembered on this device; the URL alone fully describes the overlay.
      </p>
    </section>
  );
};


/** Patterns: built-in bundles plus your own saved ones. Applying a
 * pattern restyles the knitting only — platform/channel/demo stay put,
 * and the OBS URL below updates immediately. */
const Patterns: React.FC<Props> = ({ config, onChange }) => {
  const [userPatterns, setUserPatterns] = useState<UserPattern[]>(loadUserPatterns);
  const [applied, setApplied] = useState<{ id: string; name: string; style: PatternStyle } | null>(null);
  const [saveName, setSaveName] = useState('');
  const [importText, setImportText] = useState('');
  const [status, setStatus] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState('');

  const matching = [...BUILTIN_PATTERNS, ...userPatterns]
    .find((pattern) => styleMatches(config, pattern.style));
  const modified = applied !== null && !styleMatches(config, applied.style);
  const activeName = matching?.name ?? (modified ? `${applied.name} (modified)` : 'Custom pattern');

  const apply = (id: string, name: string, patternStyle: PatternStyle) => {
    onChange({ ...patternStyle });
    setApplied({ id, name, style: patternStyle });
    setStatus(`Now knitting: ${name}.`);
  };

  const persist = (patterns: UserPattern[]) => {
    setUserPatterns(patterns);
    storeUserPatterns(patterns);
  };

  const save = () => {
    const pattern = makeUserPattern(saveName || activeName.replace(' (modified)', ''), config);
    persist([pattern, ...userPatterns]);
    setApplied({ id: pattern.id, name: pattern.name, style: pattern.style });
    setSaveName('');
    setStatus(`Saved “${pattern.name}” to your pattern book.`);
  };

  const exportCurrent = async () => {
    try {
      await navigator.clipboard.writeText(
        exportPatternJson(activeName.replace(' (modified)', ''), styleFromConfig(config)),
      );
      setStatus('Pattern JSON copied — paste it anywhere to share.');
    } catch {
      setStatus('Could not copy — clipboard unavailable here.');
    }
  };

  const importPattern = () => {
    try {
      const imported = importPatternJson(importText);
      const pattern = makeUserPattern(imported.name,
        applyPattern(config, imported.style));
      persist([pattern, ...userPatterns]);
      apply(pattern.id, pattern.name, pattern.style);
      setImportText('');
      setStatus(`Imported and applied “${pattern.name}”.`);
    } catch (error) {
      setStatus(error instanceof Error ? error.message : 'Could not import that pattern.');
    }
  };

  return (
    <>
      <h2 style={headingStyle}>📖 Patterns</h2>
      <p style={{ margin: '4px 0 10px' }} aria-live="polite">
        On the needles: <strong>{activeName}</strong>
        {modified && ' — tweaked since applying; save it as your own below.'}
      </p>
      <div style={{
        display: 'grid', gap: 10,
        gridTemplateColumns: 'repeat(auto-fill, minmax(150px, 1fr))',
      }}>
        {BUILTIN_PATTERNS.map((pattern) => {
          const active = matching?.id === pattern.id;
          return (
            <button
              key={pattern.id}
              type="button"
              aria-pressed={active}
              onClick={() => apply(pattern.id, pattern.name, pattern.style)}
              style={{
                ...patternCardStyle,
                border: active ? '3px solid #d95f4c' : '2px dashed rgba(236,228,211,.28)',
                background: active ? '#2b3346' : 'rgba(20,23,31,.55)',
              }}
            >
              <strong>{pattern.name}{active ? ' ✓' : ''}</strong>
              <span style={{ display: 'block', fontSize: 13, fontWeight: 500, marginTop: 3 }}>
                {pattern.blurb}
              </span>
            </button>
          );
        })}
      </div>

      {userPatterns.length > 0 && (
        <>
          <h3 style={{ margin: '16px 0 6px', fontSize: 16 }}>Your patterns</h3>
          <ul style={{ listStyle: 'none', margin: 0, padding: 0 }}>
            {userPatterns.map((pattern) => (
              <li key={pattern.id} style={{
                display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap',
                margin: '6px 0',
              }}>
                {editingId === pattern.id ? (
                  <>
                    <input
                      value={editName}
                      onChange={(event) => setEditName(event.target.value)}
                      aria-label={`Rename ${pattern.name}`}
                      style={{ ...inputStyle, width: 180, marginTop: 0 }}
                    />
                    <button type="button" style={smallButtonStyle} onClick={() => {
                      persist(renamePattern(userPatterns, pattern.id, editName));
                      setEditingId(null);
                    }}>Save name</button>
                    <button type="button" style={smallGhostStyle}
                      onClick={() => setEditingId(null)}>Cancel</button>
                  </>
                ) : (
                  <>
                    <button
                      type="button"
                      aria-pressed={matching?.id === pattern.id}
                      onClick={() => apply(pattern.id, pattern.name, pattern.style)}
                      style={{
                        ...smallButtonStyle,
                        background: matching?.id === pattern.id ? '#b93a2a' : '#2c5a47',
                      }}
                    >
                      {pattern.name}{matching?.id === pattern.id ? ' ✓' : ''}
                    </button>
                    <button type="button" style={smallGhostStyle} onClick={() => {
                      setEditingId(pattern.id);
                      setEditName(pattern.name);
                    }}>Rename</button>
                    <button type="button" style={smallGhostStyle} onClick={() => {
                      persist(deletePattern(userPatterns, pattern.id));
                      if (applied?.id === pattern.id) setApplied(null);
                      setStatus(`Frogged “${pattern.name}”.`);
                    }}>Delete</button>
                  </>
                )}
              </li>
            ))}
          </ul>
        </>
      )}

      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 12 }}>
        <input
          value={saveName}
          onChange={(event) => setSaveName(event.target.value)}
          placeholder="Name this pattern…"
          aria-label="Name for a new saved pattern"
          style={{ ...inputStyle, flex: '1 1 180px', width: 'auto', marginTop: 0 }}
        />
        <button type="button" onClick={save} style={buttonStyle}>
          Save current pattern
        </button>
        <button type="button" onClick={exportCurrent} style={ghostButtonStyle}>
          Copy pattern JSON
        </button>
      </div>
      <label style={{ display: 'block', marginTop: 12, fontWeight: 700 }}>
        Import a pattern (paste its JSON)
        <textarea
          value={importText}
          onChange={(event) => setImportText(event.target.value)}
          rows={3}
          placeholder='{"kind":"knit-chat-pattern", …}'
          style={{ ...inputStyle, fontFamily: 'monospace', fontSize: 13, resize: 'vertical' }}
        />
      </label>
      <button
        type="button"
        onClick={importPattern}
        disabled={!importText.trim()}
        style={{ ...ghostButtonStyle, marginTop: 8 }}
      >
        Import &amp; apply pattern
      </button>
      {status && <p aria-live="polite" style={{ margin: '10px 0 0', fontWeight: 700 }}>{status}</p>}
    </>
  );
};

const patternCardStyle: React.CSSProperties = {
  textAlign: 'left', padding: '10px 12px', borderRadius: 12, cursor: 'pointer',
  color: '#ece4d3', font: 'inherit',
  backgroundImage:
    'repeating-linear-gradient(45deg, rgba(236,228,211,.04) 0 2px, transparent 2px 7px)',
};
const smallButtonStyle: React.CSSProperties = {
  padding: '7px 14px', borderRadius: 999, border: 'none', cursor: 'pointer',
  background: '#356b54', color: '#f5efe2', font: 'inherit', fontWeight: 800,
};
const smallGhostStyle: React.CSSProperties = {
  ...smallButtonStyle, background: 'transparent', color: '#ece4d3',
  border: '2px dashed rgba(236,228,211,.42)',
};

const Slider: React.FC<{
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  format: (value: number) => string;
  onChange: (value: number) => void;
}> = ({ label, value, min, max, step, format, onChange }) => (
  <label style={{ display: 'block', margin: '10px 0', fontWeight: 700 }}>
    {label}: <span style={{ color: '#e47b68' }}>{format(value)}</span>
    <input
      type="range"
      value={value}
      min={min}
      max={max}
      step={step}
      onChange={(event) => onChange(Number(event.target.value))}
      style={{ display: 'block', width: '100%', marginTop: 4 }}
    />
  </label>
);

const Toggle: React.FC<{
  label: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}> = ({ label, checked, onChange }) => (
  <label style={{
    display: 'flex', alignItems: 'center', gap: 9, margin: '9px 0',
    fontWeight: 700, cursor: 'pointer',
  }}>
    <input
      type="checkbox"
      checked={checked}
      onChange={(event) => onChange(event.target.checked)}
    />
    {label}
  </label>
);

const YarnSwatch: React.FC<{
  label: string;
  bg: string;
  ink: string;
  textDot?: string;
  compact?: boolean;
  checked: boolean;
  onChange: () => void;
}> = ({ label, bg, ink, textDot, compact = false, checked, onChange }) => {
  const size = compact ? 32 : 44;
  return (
    <label
      title={label}
      style={{
        display: 'flex', flexDirection: 'column', alignItems: 'center', gap: compact ? 3 : 4,
        cursor: 'pointer', fontSize: compact ? 10 : 12, fontWeight: 700, textAlign: 'center',
        width: compact ? 'auto' : 76, color: checked ? '#f5efe2' : '#d6cebd',
        lineHeight: compact ? 1.15 : 1.25,
        padding: compact ? '4px 2px' : 0,
        borderRadius: compact ? 8 : 0,
        background: compact && checked ? 'rgba(217,95,76,.14)' : 'transparent',
      }}
    >
      <input
        type="radio"
        checked={checked}
        onChange={onChange}
        aria-label={label}
        style={{ margin: 0, accentColor: '#d95f4c', width: compact ? 13 : undefined, height: compact ? 13 : undefined }}
      />
      <span aria-hidden="true" style={{
        position: 'relative',
        width: size, height: size, borderRadius: '50%', background: bg,
        backgroundImage:
          'repeating-linear-gradient(45deg, rgba(0,0,0,.14) 0 2px, transparent 2px 6px),' +
          'repeating-linear-gradient(-45deg, rgba(0,0,0,.14) 0 2px, transparent 2px 6px)',
        border: checked ? `3px solid ${ink}` : '2px solid rgba(236,228,211,.24)',
        boxShadow: checked ? '0 0 0 2px #f5efe2, 0 3px 8px rgba(0,0,0,.5)' : 'inset 0 -3px 6px rgba(0,0,0,.22)',
        boxSizing: 'border-box',
        flexShrink: 0,
      }}>
        {textDot && (
          <span style={{
            position: 'absolute', right: 2, bottom: 2,
            width: compact ? 9 : 11, height: compact ? 9 : 11,
            borderRadius: '50%', background: textDot,
            border: '1.5px solid rgba(255,255,255,0.4)',
            boxSizing: 'border-box',
          }} />
        )}
      </span>
      <span style={{ maxWidth: compact ? 64 : 76, overflow: 'hidden', textOverflow: 'ellipsis' }}>
        {label}
      </span>
    </label>
  );
};

const swatchGridStyle: React.CSSProperties = {
  display: 'grid',
  gridTemplateColumns: 'repeat(auto-fill, minmax(66px, 1fr))',
  gap: 6,
  maxHeight: 220,
  overflowY: 'auto',
  padding: '8px 6px',
  borderRadius: 10,
  background: 'rgba(17,21,29,0.68)',
  border: '1px solid #2e3646',
};

const panelStyle: React.CSSProperties = {
  padding: 26, borderRadius: 16,
  maxHeight: '100%', overflowY: 'auto', minHeight: 0,
  background: '#1c212c', color: '#ece4d3',
  backgroundImage:
    'repeating-linear-gradient(45deg, rgba(236,228,211,.035) 0 2px, transparent 2px 7px),' +
    'repeating-linear-gradient(-45deg, rgba(236,228,211,.035) 0 2px, transparent 2px 7px)',
  border: '1px solid #2e3646',
  boxShadow: '0 12px 40px rgba(0,0,0,.48)',
  boxSizing: 'border-box',
};
const headingStyle: React.CSSProperties = {
  margin: '22px 0 6px', fontSize: 19, color: '#f5efe2',
  borderBottom: '3px dashed rgba(217,95,76,.55)', paddingBottom: 4,
};
const rowStyle: React.CSSProperties = { display: 'flex', gap: 14, flexWrap: 'wrap' };
const fieldStyle: React.CSSProperties = { display: 'block', margin: '8px 0', fontWeight: 700, flex: '1 1 180px' };
const inputStyle: React.CSSProperties = {
  display: 'block', width: '100%', marginTop: 6, padding: '9px 11px',
  borderRadius: 9, border: '2px solid #3a4559', background: '#11151d',
  color: '#f5efe2', font: 'inherit', boxSizing: 'border-box',
};
const fieldsetStyle: React.CSSProperties = { border: 'none', margin: '8px 0', padding: 0 };
const legendStyle: React.CSSProperties = { fontWeight: 700, padding: 0, marginBottom: 8, color: '#dcd3bf' };
const codeStyle: React.CSSProperties = {
  display: 'block', padding: 10, borderRadius: 9, background: '#11151d',
  border: '1px solid #3a4559', color: '#f1e7d0', wordBreak: 'break-all', fontSize: 13,
  fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace',
};
const buttonStyle: React.CSSProperties = {
  padding: '10px 18px', borderRadius: 999, border: 'none', cursor: 'pointer',
  background: '#c44b39', color: '#f5efe2', font: 'inherit', fontWeight: 800,
  boxShadow: '0 4px 12px rgba(0,0,0,.4)',
};
const ghostButtonStyle: React.CSSProperties = {
  ...buttonStyle, background: 'transparent', color: '#ece4d3',
  border: '2px dashed #5d6c85', boxShadow: 'none',
};
