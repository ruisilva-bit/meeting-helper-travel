import { loadAirports } from './airports.js';
import { nearestAirport, climatePoint } from './geo.js';
import { estimateLeg, sumLegs, formatDuration, formatRange } from './flight.js';
import { geocode, fetchClimate, fetchSea, fetchExtras } from './api.js';
import { loadStations, nearestStation, stationMonths } from './normals.js';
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
let stations = [];
let climate = null; // { place, status, months, coastal, source }

const $ = sel => document.querySelector(sel);
const el = (tag, props = {}, ...children) => {
  const node = Object.assign(document.createElement(tag), props);
  for (const c of children) if (c != null) node.append(c);
  return node;
};
const placeLabel = p => [p.name, p.admin1 && p.admin1 !== p.name ? p.admin1 : null, p.country].filter(Boolean).join(', ');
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

/* ---------- climate section ---------- */

const SOURCE_LABEL = {
  W: 'normais oficiais OMM 1991–2020',
  G: 'médias 1991–2020 (NOAA GHCN)',
};

function loadClimate(place) {
  const point = climatePoint(place, airports);
  const lookup = { ...point, elevation: place.area ? null : place.elevation };
  const found = nearestStation(lookup, stations);
  const entry = { place, status: 'loading', months: null, coastal: false, source: null };
  climate = entry;
  const update = () => { if (climate === entry) renderClimate(); };

  if (found) {
    entry.status = 'ok';
    entry.months = stationMonths(found.station);
    entry.source = { kind: found.station.src, name: found.station.name, distanceKm: found.distanceKm };
    update();
    fetchSea(point).then(sea => {
      if (!sea) return;
      entry.coastal = true;
      entry.months = entry.months.map((m, i) => ({ ...m, sea: sea[i] }));
      update();
    });
    fetchExtras(point).then(extras => {
      if (!extras) return;
      entry.sunFromModel = entry.months.some((m, i) => m.sunHours == null && extras[i].sunHours != null);
      entry.months = entry.months.map((m, i) => ({ ...m, humidity: extras[i].humidity, windMax: extras[i].windMax, sunHours: m.sunHours ?? extras[i].sunHours }));
      update();
    });
  } else {
    update();
    fetchClimate({ ...place, ...point })
      .then(data => Object.assign(entry, { status: 'ok', months: data.months.map(m => ({ ...m, rainProb: null })), coastal: data.coastal, source: { kind: 'model' } }))
      .catch(() => { entry.status = 'error'; })
      .finally(update);
  }
}

function monthTitle(m, result) {
  const lines = [
    `${MONTHS[m.month - 1]}: ${LEVEL_LABEL[result.level]}`,
    m.tMin != null && m.tMax != null ? `${Math.round(m.tMin)} a ${Math.round(m.tMax)} °C` : null,
    m.sea != null ? `mar ${Math.round(m.sea)} °C` : null,
    m.rainMm != null ? `chuva ${m.rainMm} mm` + (m.rainDays != null ? ` · ${Math.round(m.rainDays)} dias` : '') : null,
    m.sunHours != null ? `sol ${m.sunHours} h/dia` : null,
    ...result.notes.map(n => `• ${n}`),
  ];
  return lines.filter(Boolean).join('\n');
}

const modelFields = (sun, sea) => {
  const f = [sun && 'sol', sea && 'mar', 'humidade', 'vento'].filter(Boolean);
  const text = `${f.slice(0, -1).join(', ')} e ${f.at(-1)}`;
  return text[0].toUpperCase() + text.slice(1);
};

// 'PARIS_MONTSOURIS' -> 'Paris Montsouris'
const stationName = name => {
  const spaced = name.replace(/_/g, ' ');
  return spaced === spaced.toUpperCase() ? spaced.toLowerCase().replace(/(^|[\s\-/(])\p{L}/gu, c => c.toUpperCase()) : spaced;
};

function sourceLine(source, { sunFromModel, coastal }) {
  if (source.kind === 'model') return 'Fonte: estimativa por modelo (Open-Meteo, últimos anos) — não há estação meteorológica perto.';
  return `Fonte: estação ${stationName(source.name)} (${Math.round(source.distanceKm)} km) · ${SOURCE_LABEL[source.kind]}. ${modelFields(sunFromModel, coastal)}: Open-Meteo (modelo).`;
}

function renderClimate() {
  const box = $('#climate-result');
  if (!climate) { box.replaceChildren(el('p', { className: 'muted', textContent: 'Escolha um destino para ver o clima.' })); return; }
  const { place, status } = climate;
  const title = el('h3', { textContent: `${place.name} · ${MONTHS[state.month - 1]}` });
  if (status === 'loading') { box.replaceChildren(title, el('p', { className: 'muted', textContent: 'a carregar clima…' })); return; }
  if (status === 'error') { box.replaceChildren(title, el('p', { className: 'muted', textContent: 'clima indisponível (tente escolher o destino de novo daqui a um minuto)' })); return; }

  const { months, coastal, source } = climate;
  const m = months[state.month - 1];
  const rainDays = m.rainDays != null ? `${Math.round(m.rainDays)} dias c/ chuva (${Math.round(m.rainProb * 100)}%)` : null;
  const fact = (icon, text) => (text == null ? null : el('span', { textContent: `${icon} ${text}` }));
  const facts = el('div', { className: 'facts' },
    fact('🌡', m.tMin != null && m.tMax != null ? `${Math.round(m.tMin)} a ${Math.round(m.tMax)} °C` : null),
    coastal && m.sea != null ? fact('🌊', `mar ${Math.round(m.sea)} °C`) : null,
    fact('☔', m.rainMm != null ? [`${m.rainMm} mm/mês`, rainDays].filter(Boolean).join(' · ') : null),
    fact('☀', m.sunHours != null ? `${m.sunHours} h sol/dia` : null),
    fact('💧', m.humidity != null ? `humidade ${m.humidity}%` : null),
    fact('💨', m.windMax != null ? `vento até ${m.windMax} km/h` : null),
  );

  const useDays = source.kind !== 'model';
  const strip = el('div', { className: 'months', role: 'group', ariaLabel: 'Melhor altura para viajar' });
  months.forEach(mm => {
    const result = scoreMonth(mm, state.profile, { rainDays: useDays });
    const b = el('button', { type: 'button', className: result.level + (mm.month === state.month ? ' selected' : ''), textContent: MONTH_INITIALS[mm.month - 1], title: monthTitle(mm, result) });
    b.addEventListener('click', () => setMonth(mm.month));
    strip.append(b);
  });

  box.replaceChildren(title, facts, strip,
    el('div', { className: 'legend', textContent: `Melhor altura · ${PROFILES[state.profile]} · 🟩 bom 🟨 razoável 🟥 a evitar (passe o rato para detalhes)` }),
    el('div', { className: 'source', textContent: sourceLine(source, climate) }));
}

/* ---------- flight section ---------- */

function legEstimate(i) {
  const from = fromOf(i);
  const leg = state.legs[i];
  if (!from || !leg.to) return null;
  const a = nearestAirport(from, airports);
  const b = nearestAirport(leg.to, airports);
  return { a, b, est: estimateLeg(a.airport, b.airport, leg.stops) };
}

function flightLine(i) {
  const leg = state.legs[i];
  const r = legEstimate(i);
  if (!r) return el('div', { className: 'flight muted', textContent: 'Escolha o destino.' });
  const { a, b, est } = r;
  // Countries, islands and regions are centred far from their airport by nature.
  const far = [[fromOf(i), a], [leg.to, b]].filter(([place, x]) => !place.area && x.distanceKm > FAR_AIRPORT_KM).map(([, x]) => x)
    .map(x => `${x.airport.iata} a ${Math.round(x.distanceKm)} km`);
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
    renderFlights();
  });

  return el('div', { className: 'flight' }, codes, times, select, warn, el('span', { className: 'muted', textContent: `${est.distanceKm.toLocaleString('pt-PT')} km` }));
}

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
      ? cityInput(state.origin, place => { state.origin = place; renderFlights(); })
      : el('span', { className: 'fixed-origin', textContent: fromOf(i) ? placeLabel(fromOf(i)) : '…' });
    const dest = cityInput(leg.to, place => { leg.to = place; renderLegs(); });
    const remove = i > 0 ? el('button', { type: 'button', className: 'remove', title: 'Remover trajeto', textContent: '×' }) : null;
    remove?.addEventListener('click', () => { state.legs.splice(i, 1); renderLegs(); });

    list.append(el('li', { className: 'leg' },
      el('div', { className: 'route' }, origin, el('span', { className: 'arrow', textContent: '→' }), dest, remove),
      resultsBox(i)));
  });
  renderFlights();
}

function renderFlights() {
  document.querySelectorAll('.results').forEach(box => box.replaceChildren(flightLine(Number(box.dataset.leg))));
  state.legs.forEach((leg, i) => {
    const fixed = document.querySelectorAll('.leg')[i]?.querySelector('.fixed-origin');
    if (fixed) fixed.textContent = fromOf(i) ? placeLabel(fromOf(i)) : '…';
  });
  const estimates = state.legs.map((_, i) => legEstimate(i)?.est ?? null);
  const total = $('#total');
  if (estimates.filter(Boolean).length >= 2) {
    const { minMin, maxMin } = sumLegs(estimates);
    total.replaceChildren('Total em viagem: ', el('b', { textContent: formatRange(minMin, maxMin) }));
    total.hidden = false;
  } else {
    total.hidden = true;
  }
}

function setMonth(month) {
  state.month = month;
  $('#month').value = String(month);
  renderClimate();
}

async function init() {
  MONTHS.forEach((name, i) => $('#month').append(el('option', { value: String(i + 1), textContent: name[0].toUpperCase() + name.slice(1) })));
  $('#month').value = String(state.month);
  $('#month').addEventListener('change', e => setMonth(Number(e.target.value)));

  for (const [key, label] of Object.entries(PROFILES)) $('#profile').append(el('option', { value: key, textContent: label }));
  $('#profile').value = state.profile;
  $('#profile').addEventListener('change', e => { state.profile = e.target.value; renderClimate(); });

  $('#add-leg').addEventListener('click', () => {
    state.legs.push({ to: null, stops: 'auto' });
    renderLegs();
    const inputs = document.querySelectorAll('.leg')[state.legs.length - 1]?.querySelectorAll('input');
    inputs?.[inputs.length - 1]?.focus();
  });

  const [airportsJson, climateJson] = await Promise.all([
    fetch('data/airports.json').then(r => r.json()),
    fetch('data/climate.json').then(r => r.json()),
  ]);
  airports = loadAirports(airportsJson);
  stations = loadStations(climateJson);

  $('#climate-city').replaceChildren(cityInput(null, place => {
    loadClimate(place);
    if (!state.legs[0].to) { state.legs[0].to = place; renderLegs(); }
  }));
  renderClimate();
  renderLegs();
  $('#climate-city input').focus();
}

init().catch(() => {
  document.querySelector('main').prepend(el('p', { className: 'warn', textContent: 'Não foi possível carregar os dados da página. Recarregue.' }));
});
