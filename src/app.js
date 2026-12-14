import { loadAirports } from './airports.js';
import { nearestAirport, climatePoint } from './geo.js';
import { estimateLeg, sumLegs, formatDuration, formatRange } from './flight.js';
import { geocode, fetchClimate, fetchSea, fetchExtras, fetchHolidays } from './api.js';
import { loadStations, nearestStation, stationMonths } from './normals.js';
import { scoreMonth, PROFILES } from './score.js';
import { getMonthHazards } from './hazards.js';
import { interpolateWeeks, firstWeekOfMonth, WEEKS_PER_MONTH, WEEK_MONTH } from './weeks.js';
import { daylightHours } from './daylight.js';

const MONTHS = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
const MONTH_SHORT = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'];
const LEVEL_LABEL = { bom: 'bom', razoavel: 'razoável', evitar: 'a evitar' };
const LISBOA = { name: 'Lisboa', country: 'Portugal', admin1: 'Lisboa', lat: 38.7167, lon: -9.1333, area: false };
const FAR_AIRPORT_KM = 100;

const state = {
  month: new Date().getMonth() + 1,
  week: firstWeekOfMonth(new Date().getMonth() + 1),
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

function groupHolidaysByWeek(holidays) {
  if (!holidays?.length) return null;
  const map = new Map();
  for (const h of holidays) {
    const d = new Date(`${h.date}T00:00:00Z`);
    if (Number.isNaN(d.getTime())) continue;
    const doy = Math.floor((d - Date.UTC(d.getUTCFullYear(), 0, 1)) / 86400000) + 1;
    const week = Math.min(52, Math.floor((doy - 1) / 7) + 1);
    if (!map.has(week)) map.set(week, []);
    const list = map.get(week);
    if (!list.includes(h.name)) list.push(h.name);
  }
  return map;
}

function loadClimate(place) {
  const point = climatePoint(place, airports);
  const lookup = { ...point, elevation: place.area ? null : place.elevation };
  const found = nearestStation(lookup, stations);
  const entry = { place, status: 'loading', months: null, coastal: false, source: null, holidaysByWeek: null };
  climate = entry;
  const update = () => { if (climate === entry) renderClimate(); };

  fetchHolidays(place.countryCode, new Date().getFullYear()).then(holidays => {
    const grouped = groupHolidaysByWeek(holidays);
    if (!grouped) return;
    entry.holidaysByWeek = grouped;
    update();
  });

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

function weekTitle(w, result, hazards = []) {
  const lines = [
    `Semana ${w.week} (${MONTHS[w.month - 1]}): ${LEVEL_LABEL[result.level]} (${result.score}%)`,
    ...hazards.map(h => `⚠ ${h.label} (${h.detail})`),
    w.tMin != null && w.tMax != null ? `${Math.round(w.tMin)} a ${Math.round(w.tMax)} °C` : null,
    w.sea != null ? `mar ${Math.round(w.sea)} °C` : null,
    w.rainMm != null ? `chuva ${w.rainMm} mm` + (w.rainDays != null ? ` · ${Math.round(w.rainDays)} dias` : '') : null,
    w.sunHours != null ? `sol ${w.sunHours} h/dia` : null,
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
  const titleText = `${place.name} · ${MONTHS[state.month - 1]} · semana ${state.week}`;
  if (status === 'loading') { box.replaceChildren(el('h3', { textContent: titleText }), el('p', { className: 'muted', textContent: 'a carregar clima…' })); return; }
  if (status === 'error') { box.replaceChildren(el('h3', { textContent: titleText }), el('p', { className: 'muted', textContent: 'clima indisponível (tente escolher o destino de novo daqui a um minuto)' })); return; }

  const { months, coastal, source } = climate;
  const useDays = source.kind !== 'model';
  const weeks = interpolateWeeks(months);
  const w = weeks[state.week - 1] ?? weeks[0];
  const selectedScore = scoreMonth(w, state.profile, { rainDays: useDays });

  const prevBtn = el('button', { type: 'button', className: 'week-nav', title: 'Semana anterior', textContent: '‹', ariaLabel: 'Semana anterior' });
  prevBtn.addEventListener('click', () => setWeek(((state.week - 2 + 52) % 52) + 1));
  const nextBtn = el('button', { type: 'button', className: 'week-nav', title: 'Semana seguinte', textContent: '›', ariaLabel: 'Semana seguinte' });
  nextBtn.addEventListener('click', () => setWeek((state.week % 52) + 1));

  const header = el('div', { className: 'climate-head' },
    el('h3', { textContent: titleText }),
    el('span', { className: `score-pill ${selectedScore.level}`, textContent: `${LEVEL_LABEL[selectedScore.level]} · ${selectedScore.score}%` }),
    el('div', { className: 'week-navs' }, prevBtn, nextBtn),
  );

  const daylight = daylightHours(place.lat, w.week);
  const rainDays = w.rainDays != null ? `${Math.round(w.rainDays)} dias c/ chuva (${Math.round(w.rainProb * 100)}%)` : null;
  const fact = (icon, text) => (text == null ? null : el('span', { textContent: `${icon} ${text}` }));
  const facts = el('div', { className: 'facts' },
    fact('🌡', w.tMin != null && w.tMax != null ? `${Math.round(w.tMin)} a ${Math.round(w.tMax)} °C` : null),
    coastal && w.sea != null ? fact('🌊', `mar ${Math.round(w.sea)} °C`) : null,
    fact('☔', w.rainMm != null ? [`${w.rainMm} mm/mês`, rainDays].filter(Boolean).join(' · ') : null),
    fact('☀', w.sunHours != null ? `${w.sunHours} h sol/dia` : null),
    fact('🌅', daylight != null && (daylight <= 8 || daylight >= 17) ? `${Math.round(daylight)}h luz do dia` : null),
    fact('💧', w.humidity != null ? `humidade ${w.humidity}%` : null),
    fact('💨', w.windMax != null ? `vento até ${w.windMax} km/h` : null),
  );

  const selectedHazards = getMonthHazards(place, w.month, { ...w, daylight });
  const hazardBanner = selectedHazards.length
    ? el('div', { className: 'hazards', role: 'alert' },
        ...selectedHazards.map(h => el('span', { className: `hazard ${h.severity}` }, `⚠ ${h.label} `, el('small', { textContent: `(${h.detail})` }))))
    : null;
  const weekHolidays = climate.holidaysByWeek?.get(w.week);
  const holidayLine = weekHolidays?.length
    ? el('div', { className: 'holidays', textContent: `📅 Feriado${weekHolidays.length > 1 ? 's' : ''} na semana: ${weekHolidays.join(' · ')}` })
    : null;

  let anyHazardDot = false;
  const buildMonthGroup = monthIdx => {
    const mNum = monthIdx + 1;
    const span = WEEKS_PER_MONTH[monthIdx];
    const mWeeks = weeks.filter(ww => ww.month === mNum);
    const buttons = mWeeks.map(ww => {
      const result = scoreMonth(ww, state.profile, { rainDays: useDays });
      const hazards = getMonthHazards(place, ww.month, { ...ww, daylight: daylightHours(place.lat, ww.week) });
      const hasSevere = hazards.some(h => h.isSevere);
      if (hasSevere) anyHazardDot = true;
      const b = el('button', {
        type: 'button',
        className: [result.level, ww.week === state.week && 'selected', hasSevere && 'has-hazard'].filter(Boolean).join(' '),
        textContent: String(ww.week),
        title: weekTitle(ww, result, hazards),
        ariaLabel: `Semana ${ww.week}, ${MONTHS[ww.month - 1]}: ${LEVEL_LABEL[result.level]} (${result.score}%)`,
      });
      b.addEventListener('click', () => setWeek(ww.week));
      return b;
    });
    return el('div', { className: 'cal-month' + (mNum === state.month ? ' active' : ''), style: `grid-column: span ${span}` },
      el('div', { className: 'cal-month-label', textContent: MONTH_SHORT[monthIdx] }),
      el('div', { className: 'cal-month-weeks', style: `grid-template-columns: repeat(${span}, 1fr)` }, ...buttons),
    );
  };

  const calendar = el('div', { className: 'calendar', role: 'group', ariaLabel: 'Melhor altura para viajar (52 semanas)' },
    el('div', { className: 'cal-row' }, ...[0, 1, 2, 3, 4, 5].map(buildMonthGroup)),
    el('div', { className: 'cal-row' }, ...[6, 7, 8, 9, 10, 11].map(buildMonthGroup)),
  );
  const legendText = `🟢 bom · 🟡 razoável · 🔴 a evitar`
    + (anyHazardDot ? ' · • risco de catástrofe/extremo' : '');

  box.replaceChildren(...[
    header,
    facts,
    hazardBanner,
    holidayLine,
    calendar,
    el('div', { className: 'legend', textContent: legendText }),
    el('div', { className: 'source', textContent: sourceLine(source, climate) }),
  ].filter(Boolean));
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

function setWeek(week) {
  state.week = week;
  state.month = WEEK_MONTH[week - 1];
  renderClimate();
}

function mountClimateCity() {
  $('#climate-city').replaceChildren(cityInput(null, place => {
    loadClimate(place);
    if (!state.legs[0].to) { state.legs[0].to = place; renderLegs(); }
  }));
}

function resetAll() {
  state.month = new Date().getMonth() + 1;
  state.week = firstWeekOfMonth(state.month);
  state.profile = 'praia';
  state.origin = LISBOA;
  state.legs = [{ to: null, stops: 'auto' }];
  climate = null;
  $('#profile').value = state.profile;
  mountClimateCity();
  renderClimate();
  renderLegs();
  $('#climate-city input').focus();
}

async function init() {
  for (const [key, label] of Object.entries(PROFILES)) $('#profile').append(el('option', { value: key, textContent: label }));
  $('#profile').value = state.profile;
  $('#profile').addEventListener('change', e => { state.profile = e.target.value; renderClimate(); });
  $('#reset').addEventListener('click', resetAll);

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

  mountClimateCity();
  renderClimate();
  renderLegs();
  $('#climate-city input').focus();
}

init().catch(() => {
  document.querySelector('main').prepend(el('p', { className: 'warn', textContent: 'Não foi possível carregar os dados da página. Recarregue.' }));
});
