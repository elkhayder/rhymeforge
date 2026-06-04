/** @jsxImportSource react */
import React from 'react';
import { useCurrentFrame, useVideoConfig, Audio } from 'remotion';
import type { WordToken, LrcLine } from '../stores/lyrics';
import type { RhymeGroup } from '../stores/rhymeGroups';

interface VideoCompositionProps {
  lines: LrcLine[];
  words: WordToken[];
  groups: RhymeGroup[];
  activeHighlightGroupId: string | null;
  isPulseSyncEnabled: boolean;
  songTitle: string;
  artistName: string;
  coverUrl: string;
  audioUrl: string;
}

export const VideoComposition: React.FC<VideoCompositionProps> = ({
  lines,
  words,
  groups,
  activeHighlightGroupId,
  isPulseSyncEnabled,
  songTitle,
  artistName,
  coverUrl,
  audioUrl,
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const currentTime = frame / fps;

  // Computes active lyric line index based on current frame time
  let activeLineIndex = 0;
  for (let i = 0; i < lines.length; i++) {
    if (lines[i].timestamp <= currentTime) {
      activeLineIndex = i;
    } else {
      break;
    }
  }

  const getGroupColor = (groupId: string | null): string => {
    if (!groupId) return '';
    const g = groups.find(x => x.id === groupId);
    return g ? g.color : '';
  };

  const hexToRgb = (hex: string): string => {
    hex = hex.replace('#', '');
    if (hex.length === 3) {
      hex = hex.split('').map(c => c + c).join('');
    }
    const r = parseInt(hex.substring(0, 2), 16);
    const g = parseInt(hex.substring(2, 4), 16);
    const b = parseInt(hex.substring(4, 6), 16);
    return `${r}, ${g}, ${b}`;
  };

  const getWordStyle = (
    word: WordToken,
    isPrecededByGlue: boolean,
    isGluedToNext: boolean
  ): React.CSSProperties => {
    const line = lines[word.lineIndex];
    if (!line) return {};

    const color = getGroupColor(word.groupId);
    const isReached = currentTime >= line.timestamp + word.timeOffset;

    const styles: React.CSSProperties = {
      display: 'inline-block',
      marginLeft: isPrecededByGlue ? '0px' : '6px',
      marginRight: isGluedToNext ? '0px' : '6px',
      paddingLeft: isPrecededByGlue ? '0px' : '4px',
      paddingRight: isGluedToNext ? '0px' : '4px',
      paddingTop: '2px',
      paddingBottom: '2px',
      borderRadius: '4px',
      transition: 'all 0.15s ease',
    };

    if (!isReached) {
      return {
        ...styles,
        opacity: 0.35,
      };
    }

    if (!color) return styles;

    const rgb = hexToRgb(color);

    if (word.highlightStyle === 'fill') {
      styles.backgroundColor = `rgba(${rgb}, ${word.intensity * 0.9})`;
      styles.color = '#000000';
      styles.fontWeight = 800;
      styles.boxShadow = `0 4px 12px rgba(${rgb}, 0.3)`;
    } else if (word.highlightStyle === 'underline') {
      styles.borderBottom = `6px solid rgba(${rgb}, ${word.intensity})`;
      styles.borderRadius = '0px';
    } else if (word.highlightStyle === 'glow') {
      styles.textShadow = `0 0 ${8 * word.intensity}px ${color}, 0 0 ${20 * word.intensity}px ${color}`;
      styles.color = '#ffffff';
      styles.fontWeight = 800;
    } else if (word.highlightStyle === 'box') {
      styles.border = `2px solid rgba(${rgb}, ${word.intensity})`;
      styles.backgroundColor = `rgba(${rgb}, 0.08)`;
    }

    return styles;
  };

  // Vertical layout metrics
  const lineSpacing = 160; // height of each line container in px
  const viewportHeight = 1080; // height is 1920 - 620 - 220 = 1080px

  // Calculate smooth scroll progress
  const transitionDuration = 0.3; // seconds
  const timeSinceLineStart = currentTime - (lines[activeLineIndex]?.timestamp || 0);
  let scrollProgress = activeLineIndex;

  if (timeSinceLineStart >= 0 && timeSinceLineStart < transitionDuration && activeLineIndex > 0) {
    const t = timeSinceLineStart / transitionDuration;
    const ease = t * t * (3 - 2 * t);
    scrollProgress = (activeLineIndex - 1) + ease;
  }

  const translateY = viewportHeight / 2 - (scrollProgress * lineSpacing) - lineSpacing / 2;

  return (
    <div style={{
      width: '1080px',
      height: '1920px',
      backgroundColor: '#050508',
      color: '#ffffff',
      fontFamily: "'JetBrains Mono', monospace",
      display: 'flex',
      flexDirection: 'column',
      padding: '60px',
      boxSizing: 'border-box',
      position: 'relative',
      overflow: 'hidden',
    }}>
      {audioUrl && <Audio src={audioUrl} />}
      {/* Blurred background ambient artwork glow */}
      {coverUrl ? (
        <div style={{
          position: 'absolute',
          inset: 0,
          backgroundImage: `url(${coverUrl})`,
          backgroundSize: 'cover',
          backgroundPosition: 'center',
          filter: 'blur(100px) brightness(0.25)',
          transform: 'scale(1.2)',
          zIndex: 1,
        }} />
      ) : (
        <div style={{
          position: 'absolute',
          inset: 0,
          background: 'radial-gradient(circle, #1a1525 0%, #0a0a0f 100%)',
          zIndex: 1,
        }} />
      )}

      {/* Grid pattern overlay */}
      <div style={{
        position: 'absolute',
        inset: 0,
        backgroundImage: 'radial-gradient(#1c1c30 1.5px, transparent 1.5px)',
        backgroundSize: '24px 24px',
        opacity: 0.15,
        zIndex: 2,
      }}></div>

      {/* 1. Track Info Banner at the Top */}
      <div style={{
        position: 'absolute',
        top: '120px',
        left: '80px',
        right: '80px',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        zIndex: 10,
      }}>
        {coverUrl ? (
          <img
            src={coverUrl}
            alt="Cover Art"
            style={{
              width: '280px',
              height: '280px',
              borderRadius: '24px',
              boxShadow: '0 20px 50px rgba(0, 0, 0, 0.6)',
              objectFit: 'cover',
              border: '1px solid rgba(255, 255, 255, 0.1)',
            }}
          />
        ) : (
          <div style={{
            width: '280px',
            height: '280px',
            borderRadius: '24px',
            boxShadow: '0 20px 50px rgba(0, 0, 0, 0.6)',
            background: 'linear-gradient(135deg, #2c1a4d 0%, #0f0a1c 100%)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            border: '1px solid rgba(255, 255, 255, 0.1)',
          }}>
            <svg width="80" height="80" viewBox="0 0 24 24" fill="none" stroke="rgba(255, 255, 255, 0.3)" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
              <path d="M9 18V5l12-2v13"></path>
              <circle cx="6" cy="18" r="3"></circle>
              <circle cx="18" cy="16" r="3"></circle>
            </svg>
          </div>
        )}
        <h1 style={{
          fontFamily: "'Barlow Condensed', sans-serif",
          fontSize: '52px',
          fontWeight: 800,
          color: '#ffffff',
          marginTop: '32px',
          marginBottom: '0px',
          textAlign: 'center',
          letterSpacing: '1.5px',
          textTransform: 'uppercase',
          textShadow: '0 4px 12px rgba(0, 0, 0, 0.5)',
          width: '100%',
          whiteSpace: 'nowrap',
          overflow: 'hidden',
          textOverflow: 'ellipsis',
        }}>
          {songTitle || 'Untitled Track'}
        </h1>
        <p style={{
          fontFamily: "'JetBrains Mono', monospace",
          fontSize: '26px',
          color: '#a0a0ab',
          marginTop: '10px',
          marginBottom: '0px',
          textAlign: 'center',
          textShadow: '0 2px 6px rgba(0, 0, 0, 0.5)',
          width: '100%',
          whiteSpace: 'nowrap',
          overflow: 'hidden',
          textOverflow: 'ellipsis',
        }}>
          {artistName || 'Unknown Artist'}
        </p>
      </div>

      {/* 2. Synced Lyrics Scrolling Viewport */}
      <div style={{
        position: 'absolute',
        top: '620px',
        bottom: '220px',
        left: '60px',
        right: '60px',
        overflow: 'hidden',
        zIndex: 10,
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'flex-start',
        justifyContent: 'flex-start',
      }}>
        {/* Scrollable Container */}
        <div style={{
          transform: `translateY(${translateY}px)`,
          width: '100%',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'flex-start',
        }}>
          {lines.map((_, index) => {
            const distance = Math.abs(index - scrollProgress);
            
            // Calculate opacity and scale based on index distance from scrollProgress
            let opacity = 0;
            let scale = 0.8;
            
            if (distance < 2.5) {
              if (distance === 0) {
                opacity = 1;
                scale = 1;
              } else if (distance < 1) {
                opacity = 1 - distance * 0.65; // goes from 1 to 0.35
                scale = 1 - distance * 0.12;  // goes from 1 to 0.88
              } else if (distance < 2) {
                const t = distance - 1;
                opacity = 0.35 - t * 0.20;     // goes from 0.35 to 0.15
                scale = 0.88 - t * 0.08;      // goes from 0.88 to 0.80
              } else {
                const t = distance - 2;
                opacity = 0.15 - t * 0.30;     // goes from 0.15 to 0.0 (faded out completely at distance = 2.5)
                scale = 0.80 - t * 0.10;
              }
            }

            const isActive = index === activeLineIndex;

            if (opacity <= 0.01) return null;

            const lineWords = words.filter(w => w.lineIndex === index);

            return (
              <div
                key={index}
                style={{
                  height: `${lineSpacing}px`,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'flex-start',
                  opacity,
                  transform: `scale(${scale})`,
                  transformOrigin: 'left center',
                  width: '100%',
                  boxSizing: 'border-box',
                  paddingLeft: '40px',
                }}
              >
                {/* Always render tokenized syllables to preserve active highlights for preceding lines */}
                <div style={{
                  fontSize: isActive ? '52px' : '44px',
                  fontWeight: isActive ? 900 : 700,
                  lineHeight: 1.4,
                  letterSpacing: '0.5px',
                  textAlign: 'left',
                  transition: 'font-size 0.2s ease, font-weight 0.2s ease',
                }}>
                  {lineWords.map((wordToken, idx) => {
                    const shouldPulse = isActive && isPulseSyncEnabled && 
                                        wordToken.groupId && 
                                        activeHighlightGroupId === wordToken.groupId &&
                                        (currentTime >= (lines[wordToken.lineIndex]?.timestamp || 0) + wordToken.timeOffset);

                    const isLast = idx === lineWords.length - 1;
                    const spaceGlue = !isLast && !wordToken.noSpaceAfter ? ' ' : '';
                    const isPrecededByGlue = idx > 0 && !!lineWords[idx - 1].noSpaceAfter;
                    const isGluedToNext = !!wordToken.noSpaceAfter;

                    return (
                      <React.Fragment key={wordToken.id}>
                        <span
                          className={shouldPulse ? 'animate-sync-pulse' : ''}
                          style={{
                            ...getWordStyle(wordToken, isPrecededByGlue, isGluedToNext),
                            animationDuration: shouldPulse ? '1.2s' : undefined,
                          }}
                        >
                          {wordToken.word.toUpperCase()}
                        </span>
                        {spaceGlue}
                      </React.Fragment>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* 3. Bottom Status Bar Info */}
      <div style={{
        position: 'absolute',
        bottom: '60px',
        left: '60px',
        right: '60px',
        display: 'flex',
        justifyContent: 'space-between',
        fontSize: '18px',
        color: '#444455',
        fontWeight: 'bold',
        fontFamily: "'Barlow Condensed', sans-serif",
        borderTop: '1px solid #11111a',
        paddingTop: '20px',
        zIndex: 10,
      }}>
        <span>RHYMEFORGE LYRICS CANVAS // REELS_1080x1920</span>
        <span>TIME: {currentTime.toFixed(2)}s</span>
      </div>
    </div>
  );
};
