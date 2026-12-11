import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { Window } from 'happy-dom';

const source = await readFile(new URL('../dist/tv-now-playing-card.js', import.meta.url), 'utf8');
const window = new Window();

before(() => {
  window.console.info = () => {};
  // happy-dom fires an error event as soon as an image gets a src. A real browser loads it. Keep the src quiet
  // here (read it back with img.src), and let the tests that need a load or an error call onload or onerror.
  Object.defineProperty(window.HTMLImageElement.prototype, 'src', {
    get() {
      return this._src ?? '';
    },
    set(value) {
      this._src = value; // Not an attribute: happy-dom fires the error event on a src attribute.
    },
  });
  window.eval(source);
});

after(() => window.happyDOM.close());

const render = (state, attributes) => {
  const card = window.document.createElement('tv-now-playing-card');
  card.setConfig({ entity: 'var.tv' });
  window.document.body.appendChild(card);
  card.hass = { states: { 'var.tv': { state, attributes, last_updated: String(Math.random()) } } };
  return card.shadowRoot;
};

const text = (root, selector) => root.querySelector(selector)?.textContent.trim();

test('needs an entity', () => {
  const card = window.document.createElement('tv-now-playing-card');
  assert.throws(() => card.setConfig({}), /Set entity/);
});

test('shows app, title, series and episode for Plex', () => {
  const root = render('playing', {
    app_name: 'Plex',
    media_title: 'Malware',
    media_series_title: 'VisionQuest',
    media_season: 1,
    media_episode: 4,
    media_duration: 2889,
    media_position: 2727,
    media_position_updated_at: new Date().toISOString(),
    entity_picture: '/api/media_player_proxy/x',
  });
  assert.equal(text(root, '.app span'), 'Plex');
  assert.equal(text(root, '.badge'), 'Playing');
  assert.equal(text(root, '.title'), 'Malware');
  assert.equal(text(root, '.sub'), 'VisionQuest · S1E4');
  assert.match(text(root, '.time'), /^45:2\d \/ 48:09$/);
  assert.match(root.querySelector('.bg').getAttribute('style'), /media_player_proxy/);
});

test('shows the app name once when there is no title', () => {
  const root = render('playing', { app_name: 'Netflix' });
  assert.equal(text(root, '.title'), 'Netflix');
  assert.equal(text(root, '.app span'), '');
  assert.equal(root.querySelector('.bar'), null);
  assert.match(root.querySelector('.bg').getAttribute('style'), /#e50914/);
});

test('does not move the progress while paused', () => {
  const root = render('paused', {
    app_name: 'YouTube',
    media_title: 'Video',
    media_duration: 600,
    media_position: 120,
    media_position_updated_at: new Date(Date.now() - 60_000).toISOString(),
  });
  assert.equal(text(root, '.badge'), 'Paused');
  assert.equal(text(root, '.time'), '2:00 / 10:00');
});

test('no longer reads the old app attribute', () => {
  const root = render('playing', { app: 'Plex', friendly_name: 'Living room TV', media_title: 'A' });
  assert.equal(text(root, '.app span'), 'Living room TV');
});

test('works with a media_player entity (app_name instead of app)', () => {
  const root = render('playing', {
    app_name: 'Spotify',
    media_title: 'Toxicity',
    media_artist: 'System Of A Down',
    friendly_name: 'TV (Cast)',
  });
  assert.equal(text(root, '.app span'), 'Spotify');
  assert.equal(text(root, '.sub'), 'System Of A Down');
});

test('falls back to the entity name when there is no app', () => {
  const root = render('playing', { friendly_name: 'Living room TV' });
  assert.equal(text(root, '.title'), 'Living room TV');
});

test('escapes text from the entity', () => {
  const root = render('playing', { app_name: 'Plex', media_title: '<img src=x onerror=alert(1)>' });
  assert.equal(root.querySelector('.title img'), null);
  assert.equal(text(root, '.title'), '<img src=x onerror=alert(1)>');
});

test('renders again when the config changes and the state does not', () => {
  const card = window.document.createElement('tv-now-playing-card');
  const hass = {
    states: {
      'var.tv': { state: 'playing', attributes: { app_name: 'Plex', entity_picture: '/x' }, last_updated: 'same' },
    },
  };
  card.setConfig({ entity: 'var.tv', height: 150 });
  window.document.body.appendChild(card);
  card.hass = hass;
  assert.match(card.shadowRoot.querySelector('style').textContent, /min-height: 150px/);
  card.setConfig({ entity: 'var.tv', height: 300 });
  card.hass = hass;
  assert.match(card.shadowRoot.querySelector('style').textContent, /min-height: 300px/);
});

test('an app named like an Object property gets the default icon', () => {
  const root = render('playing', { app_name: 'constructor', media_title: 'A' });
  assert.equal(root.querySelector('.app ha-icon').getAttribute('icon'), 'mdi:television-play');
});

test('a cover URL cannot add CSS', () => {
  const root = render('playing', { app_name: 'Plex', media_title: 'A', entity_picture: "x');background:red;--a:('" });
  const bg = root.querySelector('.bg');
  assert.equal(bg.style.background, '');
  assert.doesNotMatch(bg.getAttribute('style') ?? '', /red/);
});

test('the card picker gets an entity to start with', () => {
  const Card = window.customElements.get('tv-now-playing-card');
  const states = {
    'var.other': { attributes: {} },
    'media_player.tv': { attributes: {} },
    'var.tv': { attributes: { app_name: 'Plex' } },
  };
  assert.equal(Card.getStubConfig({ states }).entity, 'var.tv');
  delete states['var.tv'];
  assert.equal(Card.getStubConfig({ states }).entity, 'media_player.tv');
  assert.equal(Card.getStubConfig({ states: {} }).entity, '');
});

test('the state pill has an icon for playing and paused only', () => {
  const icon = (state) => render(state, { app_name: 'Plex' }).querySelector('.badge ha-icon')?.getAttribute('icon');
  assert.equal(icon('playing'), 'mdi:play');
  assert.equal(icon('paused'), 'mdi:pause');
  assert.equal(icon('idle'), undefined);
  assert.equal(icon('unavailable'), undefined);
});

test('layout poster shows the cover as a thumbnail, layout cover fills the card', () => {
  const attributes = { app_name: 'Plex', media_title: 'A', entity_picture: '/api/media_player_proxy/x' };
  const make = (layout) => {
    const card = window.document.createElement('tv-now-playing-card');
    card.setConfig({ entity: 'var.tv', ...(layout && { layout }) });
    window.document.body.appendChild(card);
    card.hass = { states: { 'var.tv': { state: 'playing', attributes, last_updated: String(Math.random()) } } };
    return card.shadowRoot;
  };
  assert.match(make().querySelector('.art img').src, /media_player_proxy/);
  assert.match(make('poster').querySelector('.art img').src, /media_player_proxy/);
  const cover = make('cover');
  assert.equal(cover.querySelector('.art'), null);
  assert.match(cover.querySelector('.bg').getAttribute('style'), /media_player_proxy/);
});

test('layout cover shows the cover from cover_position down, 55 by default', () => {
  const attributes = { app_name: 'Plex', media_title: 'A', entity_picture: '/x' };
  const position = (config) => {
    const card = window.document.createElement('tv-now-playing-card');
    card.setConfig({ entity: 'var.tv', layout: 'cover', ...config });
    window.document.body.appendChild(card);
    card.hass = { states: { 'var.tv': { state: 'playing', attributes, last_updated: String(Math.random()) } } };
    return card.shadowRoot.querySelector('style').textContent.match(/background: center (\d+)%/)[1];
  };
  assert.equal(position(), '55');
  assert.equal(position({ cover_position: 10 }), '10');
  assert.equal(position({ cover_position: 0 }), '0');
});

test('an invalid cover_position falls back to 55, a number or a percentage is kept', () => {
  const attributes = { app_name: 'Plex', media_title: 'A', entity_picture: '/x' };
  const position = (cover_position) => {
    const card = window.document.createElement('tv-now-playing-card');
    card.setConfig({ entity: 'var.tv', layout: 'cover', cover_position });
    window.document.body.appendChild(card);
    card.hass = { states: { 'var.tv': { state: 'playing', attributes, last_updated: String(Math.random()) } } };
    return card.shadowRoot.querySelector('style').textContent.match(/background: center (\d+)%/)[1];
  };
  assert.equal(position('55%'), '55');
  assert.equal(position('20'), '20');
  assert.equal(position('abc'), '55');
  assert.equal(position(null), '55');
});

test('the cover box takes the shape of the image once it has loaded', () => {
  const root = render('playing', { app_name: 'Plex', media_title: 'A', entity_picture: '/x' });
  const img = root.querySelector('.art img');
  Object.defineProperty(img, 'naturalWidth', { value: 600 });
  Object.defineProperty(img, 'naturalHeight', { value: 600 });
  img.onload();
  assert.equal(root.querySelector('.art').style.getPropertyValue('--ar'), '600 / 600');
});

test('a cover that fails to load gives the app colour and no cover box', () => {
  const root = render('playing', { app_name: 'Plex', media_title: 'A', entity_picture: '/gone' });
  root.querySelector('.art img').onerror();
  assert.equal(root.querySelector('.art'), null);
  assert.match(root.querySelector('.bg').getAttribute('style'), /linear-gradient/);
});

test('the cover shape is kept when the card renders again', () => {
  const card = window.document.createElement('tv-now-playing-card');
  card.setConfig({ entity: 'var.tv' });
  window.document.body.appendChild(card);
  const state = (n) => ({
    states: {
      'var.tv': { state: 'playing', attributes: { app_name: 'Plex', entity_picture: '/sq' }, last_updated: String(n) },
    },
  });
  card.hass = state(1);
  const img = card.shadowRoot.querySelector('.art img');
  Object.defineProperty(img, 'naturalWidth', { value: 500 });
  Object.defineProperty(img, 'naturalHeight', { value: 500 });
  img.onload();
  card.hass = state(2);
  assert.equal(card.shadowRoot.querySelector('.art').style.getPropertyValue('--ar'), '500 / 500');
});

test('the progress does not move while paused', () => {
  const card = window.document.createElement('tv-now-playing-card');
  card.setConfig({ entity: 'var.tv' });
  window.document.body.appendChild(card);
  const attributes = {
    app_name: 'Plex',
    media_title: 'A',
    media_duration: 600,
    media_position: 100,
    media_position_updated_at: new Date().toISOString(),
  };
  card.hass = { states: { 'var.tv': { state: 'paused', attributes, last_updated: '1' } } };
  const before = card.shadowRoot.querySelector('.time').textContent;
  card.shadowRoot.querySelector('.time').textContent = 'stale';
  card._tick();
  assert.equal(card.shadowRoot.querySelector('.time').textContent, 'stale', before);
});
