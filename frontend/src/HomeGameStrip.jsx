import React, { useState } from 'react';
import './home-game-strip.css';

const labels = { snake: 'Saanp Seedhi' };

export default function HomeGameStrip({ games, play }) {
  const [paused, setPaused] = useState(false);
  return (
    <section className="sp-home-game-strip" aria-label="Quick game navigation">
      <div className="sp-home-game-window">
        <div className={'sp-home-game-track' + (paused ? ' is-paused' : '')}>
          {[0, 1, 2].map(copy => (
            <div key={copy} className="sp-home-game-group" aria-hidden={copy ? true : undefined}>
              {games.map(([name, route, key], index) => (
                <button key={key} type="button" tabIndex={copy ? -1 : 0}
                  className="sp-home-game-item" aria-label={name}
                  style={{ '--sp-game-order': index }}
                  onClick={() => play(route, key)}>
                  <span className="sp-home-game-ring">
                    <span className={'sp-home-game-picture sp-home-game-picture-' + key}>
                      <picture><source srcSet={'/images/game-icons/' + key + '.webp'} type="image/webp" /><img src={'/images/game-icons/' + key + '.png'} alt="" width="256" height="256" decoding="async" draggable="false" /></picture>
                    </span>
                  </span>
                  <span className="sp-home-game-label">{labels[key] || name}</span>
                </button>
              ))}
            </div>
          ))}
        </div>
      </div>
      <button type="button" className="sp-home-game-pause" aria-label={paused ? 'Resume automatic game scrolling' : 'Pause automatic game scrolling'}
        aria-pressed={paused} onClick={() => setPaused(v => !v)} title={paused ? 'Resume' : 'Pause'}>
        {paused ? '▶' : 'Ⅱ'}
      </button>
    </section>
  );
}
