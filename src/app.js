import { loadAirports } from './airports.js';
import { nearestAirport, climatePoint } from './geo.js';
import { estimateLeg, sumLegs, formatDuration, formatRange } from './flight.js';
import { geocode, fetchClimate, ClimateUnavailable } from './api.js';
import { scoreMonth, PROFILES } from './score.js';

const MONTHS = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
const MONTH_INITIALS = ['J', 'F', 'M', 'A', 'M', 'J', 'J', 'A', 'S', 'O', 'N', 'D'];
const LEVEL_LABEL = { bom: 'bom', razoavel: 'razoável', evitar: 'a evitar' };
const LISBOA = { name: 'Lisboa', country: 'Portugal', admin1: 'Lisboa', lat: 38.7167, lon: -9.1333, area: false };
const FAR_AIRPORT_KM = 100;

const state = {
  month: new Date().getMonth() + 1,
  profile: 'praia',
  origin: LISBOA,
  legs: [{ to: null, stops: 'auto' }],
};
let airports = [];
const climates = new Map(); // key -> { status: 'loading'|'ok'|'error', data }

const $ = sel => document.querySelector(sel);
const el = (tag, props = {}, ...children) => {
  const node = Object.assign(document.createElement(tag), props);
  for (const c of children) if (c != null) node.append(c);
  return node;
};
const placeLabel = p => [p.name, p.admin1 && p.admin1 !== p.name ? p.admin1 : null, p.country].filter(Boolean).join(', ');
const climateKey = p => `${p.lat.toFixed(2)},${p.lon.toFixed(2)}`;
const fromOf = i => (i === 0 ? state.origin : state.legs[i - 1].to);

/* ---------- city input with autocomplete ---------- */

function cityInput(initial, onPick) {
  const input = el('input', { type: 'text', placeholder: 'Cidade ou destino…', value: initial ? placeLabel(initial) : '', autocomplete: 'off', spellcheck: false });
  const list = el('ul', { className: 'suggestions', hidden: true });
  let results = [];
  let active = 0;
  let timer = null;
  let requestId = 0;
  let current = initial;

  const close = () => { list.hidden = true; };
  const pick = place => {
    current = place;
    input.value = placeLabel(place);
    close();
    onPick(place);
  };
  const show = () => {
    list.replaceChildren();
    if (!results.length) {
      list.append(el('li', { className: 'empty', textContent: 'sem resultados' }));
    } else {
      results.forEach((p, i) => {
        const li = el('li', {}, p.name, ' ', el('small', { textContent: [p.admin1 !== p.name ? p.admin1 : '', p.country].filter(Boolean).join(', ') }));
        li.setAttribute('aria-selected', String(i === active));
        li.addEventListener('mousedown', e => { e.preventDefault(); pick(p); });
        list.append(li);
      });
    }
    list.hidden = false;
  };

  input.addEventListener('input', () => {
    clearTimeout(timer);
    const q = input.value;
    if (q.trim().length < 2) { close(); return; }
    timer = setTimeout(async () => {
      const id = ++requestId;
      try {
        const found = await geocode(q);
        if (id !== requestId) return; // a newer search has started
        results = found;
        active = 0;
        show();
      } catch {
        if (id === requestId) { results = []; show(); }
      }
    }, 200);
  });
  input.addEventListener('keydown', e => {
    if (list.hidden || !results.length) return;
    if (e.key === 'ArrowDown') { active = (active + 1) % results.length; show(); e.preventDefault(); }
    else if (e.key === 'ArrowUp') { active = (active - 1 + results.length) % results.length; show(); e.preventDefault(); }
    else if (e.key === 'Enter') { pick(results[active]); e.preventDefault(); }
    else if (e.key === 'Escape') close();
  });
  input.addEventListener('blur', () => {
    // Text not picked from the list must not look like the active place.
    requestId++;
    clearTimeout(timer);
    close();
    input.value = current ? placeLabel(current) : '';
  });
  input.addEventListener('focus', () => input.select());

  return el('div', { className: 'city' }, input, list);
}

/* ---------- climate ---------- */

function loadClimate(place) {
  const point = climatePoint(place, airports);
  const key = climateKey(place);
  if (climates.has(key) && climates.get(key).status !== 'error') return; // errors retry on next pick
  climates.set(key, { status: 'loading' });
  fetchClimate({ ...place, ...point })
    .then(data => climates.set(key, { status: 'ok', data }))
    .catch(err => climates.set(key, { status: 'error', error: err instanceof ClimateUnavailable ? err : new ClimateUnavailable(err) }))
    .finally(renderResults);
}

function monthTitle(m, result) {
  const lines = [
    `${MONTHS[m.month - 1]}: ${LEVEL_LABEL[result.level]}`,
    m.tMin != null && m.tMax != null ? `${Math.round(m.tMin)}–${Math.round(m.tMax)} °C` : null,
    m.sea != null ? `mar ${Math.round(m.sea)} °C` : null,
    m.rainMm != null ? `chuva ${m.rainMm} mm` : null,
    m.sunHours != null ? `sol ${m.sunHours} h/dia` : null,
    ...result.notes.map(n => `• ${n}`),
  ];
  return lines.filter(Boolean).join('\n');
}

function climateBlock(place) {
  const entry = climates.get(climateKey(place));
  const title = el('h3', { textContent: `${place.name} · ${MONTHS[state.month - 1]}` });
  if (!entry || entry.status === 'loading') return el('div', { className: 'climate' }, title, el('p', { className: 'muted', textContent: 'a carregar clima…' }));
  if (entry.status === 'error') return el('div', { className: 'climate' }, title, el('p', { className: 'muted', textContent: 'clima indisponível (tente de novo daqui a um minuto)' }));

  const { months, coastal } = entry.data;
  const m = months[state.month - 1];
  const fact = (icon, text) => (text == null ? null : el('span', { textContent: `${icon} ${text}` }));
  const facts = el('div', { className: 'facts' },
    fact('🌡', m.tMin != null && m.tMax != null ? `${Math.round(m.tMin)}–${Math.round(m.tMax)} °C` : null),
    coastal && m.sea != null ? fact('🌊', `mar ${Math.round(m.sea)} °C`) : null,
    fact('☔', m.rainMm != null ? `${m.rainMm} mm/mês · ${Math.round((m.rainProb ?? 0) * 100)}% dias c/ chuva` : null),
    fact('☀', m.sunHours != null ? `${m.sunHours} h sol/dia` : null),
    fact('💧', m.humidity != null ? `humidade ${m.humidity}%` : null),
    fact('💨', m.windMax != null ? `vento até ${m.windMax} km/h` : null),
  );

  const strip = el('div', { className: 'months', role: 'group', ariaLabel: 'Melhor altura para viajar' });
  months.forEach(mm => {
    const result = scoreMonth(mm, state.profile);
    const b = el('button', { type: 'button', className: result.level + (mm.month === state.month ? ' selected' : ''), textContent: MONTH_INITIALS[mm.month - 1], title: monthTitle(mm, result) });
    b.addEventListener('click', () => setMonth(mm.month));
    strip.append(b);
  });

  return el('div', { className: 'climate' }, title, facts, strip,
    el('div', { className: 'legend', textContent: `Melhor altura · ${PROFILES[state.profile]} · 🟩 bom 🟨 razoável 🟥 a evitar (passe o rato para detalhes)` }));
}

/* ---------- flight ---------- */

function flightLine(i) {
  const from = fromOf(i);
  const leg = state.legs[i];
  if (!from || !leg.to) return el('div', { className: 'flight muted', textContent: 'Escolha o destino.' });

  const a = nearestAirport(from, airports);
  const b = nearestAirport(leg.to, airports);
  const est = estimateLeg(a.airport, b.airport, leg.stops);
  const far = [a, b].filter(x => x.distanceKm > FAR_AIRPORT_KM).map(x => `${x.airport.iata} a ${Math.round(x.distanceKm)} km`);
  const codes = el('span', { className: 'codes', textContent: `${a.airport.iata} → ${b.airport.iata}` });
  const warn = far.length ? el('span', { className: 'warn', textContent: `aeroporto ${far.join(', ')}` }) : null;

  if (est.sameAirport) return el('div', { className: 'flight' }, codes, el('span', { className: 'muted', textContent: 'mesmo aeroporto' }), warn);

  const stopsLabel = est.stops === 0 ? 'direto' : `${est.stops} escala${est.stops > 1 ? 's' : ''}`;
  const door = est.stops === 0 ? null : el('span', {}, ' · ', el('b', { textContent: formatRange(est.doorMinMin, est.doorMaxMin) }), ' porta a porta');
  const times = el('span', { className: 'times' }, el('b', { textContent: `~${formatDuration(est.airMin)}` }), ' no ar', door, ` (${stopsLabel})`);

  const select = el('select', { title: 'Escalas' });
  for (const [value, label] of [['auto', 'escalas: auto'], ['0', 'direto'], ['1', '1 escala'], ['2', '2 escalas']]) {
    select.append(el('option', { value, textContent: label, selected: String(leg.stops) === value }));
  }
  select.addEventListener('change', () => {
    leg.stops = select.value === 'auto' ? 'auto' : Number(select.value);
    renderResults();
  });

  return el('div', { className: 'flight' }, codes, times, select, warn, el('span', { className: 'muted', textContent: `${est.distanceKm.toLocaleString('pt-PT')} km` }));
}

/* ---------- rendering ---------- */

function resultsBox(i) {
  const box = el('div', { className: 'results' });
  box.dataset.leg = String(i);
  return box;
}

function renderLegs() {
  const list = $('#legs');
  list.replaceChildren();
  state.legs.forEach((leg, i) => {
    const origin = i === 0
      ? cityInput(state.origin, place => { state.origin = place; renderResults(); })
      : el('span', { className: 'fixed-origin', textContent: fromOf(i) ? placeLabel(fromOf(i)) : '…' });
    const dest = cityInput(leg.to, place => {
      leg.to = place;
      loadClimate(place);
      renderLegs();
    });
    const remove = i > 0 ? el('button', { type: 'button', className: 'remove', title: 'Remover trajeto', textContent: '×' }) : null;
    remove?.addEventListener('click', () => { state.legs.splice(i, 1); renderLegs(); });

    list.append(el('li', { className: 'leg' },
      el('div', { className: 'route' }, origin, el('span', { className: 'arrow', textContent: '→' }), dest, remove),
      resultsBox(i)));
  });
  renderResults();
}

function renderResults() {
  document.querySelectorAll('.results').forEach(box => {
    const i = Number(box.dataset.leg);
    const leg = state.legs[i];
    box.replaceChildren(...[flightLine(i), leg?.to ? climateBlock(leg.to) : null].filter(Boolean));
  });
  state.legs.forEach((leg, i) => {
    const fixed = document.querySelectorAll('.leg')[i]?.querySelector('.fixed-origin');
    if (fixed) fixed.textContent = fromOf(i) ? placeLabel(fromOf(i)) : '…';
  });

  const complete = state.legs.filter((leg, i) => leg.to && fromOf(i));
  const total = $('#total');
  if (complete.length >= 2) {
    const estimates = state.legs.map((leg, i) => (leg.to && fromOf(i)
      ? estimateLeg(nearestAirport(fromOf(i), airports).airport, nearestAirport(leg.to, airports).airport, leg.stops)
      : null));
    const { minMin, maxMin } = sumLegs(estimates);
    total.replaceChildren('Total em viagem: ', el('b', { textContent: formatRange(minMin, maxMin) }));
    total.hidden = false;
  } else {
    total.hidden = true;
  }
}

function focusDestination(i) {
  const inputs = document.querySelectorAll('.leg')[i]?.querySelectorAll('input');
  inputs?.[inputs.length - 1]?.focus();
}

function setMonth(month) {
  state.month = month;
  $('#month').value = String(month);
  renderResults();
}

async function init() {
  MONTHS.forEach((name, i) => $('#month').append(el('option', { value: String(i + 1), textContent: name[0].toUpperCase() + name.slice(1) })));
  $('#month').value = String(state.month);
  $('#month').addEventListener('change', e => setMonth(Number(e.target.value)));

  for (const [key, label] of Object.entries(PROFILES)) $('#profile').append(el('option', { value: key, textContent: label }));
  $('#profile').value = state.profile;
  $('#profile').addEventListener('change', e => { state.profile = e.target.value; renderResults(); });

  $('#add-leg').addEventListener('click', () => {
    state.legs.push({ to: null, stops: 'auto' });
    renderLegs();
    focusDestination(state.legs.length - 1);
  });

  airports = loadAirports(await (await fetch('data/airports.json')).json());
  renderLegs();
  focusDestination(0);
}

init();
