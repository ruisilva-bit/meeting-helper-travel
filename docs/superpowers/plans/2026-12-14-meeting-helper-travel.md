# Meeting Helper — Clima e Tempo de Voo — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Página web estática que, para um itinerário e um mês, mostra em ~1 s o tempo de voo estimado de cada trajeto e o clima típico + calendário de melhores alturas de cada destino.

**Architecture:** HTML + JavaScript (ES modules) sem build nem servidor próprio. Lógica pura em módulos pequenos e testados com `node --test`; acesso à rede isolado em `src/api.js` (Open-Meteo), com cache em `localStorage`. Aeroportos embutidos num JSON gerado uma vez a partir do OurAirports.

**Tech Stack:** HTML/CSS/JS (ES2022 modules), Node 26 (`node --test`, `fetch` nativo) só para testes e scripts. Zero dependências npm.

**Spec:** `docs/superpowers/specs/2026-12-14-meeting-helper-travel-design.md`

## Global Constraints

- Interface em português (PT-PT); unidades °C, mm, km/h, km.
- Sem servidor próprio, sem chaves de API; todo o acesso ao Open-Meteo passa por `src/api.js` (troca futura para plano pago = acrescentar chave aí).
- Rodapé com atribuição: "Dados meteorológicos: Open-Meteo.com (CC BY 4.0)" com link para https://open-meteo.com/.
- Tudo o que é estimado leva "~"; trajetos com escala mostram o número de escalas assumidas.
- Sem botão "pesquisar": resultados aparecem ao escolher cidade/mês/perfil.
- Mudar mês ou perfil não faz pedidos de rede.
- Cache por destino: 30 dias.
- Origem pré-preenchida: Lisboa. Perfil por defeito: Praia.
- Zero dependências npm (`package.json` só com scripts).

## Review Focus

1. **Destino interior ou costa sem ponto de mar** (Madrid; cidade cujas coordenadas caem em terra) → a linha do mar não aparece e o perfil Praia pontua ignorando o mar (testes em Task 5 e Task 6).
2. **Open-Meteo em baixo / erro HTTP / sem rede** → o trajeto continua a mostrar o tempo de voo e o destino mostra "clima indisponível" (teste em Task 5; verificação em Task 7).
3. **Origem = destino ou aeroportos iguais** (Lisboa → Sintra) → nada de "~0h30"; mostra "mesmo aeroporto" (teste em Task 2).
4. **Valores `null` nas séries do Open-Meteo** (dias em falta) → as médias ignoram nulos em vez de dar `NaN` (teste em Task 4).
5. **Cidade sem aeroporto perto** (ilha remota) ou pesquisa sem resultados ("xyzq") → mostra o aeroporto usado e a distância até ele; pesquisa vazia mostra "sem resultados" sem rebentar (testes em Task 2 e Task 5).

---

### Task 1: Estrutura do projeto e cache

**Files:**
- Create: `package.json`, `.gitignore`, `scripts/serve.mjs`, `src/cache.js`
- Test: `tests/cache.test.mjs`

**Interfaces:**
- Produces:
  - `cacheGet(key: string, storage = globalThis.localStorage, now = Date.now()) -> any | null`
  - `cacheSet(key: string, value: any, ttlDays = 30, storage = globalThis.localStorage, now = Date.now()) -> void`
  - Ambas toleram `storage` indefinido ou que lança (modo privado): `cacheGet` devolve `null`, `cacheSet` não faz nada.

- [ ] **Step 1:** `git init`; `package.json` com `"type": "module"`, `"private": true`, scripts `"test": "node --test tests/"`, `"serve": "node scripts/serve.mjs"`, `"airports": "node scripts/build-airports.mjs"`, `"fixtures": "node scripts/fetch-fixtures.mjs"`. `.gitignore` com `node_modules/` e `data/airports.csv`.
- [ ] **Step 2: Write the failing tests** em `tests/cache.test.mjs`, com um `storage` falso (objeto com `getItem/setItem/removeItem` sobre um `Map`):
  - `cacheSet('k', {a:1}, 30, s, 0)` e `cacheGet('k', s, 29*86400e3)` → `{a:1}`
  - `cacheGet('k', s, 31*86400e3)` → `null`
  - `cacheGet('k', undefined)` → `null`; `cacheSet('k', 1, 30, storageQueLança)` não lança
- [ ] **Step 3:** Run `npm test` → FAIL (módulo não existe).
- [ ] **Step 4:** Implementar `src/cache.js` (guarda `{v, exp}` em JSON com prefixo de chave `mh:`).
- [ ] **Step 5:** Run `npm test` → PASS.
- [ ] **Step 6:** `scripts/serve.mjs`: servidor estático `node:http` na porta 5173 a servir a raiz do projeto com MIME correto para `.html/.js/.css/.json` (ES modules não funcionam em `file://`). Verificar: `npm run serve` e `curl -I http://localhost:5173/package.json` → `200`, `content-type: application/json`.
- [ ] **Step 7: Commit** (inclui spec e plano): `git add -A && git commit -m "scaffold project and cache"`

---

### Task 2: Geometria e estimativa de voo

**Files:**
- Create: `src/geo.js`, `src/flight.js`
- Test: `tests/geo.test.mjs`, `tests/flight.test.mjs`

**Interfaces:**
- Produces:
  - Tipo `Airport = { iata: string, name: string, city: string, country: string, lat: number, lon: number, large: boolean }`
  - `haversineKm(a: {lat, lon}, b: {lat, lon}) -> number`
  - `nearestAirport(point: {lat, lon}, airports: Airport[]) -> { airport: Airport, distanceKm: number }` — prefere `large`; só escolhe um médio se não houver grande a ≤ 150 km e o médio estiver mais perto.
  - `estimateLeg(from: Airport, to: Airport, stops: 'auto'|0|1|2 = 'auto') -> { sameAirport: true } | { sameAirport: false, distanceKm, airMin, stops, doorMinMin, doorMaxMin }`
  - `sumLegs(legs: ReturnType<estimateLeg>[]) -> { minMin, maxMin }` (ignora `sameAirport`)
  - `formatDuration(min: number) -> string` (`435` → `"7h15"`, `60` → `"1h00"`, `45` → `"0h45"`)
  - `formatRange(minMin, maxMin) -> string` — quando diferem: `"~A-Bh"` com `A = floor(minMin/60)`, `B = ceil(maxMin/60)` (`1221, 1371` → `"~20-23h"`); quando iguais: `"~" + formatDuration(minMin)` (`435` → `"~7h15"`)

Valores fixos (do spec, afinados contra LIS–JFK ~7h, LIS–GRU ~10h, LIS–FNC ~1h45):
- `airMin = round(distanceKm / 800 * 60 + 30)`
- `sameAirport` quando `from.iata === to.iata` ou `distanceKm < 50`
- escalas `auto`: `< 7000 km` e ambos `large` → 0; `< 7000 km` caso contrário → 1; `7000–13999` → 1; `≥ 14000` → 2
- sem escalas: `doorMinMin = doorMaxMin = airMin`; com `n` escalas: `doorMinMin = round(airMin*1.08 + n*90)`, `doorMaxMin = round(airMin*1.08 + n*240)`

- [ ] **Step 1: Write the failing tests:**
  - `haversineKm(LIS, JFK)` entre 5360 e 5460 (LIS 38.7813,-9.1359; JFK 40.6398,-73.7789)
  - `estimateLeg(LIS, JFK)` → `stops 0`, `airMin` entre 420 e 450
  - `estimateLeg(LIS, FNC)` (FNC 32.6979,-16.7745, large) → `airMin` entre 95 e 115
  - `estimateLeg(LIS, DPS)` (DPS -8.7482,115.1672, large) → `stops 1`, `distanceKm` entre 13500 e 13620; `formatRange(doorMinMin, doorMaxMin)` === `"~20-23h"`
  - `estimateLeg(LIS, JFK, 2)` → `stops 2`
  - `estimateLeg(LIS, LIS)` → `{ sameAirport: true }` (Review Focus 3)
  - `nearestAirport` com ponto a 300 km do único aeroporto → devolve-o com `distanceKm` ≈ 300 (Review Focus 5)
  - `nearestAirport` com grande a 40 km e médio a 10 km → grande; com grande a 200 km e médio a 10 km → médio
  - `sumLegs` de duas pernas (420/420 e 1171/1321) → `{minMin:1591, maxMin:1741}`; `formatDuration(435)` → `"7h15"`
- [ ] **Step 2:** `npm test` → FAIL.
- [ ] **Step 3:** Implementar `src/geo.js` (haversine, raio 6371 km; `nearestAirport` linear sobre a lista) e `src/flight.js`.
- [ ] **Step 4:** `npm test` → PASS.
- [ ] **Step 5: Commit** `"add flight time estimation"`

---

### Task 3: Dados de aeroportos

**Files:**
- Create: `scripts/build-airports.mjs`, `src/csv.js`, `src/airports.js`, `data/airports.json`
- Test: `tests/csv.test.mjs`, `tests/airports-data.test.mjs`

**Interfaces:**
- Consumes: tipo `Airport` (Task 2)
- Produces:
  - `parseCsv(text: string) -> string[][]` em `src/csv.js` (aspas, vírgulas e aspas duplas escapadas `""` dentro de campos)
  - `data/airports.json`: array de arrays compactos `[iata, name, city, country, lat, lon, large(0|1)]`
  - `loadAirports(json: any[][]) -> Airport[]` em `src/airports.js`

- [ ] **Step 1: Write the failing tests:** `parseCsv('a,"b,c","d ""e"""\n1,2,3')` → `[["a","b,c",'d "e"'],["1","2","3"]]`; linha final vazia ignorada; `loadAirports([["LIS","Humberto Delgado","Lisbon","PT",38.78,-9.13,1]])` → `[{iata:"LIS",...,large:true}]`.
- [ ] **Step 2:** `npm test` → FAIL.
- [ ] **Step 3:** Implementar `src/csv.js` e `src/airports.js`.
- [ ] **Step 4:** `scripts/build-airports.mjs`: descarrega `https://davidmegginson.github.io/ourairports-data/airports.csv`, filtra `type ∈ {large_airport, medium_airport}`, `iata_code` não vazio, `scheduled_service === "yes"`; escreve `data/airports.json` (coordenadas com 4 casas decimais). Correr `npm run airports`.
- [ ] **Step 5:** Teste `tests/airports-data.test.mjs` sobre o ficheiro real: contém LIS, OPO, JFK, DPS, NRT; LIS e DPS `large`; tamanho do ficheiro < 600 KB.
- [ ] **Step 6:** `npm test` → PASS.
- [ ] **Step 7: Commit** `"add airports dataset"` (inclui `data/airports.json`).

---

### Task 4: Estatísticas mensais de clima

**Files:**
- Create: `src/climate.js`
- Test: `tests/climate.test.mjs`

**Interfaces:**
- Produces:
  - Tipo `MonthStats = { month: 1..12, tMax, tMin, rainProb (0..1), rainMm, sunHours, humidity, windMax, sea: number|null }` (todos `number`, ou `null` se sem dados)
  - `monthlyLandStats(daily) -> MonthStats[]` (12 elementos, `sea: null`), onde `daily` é o objeto `daily` da Archive API: `{ time: string[], temperature_2m_max, temperature_2m_min, precipitation_sum, sunshine_duration, relative_humidity_2m_mean, wind_speed_10m_max }`
  - `monthlySeaTemps(hourly: { time: string[], sea_surface_temperature: (number|null)[] }) -> (number|null)[]` (12 médias, `null` se o mês não tem valores)

Regras: `tMax/tMin/humidity/windMax` = média dos valores diários do mês; `rainProb` = dias com `precipitation_sum ≥ 1` / dias com valor; `rainMm` = soma da precipitação do mês em cada ano, média entre anos; `sunHours` = média de `sunshine_duration / 3600`. Arredondar: temperaturas e mar a 1 casa, `rainMm`/`humidity`/`windMax` a inteiros, `rainProb` a 2 casas, `sunHours` a 1 casa.

- [ ] **Step 1: Write the failing tests** com dados sintéticos gerados no próprio teste (2 anos, todos os dias):
  - temperatura máx. = 30 em agosto e 20 no resto → `stats[7].tMax === 30`, `stats[0].tMax === 20`
  - em janeiro, chuva de 2 mm em 10 dias de cada ano e 0 nos restantes → `stats[0].rainProb === 0.32` e `stats[0].rainMm === 20`
  - `sunshine_duration` 36000 → `sunHours === 10`
  - metade dos valores de março a `null` → médias calculadas só sobre os outros; mês todo `null` → campo `null`, sem `NaN` (Review Focus 4)
  - `monthlySeaTemps` com horas de fevereiro a 27 e alguns `null` → `[..., 27, ...]`; meses sem dados → `null`
- [ ] **Step 2:** `npm test` → FAIL.
- [ ] **Step 3:** Implementar `src/climate.js` (mês a partir de `time[i].slice(5,7)`).
- [ ] **Step 4:** `npm test` → PASS.
- [ ] **Step 5: Commit** `"add monthly climate stats"`

---

### Task 5: Acesso ao Open-Meteo (geocoding, clima, mar)

**Files:**
- Create: `src/api.js`
- Test: `tests/api.test.mjs`

**Interfaces:**
- Consumes: `cacheGet/cacheSet` (Task 1), `monthlyLandStats/monthlySeaTemps` (Task 4)
- Produces:
  - Tipo `Place = { name, country, admin1, lat, lon }`
  - `geocode(query: string, { fetchFn = fetch } = {}) -> Promise<Place[]>` — `GET https://geocoding-api.open-meteo.com/v1/search?name=<q>&count=6&language=pt&format=json`; sem `results` → `[]`; query com < 2 caracteres → `[]` sem pedido.
  - `fetchClimate(place: Place, { fetchFn = fetch, storage, now = new Date() } = {}) -> Promise<{ months: MonthStats[], coastal: boolean }>` — cache com chave `climate:<lat 2 casas>,<lon 2 casas>`.
  - `class ClimateUnavailable extends Error` — lançado quando o pedido terrestre falha (HTTP não-2xx ou erro de rede).

Pedidos:
- Terra: `https://archive-api.open-meteo.com/v1/archive?latitude=..&longitude=..&start_date=<ano-10>-01-01&end_date=<ano-1>-12-31&daily=temperature_2m_max,temperature_2m_min,precipitation_sum,sunshine_duration,relative_humidity_2m_mean,wind_speed_10m_max&timezone=auto` (ano = `now.getFullYear()`).
- Mar, em dois passos para ser rápido:
  1. Sondar ponto de mar com um dia (`start_date=end_date=<ano-1>-07-01`, `hourly=sea_surface_temperature`) em `https://marine-api.open-meteo.com/v1/marine`, na ordem: o próprio ponto, depois 8 direções a 0,2° e 8 direções a 0,4°; parar no primeiro com algum valor não nulo. Sondagens em paralelo por anel (o ponto; anel 0,2°; anel 0,4°).
  2. Se encontrado: pedido de `2022-01-01` a `<ano-1>-12-31` nesse ponto → `monthlySeaTemps`.
  - Sem ponto de mar ou falha no pedido marítimo → `coastal: false`, `sea: null` em todos os meses (a falha do mar nunca rebenta o clima).
- Terra e mar correm em paralelo.

- [ ] **Step 1: Write the failing tests** com `fetchFn` falso que regista URLs e devolve respostas por padrão de URL, e `storage` falso:
  - `geocode('lis')` → mapeia `results[0]` para `Place`; `geocode('xyzq')` com resposta sem `results` → `[]`; `geocode('l')` → `[]` e nenhum pedido (Review Focus 5)
  - `fetchClimate` com terra válida e mar com valores no próprio ponto → `coastal true`, `months[7].sea` numérico; URL terrestre contém `start_date=2016-01-01` e `end_date=2025-12-31` com `now = new Date('2026-12-14')`
  - mar `null` no ponto e no anel 0,2° mas com valores a 0,4° → `coastal true`
  - mar sempre `null` → `coastal false`, todos `sea === null` (Review Focus 1)
  - terra responde 500 → rejeita com `ClimateUnavailable` (Review Focus 2)
  - segunda chamada com o mesmo `storage` → zero pedidos novos
- [ ] **Step 2:** `npm test` → FAIL.
- [ ] **Step 3:** Implementar `src/api.js`.
- [ ] **Step 4:** `npm test` → PASS.
- [ ] **Step 5:** Smoke test real: `node -e "import('./src/api.js').then(async m=>{const [p]=await m.geocode('Bali');const c=await m.fetchClimate(p);console.log(p.name,c.coastal,c.months[7])})"` → Bali, `true`, agosto com `tMax` ~29-31 e `sea` ~26-28 (a pesquisa de "Bali" pode devolver a região; se `coastal` for `false`, rever os desvios de sondagem).
- [ ] **Step 6: Commit** `"add Open-Meteo access with sea point search"`

---

### Task 6: Calendário de melhores alturas

**Files:**
- Create: `src/score.js`, `scripts/fetch-fixtures.mjs`, `tests/fixtures/*.json`
- Test: `tests/score.test.mjs`

**Interfaces:**
- Consumes: `MonthStats` (Task 4), `geocode/fetchClimate` (Task 5, só no script)
- Produces:
  - `PROFILES = { praia: '🏖 Praia', cidade: '🏙 Cidade/cultura', natureza: '🥾 Natureza/aventura' }`
  - `scoreMonth(stats: MonthStats, profile: 'praia'|'cidade'|'natureza') -> { score: 0..100, level: 'bom'|'razoavel'|'evitar', notes: string[] }` — `level`: `≥ 70` bom, `40–69` razoavel, `< 40` evitar; `notes` em PT explicam as penalizações principais (ex.: `"mar frio (19 °C)"`, `"chuva em 60% dos dias"`).

Regras de partida (do spec; o implementador afina pesos até os testes de calibração passarem):
- Praia: máx. ideal 26–33 °C; mar ideal ≥ 24 °C, < 20 °C penaliza muito; `rainProb` e falta de sol penalizam; `windMax` alto penaliza. `sea === null` → componente do mar ignorada (pesos renormalizados).
- Cidade: máx. ideal 16–27 °C; > 32 °C e < 5 °C penalizam; chuva penaliza moderadamente; humidade > 75% com máx. > 28 °C penaliza.
- Natureza: máx. ideal 12–26 °C; chuva penaliza muito; mais sol valoriza; vento forte penaliza.
- Campo `null` → componente ignorada.

- [ ] **Step 1:** `scripts/fetch-fixtures.mjs`: para Bali, Phuket, Cancún, Paris, Reiquiavique e Madrid, chama `geocode` + `fetchClimate` reais e grava `tests/fixtures/<slug>.json` com `{ name, coastal, months }`. Correr `npm run fixtures`; confirmar que Madrid tem `coastal: false`.
- [ ] **Step 2: Write the failing tests** (calibração contra o spec; meses 1-12):
  - Bali praia: 6, 7, 8 → `bom`; 1, 2 → `evitar`
  - Phuket praia: 1, 2 → `bom`; 9 → não `bom`
  - Cancún praia: 3 → `bom`; 9, 10 → não `bom`
  - Paris cidade: 5, 6, 9 → `bom`; 1 → não `bom`
  - Reiquiavique natureza: 7 → `bom`; 1 → `evitar`
  - Madrid praia: não lança e `notes` não menciona mar (Review Focus 1)
  - `scoreMonth` com todos os campos `null` → não lança, `score` é número
- [ ] **Step 3:** `npm test` → FAIL.
- [ ] **Step 4:** Implementar `src/score.js`; afinar pesos até passar.
- [ ] **Step 5:** `npm test` → PASS.
- [ ] **Step 6: Commit** `"add best-time scoring by profile"`

---

### Task 7: Interface

**Files:**
- Create: `index.html`, `styles.css`, `src/app.js`

**Interfaces:**
- Consumes: tudo o anterior — `loadAirports` + `fetch('data/airports.json')`, `nearestAirport`, `estimateLeg`, `sumLegs`, `formatDuration`, `formatRange`, `geocode`, `fetchClimate`, `ClimateUnavailable`, `scoreMonth`, `PROFILES`.

Comportamento (do spec, secção "O ecrã"):
- Topo: seletor de mês (pré-selecionado o mês atual) e de perfil (Praia por defeito).
- Lista de trajetos; o primeiro começa com origem "Lisboa, Portugal" já resolvida. "+ destino" acrescenta um trajeto cuja origem é o destino anterior. Cada trajeto (exceto o primeiro) tem um "×" para o remover.
- Campo de cidade com autocompletar (debounce 200 ms; descartar respostas que cheguem depois de uma mais recente — usar contador de pedido); "sem resultados" quando `[]`.
- Linha do trajeto: `CÓD → CÓD`, `~Xh no ar · ~A-Bh porta a porta (n escala/s)`, seletor de escalas `auto/direto/1/2`; se `nearestAirport.distanceKm > 100`, mostrar `"aeroporto a N km"`; `sameAirport` → `"mesmo aeroporto"`.
- Bloco de clima do destino: 🌡 mín–máx, 🌊 mar (só se `coastal` e valor não nulo), ☔ % dias c/ chuva · mm, ☀ h sol/dia, 💧 humidade, 💨 vento até N km/h; enquanto carrega, "a carregar clima…"; `ClimateUnavailable` → "clima indisponível".
- Faixa de 12 meses com cor por `level` e o mês escolhido destacado; `title`/hover mostra números e `notes`; clicar num mês muda o mês global.
- Total do itinerário quando há ≥ 2 trajetos.
- Rodapé de atribuição (Global Constraints). Layout compacto para portátil; CSS sóbrio.

- [ ] **Step 1:** Implementar `index.html`, `styles.css`, `src/app.js`.
- [ ] **Step 2:** `npm test` → tudo PASS (nada regrediu).
- [ ] **Step 3: Verificação no browser** (`npm run serve`, abrir `http://localhost:5173`):
  - Lisboa → Bali em agosto, Praia: voo `~20-23h (1 escala)`, clima com mar, agosto 🟢; resposta visível em ~1-2 s na primeira vez e instantânea ao recarregar (cache)
  - mudar mês/perfil não gera pedidos de rede (separador Network)
  - "+ destino" Bali → Tóquio → total aparece; escalas manuais recalculam na hora
  - Madrid: sem linha do mar
  - Lisboa → Sintra: "mesmo aeroporto"
  - bloquear `archive-api.open-meteo.com` (ou offline após carregar aeroportos): voo aparece, clima "clima indisponível"
  - consola sem erros
- [ ] **Step 4: Commit** `"add user interface"`

---

## Depois do plano

Alojamento (GitHub Pages, Netlify ou outro) fica para decidir com o utilizador quando a Task 7 estiver aprovada — depende da conta que quiser usar.
