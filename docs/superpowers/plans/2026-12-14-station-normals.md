# Normais de estações + ecrã separado — Implementation Plan

> Executar com superpowers:executing-plans (nativo). Checkboxes por passo.

**Goal:** clima a partir de normais medidas em estações (OMM 1991–2020 + GHCN-Daily), com Open-Meteo só como recurso; ecrã com secções Clima e Voo separadas.

**Spec:** `docs/superpowers/specs/2026-12-14-meeting-helper-travel-design.md` (Revisão 2)

## Global Constraints
- Zero dependências npm; dados brutos descarregados para `data/raw/` (ignorado no git); só `data/climate.json` é versionado.
- Valores em falta da OMM (`-99.90` e outros negativos ≤ -9) → `null`; `-0.10` (vestígios) → 0.
- Estação usada só se ≤ 50 km e (se ambos conhecidos) desnível ≤ 500 m.
- Fonte sempre visível no ecrã.

## Review Focus
1. Nomes de estação com vírgulas nos CSV da OMM (ex.: Hong Kong) → linha lida pela posição das colunas numéricas finais.
2. Estação com meses `null` (ex.: sem TSUN) → esses campos caem para o modelo ou não aparecem, sem `NaN`.
3. Sem estação perto e Open-Meteo em baixo → "clima indisponível".
4. Destino de montanha perto de estação baixa (desnível) → não usar a estação.
5. Voo e Clima independentes: escolher no Clima não apaga um destino de Voo já escolhido.

### Task 1: Gerar `data/climate.json`
Files: `scripts/build-climate.mjs`, `src/normals-build.js` (funções puras), `tests/normals-build.test.mjs`, `tests/climate-data.test.mjs`
- `parseWmoRow(line) -> { id, lat, lon, elev, country, name, values: (number|null)[12] } | null`
- `ghcnMonthlyNormals(rows: {date, prcp, tmax, tmin}[]) -> { tMax, tMin, rainMm, rainDays }` (arrays de 12; valores em décimas convertidos; mês-ano válido com ≥ 20 dias; normal com ≥ 10 anos; senão `null`)
- Linha compacta: `[name, country, lat, lon, elev, src('W'|'G'), tMax12, tMin12, rainMm12, rainDays12, sunH12]` (sunH = horas/dia = TSUN mensal / dias do mês).
- GHCN: estações com PRCP e TMAX ≥ 10 anos em 1991–2020, sem estação OMM a < 50 km, a < 30 km de um aeroporto, rarefeitas a 50 km (preferir mais anos).
- Testes de dados: Hulhulé jun. rainMm 146,1 e rainDays 12,9; Lisboa (GHCN) presente; > 4.500 estações.

### Task 2: `src/normals.js`
- `loadStations(json) -> Station[]`; `nearestStation(place: {lat, lon, elevation?}, stations) -> { station, distanceKm } | null` (regras de 50 km / 500 m)
- `stationMonths(station) -> MonthStats[]` (rainProb = rainDays / dias do mês, 2 casas; humidity/windMax/sea `null`)

### Task 3: `src/api.js`
- `fetchSea(place, opts) -> Promise<(number|null)[] | null>` com cache (falha não fica em cache).
- `fetchExtras(place, opts) -> Promise<{ humidity, windMax }[12] | null>` (2 anos, só essas 2 variáveis, cache).
- `fetchClimate` mantém-se para o recurso por modelo.

### Task 4: Calendário
- `scoreMonth(stats, profile, { rainDays: boolean })`: com `rainDays`, chuva = min(score mm, score dias). Dias (fração): praia 0,20→1 / 0,40→0; cidade 0,30→1 / 0,55→0; natureza 0,30→1 / 0,55→0.
- Testes com estações reais de `data/climate.json`: Maldivas fev. bom, jun. não bom; Bali (Denpasar) jul.–ago. bom, jan. evitar; Phuket jan. bom, set. não bom; Paris cidade mai./jun./set. bom; Reiquiavique natureza jul. bom, jan. evitar.

### Task 5: Ecrã
- Secção Clima: destino, mês, perfil; bloco de clima com linha "Fonte: estação X (OMM 1991–2020), a N km" / "(GHCN 1991–2020)" / "estimativa (modelo, últimos anos)".
- Secção Voo: trajetos como antes, sem clima.
- Escolher destino no Clima preenche o 1.º destino do Voo se vazio.
- Verificação no browser: Maldivas junho (146 mm, 13 dias, não verde), Lisboa (fonte GHCN), cidade sem estação (estimativa), mês/perfil sem pedidos, consola limpa.
