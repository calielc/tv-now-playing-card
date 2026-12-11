// tv-now-playing-card: what the living room TV is playing, from var.living_room_tv.
// Cover as the card background, text and progress on top.
// Config: { type: custom:tv-now-playing-card, entity: var.living_room_tv, height: 150, layout: poster | cover, cover_position: 55 }
const VERSION = '0.0.0-dev'; // The release workflow stamps the real version.

const ICONS = {
  Plex: 'mdi:plex',
  YouTube: 'mdi:youtube',
  Netflix: 'mdi:netflix',
  Spotify: 'mdi:spotify',
  'PlayStation 5': 'mdi:sony-playstation',
  'Nintendo Switch': 'mdi:nintendo-switch',
  'Apple TV': 'mdi:apple',
  'Disney+': 'mdi:movie-open-star',
  'Prime Video': 'mdi:filmstrip-box',
  'HDMI 3': 'mdi:video-input-hdmi',
};

// Icon in the state pill. Other states (idle, off, unavailable) get none.
const STATE_ICONS = { playing: 'mdi:play', paused: 'mdi:pause', buffering: 'mdi:dots-horizontal' };

// Background colour per app, used when there is no cover.
const BRANDS = {
  Plex: '#e5a00d',
  YouTube: '#ff0033',
  Netflix: '#e50914',
  Spotify: '#1db954',
  'PlayStation 5': '#0070d1',
  'Nintendo Switch': '#e60012',
  'Apple TV': '#555555',
  'Disney+': '#113ccf',
  'Prime Video': '#00a8e1',
};

const hms = (s) => {
  s = Math.max(0, Math.floor(s));
  const h = Math.floor(s / 3600),
    m = Math.floor((s % 3600) / 60),
    sec = s % 60;
  return `${h ? h + ':' + String(m).padStart(2, '0') : m}:${String(sec).padStart(2, '0')}`;
};

// Own keys only, so an app called "constructor" does not pick up Object.prototype.
const own = (map, key) => (Object.hasOwn(map, key) ? map[key] : undefined);

const esc = (v) =>
  String(v ?? '').replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c],
  );

class TvNowPlayingCard extends HTMLElement {
  setConfig(config) {
    if (!config.entity) throw new Error('Set entity, e.g. var.living_room_tv');
    this._config = { height: 150, layout: 'poster', cover_position: 55, ...config };
    this._key = undefined; // Render again, so a changed config shows even when the state did not change.
    if (!this.shadowRoot) this.attachShadow({ mode: 'open' });
  }

  set hass(hass) {
    this._hass = hass;
    const st = hass.states[this._config.entity];
    const key = st ? st.last_updated : 'none';
    if (key !== this._key) {
      this._key = key;
      this._render(st);
    }
  }

  connectedCallback() {
    this._timer = setInterval(() => this._tick(), 1000);
  }
  disconnectedCallback() {
    clearInterval(this._timer);
  }

  _position(a, state) {
    const dur = Number(a.media_duration) || 0;
    let pos = Number(a.media_position) || 0;
    if (state === 'playing' && a.media_position_updated_at) {
      pos += (Date.now() - new Date(a.media_position_updated_at).getTime()) / 1000;
    }
    return { dur, pos: dur ? Math.min(pos, dur) : pos };
  }

  _tick() {
    const st = this._hass?.states[this._config.entity];
    if (!st || st.state !== 'playing' || !this.shadowRoot) return; // Paused or idle: the position does not move.
    const { dur, pos } = this._position(st.attributes, st.state);
    const fill = this.shadowRoot.querySelector('.fill');
    const time = this.shadowRoot.querySelector('.time');
    if (fill && dur) fill.style.width = `${(pos / dur) * 100}%`;
    if (time && dur) time.textContent = `${hms(pos)} / ${hms(dur)}`;
  }

  _render(st) {
    if (!st) {
      this.shadowRoot.innerHTML = `<ha-card><div style="padding:16px">Entity not found</div></ha-card>`;
      return;
    }
    // `app_name` is the media_player attribute, and the var uses it too. Else the entity name.
    const a = { ...st.attributes, app: st.attributes.app_name || st.attributes.friendly_name };
    const sub = [
      a.media_series_title,
      a.media_season && a.media_episode ? `S${a.media_season}E${a.media_episode}` : '',
      a.media_artist,
      a.media_album_name,
    ]
      .filter(Boolean)
      .join(' · ');
    const { dur, pos } = this._position(a, st.state);
    const pct = dur ? (pos / dur) * 100 : 0;
    const stateIcon = own(STATE_ICONS, st.state);
    const state = st.state.charAt(0).toUpperCase() + st.state.slice(1);
    // With a cover: cover behind a dark shade, full height. Without: the app's colour, compact.
    const cover = !!a.entity_picture;
    const brand = own(BRANDS, a.app) ?? 'var(--primary-color)';
    // The cover URL is set from code below, not written into the HTML, so it cannot break out of url().
    const bg = cover
      ? ''
      : `background:linear-gradient(120deg, ${brand} 0%, color-mix(in srgb, ${brand} 35%, #000) 100%)`;
    const minHeight = cover ? Number(this._config.height) : 0;
    // poster: the whole cover at the left and a blurred copy behind. cover: the cover fills the card.
    const poster = cover && this._config.layout !== 'cover';
    const coverPosition = Number.isFinite(Number.parseFloat(this._config.cover_position))
      ? Number.parseFloat(this._config.cover_position)
      : 55;
    // Without a media title the app name is the title, so it is not shown twice.
    const title = a.media_title || a.app;
    const appLabel = a.media_title ? a.app : '';

    this.shadowRoot.innerHTML = `
      <style>
        ha-card { position: relative; overflow: hidden; min-height: ${minHeight}px; color: #fff; }
        .bg { position: absolute; inset: 0; background: center ${poster ? 50 : coverPosition}% / cover no-repeat;
               ${poster ? 'transform: scale(1.3); filter: blur(12px) brightness(.8) saturate(1.3);' : 'transform: scale(1.05);'} }
        .shade { position: absolute; inset: 0; display: ${cover ? 'block' : 'none'};
                 background: ${
                   poster
                     ? 'linear-gradient(0deg, rgba(0,0,0,.65) 0%, rgba(0,0,0,.4) 50%, rgba(0,0,0,.28) 100%)'
                     : 'linear-gradient(0deg, rgba(0,0,0,.9) 0%, rgba(0,0,0,.55) 45%, rgba(0,0,0,.15) 100%), linear-gradient(90deg, rgba(0,0,0,.45) 0%, rgba(0,0,0,0) 70%)'
                 }; }
        .info { position: relative; padding: 14px 16px; min-height: ${minHeight}px; box-sizing: border-box;
                display: flex; align-items: flex-start; gap: 14px; }
        .art { flex: none; position: relative; height: ${Math.max(minHeight - 28, 0)}px; aspect-ratio: var(--ar, 2 / 3); max-width: 34%;
               border-radius: 6px; overflow: hidden; box-shadow: 0 4px 14px rgba(0,0,0,.55); }
        .art img { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; }
        .main { flex: 1; min-width: 0; align-self: stretch; min-height: ${Math.max(minHeight - 28, 0)}px; display: flex; flex-direction: column; justify-content: space-between; gap: 10px; }
        .top { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 6px 8px; }
        .app { display: flex; align-items: center; gap: 6px; font-size: .85em; font-weight: 500; opacity: .95;
               text-shadow: 0 1px 3px rgba(0,0,0,.6); min-width: 0; max-width: 100%; }
        .app span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
        .app ha-icon { --mdc-icon-size: 18px; flex: none; }
        .badge { flex: none; display: inline-flex; align-items: center; gap: 4px; padding: 3px 10px;
                 border-radius: 12px; font-size: .75em; font-weight: 500; background: rgba(0,0,0,.4);
                 backdrop-filter: blur(6px); -webkit-backdrop-filter: blur(6px); }
        .badge.icon { padding-left: 6px; }
        .badge ha-icon { --mdc-icon-size: 14px; }
        .bottom { display: flex; flex-direction: column; gap: 3px; }
        .title { font-size: 1.3em; font-weight: 600; line-height: 1.2; text-shadow: 0 1px 4px rgba(0,0,0,.7);
                 display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
        .sub { font-size: .9em; opacity: .85; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
               text-shadow: 0 1px 3px rgba(0,0,0,.6); }
        .progress { margin-top: 6px; }
        .bar { height: 4px; border-radius: 2px; background: rgba(255,255,255,.3); overflow: hidden; }
        .fill { height: 100%; border-radius: 2px; background: #fff; transition: width 1s linear; }
        .time { margin-top: 4px; text-align: right; font-size: .75em; opacity: .9; font-variant-numeric: tabular-nums;
                text-shadow: 0 1px 3px rgba(0,0,0,.6); }
      </style>
      <ha-card>
        <div class="bg" style="${bg}"></div>
        <div class="shade"></div>
        <div class="info">
          ${poster ? '<div class="art"><img alt=""></div>' : ''}
          <div class="main">
          <div class="top">
            <div class="app">
              <ha-icon icon="${esc(own(ICONS, a.app) ?? 'mdi:television-play')}"></ha-icon>
              <span>${esc(appLabel)}</span>
            </div>
            ${stateIcon ? `<span class="badge icon"><ha-icon icon="${stateIcon}"></ha-icon>${esc(state)}</span>` : `<span class="badge">${esc(state)}</span>`}
          </div>
          <div class="bottom">
            <div class="title">${esc(title)}</div>
            ${sub ? `<div class="sub">${esc(sub)}</div>` : ''}
            ${
              dur
                ? `<div class="progress"><div class="bar"><div class="fill" style="width:${pct}%"></div></div>
                   <div class="time">${hms(pos)} / ${hms(dur)}</div></div>`
                : ''
            }
          </div>
          </div>
        </div>
      </ha-card>`;
    if (cover) {
      const bgEl = this.shadowRoot.querySelector('.bg');
      bgEl.style.backgroundImage = `url(${JSON.stringify(a.entity_picture)})`;
      // A cover that does not load (a dead link or an expired token): show the app colour and no empty box.
      const failed = () => {
        bgEl.style.background = `linear-gradient(120deg, ${brand} 0%, color-mix(in srgb, ${brand} 35%, #000) 100%)`;
        this.shadowRoot.querySelector('.art')?.remove();
      };
      if (poster) {
        const art = this.shadowRoot.querySelector('.art');
        const img = art.querySelector('img');
        // The box takes the shape of the cover (poster, square game art), and the image cannot make the card taller.
        // The shape is remembered per URL, so a new render does not jump while the image loads again.
        this._ratios ??= new Map();
        const known = this._ratios.get(a.entity_picture);
        if (known) art.style.setProperty('--ar', known);
        img.onload = () => {
          const ratio = `${img.naturalWidth} / ${img.naturalHeight}`;
          this._ratios.set(a.entity_picture, ratio);
          art.style.setProperty('--ar', ratio);
        };
        img.onerror = failed;
        img.src = a.entity_picture;
      } else {
        const probe = new Image();
        probe.onerror = failed;
        probe.src = a.entity_picture;
      }
    }
  }

  // The card picker adds the card with this config: a variable that has an app_name, else the first media player.
  static getStubConfig(hass) {
    const ids = Object.keys(hass?.states ?? {});
    const variable = ids.find((id) => id.startsWith('var.') && hass.states[id].attributes?.app_name !== undefined);
    return { entity: variable ?? ids.find((id) => id.startsWith('media_player.')) ?? '' };
  }

  getCardSize() {
    return 3;
  }
  getGridOptions() {
    return { columns: 'full', rows: 'auto' };
  }
}

if (!customElements.get('tv-now-playing-card')) {
  customElements.define('tv-now-playing-card', TvNowPlayingCard);
  console.info(
    `%c TV-NOW-PLAYING-CARD %c ${VERSION} `,
    'color:#fff;background:#c2410c;font-weight:600',
    'color:#c2410c',
  );
}
window.customCards = window.customCards || [];
window.customCards.push({
  type: 'tv-now-playing-card',
  name: 'TV now playing',
  description: 'Cover as background, title, app and progress from var.living_room_tv',
});
