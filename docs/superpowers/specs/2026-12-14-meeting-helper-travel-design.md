# Meeting Helper — Clima e Tempo de Voo (design)

Data: 2026-12-14

## Intenção e porquê

Uma agente de viagens (uso pessoal: uma única utilizadora, que trabalha por
conta de outrem numa agência) recebe, durante reuniões com clientes, duas
perguntas recorrentes:

1. "Como vai estar o tempo em <destino> em <mês>? Qual é a melhor altura para ir?"
2. "Quanto tempo demora o voo até lá / de um destino para o outro?"

Hoje pergunta a um chat de IA durante a reunião e a resposta demora, deixando
a conversa parada. Queremos uma ferramenta web **interna** (o cliente não vê o
ecrã) que responda **em ~1 segundo**, de forma compacta e legível de relance.

Sucesso: ela escreve destino(s) + mês e tem a resposta antes de o cliente
acabar a frase seguinte.

## Objetivos

- Clima típico de qualquer cidade do mundo para um mês: temperatura máx./mín.,
  temperatura do mar (destinos de costa), probabilidade de chuva, chuva (mm),
  horas de sol, humidade e vento.
- Calendário de melhores alturas para viajar (12 meses), por tipo de viagem.
- Tempo de voo estimado entre dois locais, incluindo estimativa de escalas.
- Itinerários com vários trajetos e total de tempo em viagem.
- Uma única pesquisa responde a tudo (clima ao lado de cada destino).

## Não-objetivos

- Previsão meteorológica real (são médias/clima típico, não "vai chover dia 3").
- Horários reais, preços ou reservas de voos.
- Contas, login, histórico guardado num servidor.
- Aspeto "de apresentação" para o cliente.

## Anti-objetivos (falha mesmo que funcione)

- Ser lento (vários segundos de espera) — repete o problema atual.
- Dar números com ar de exatos quando são estimativas: tudo o que é estimado
  leva "~" e indica as escalas assumidas.
- Exigir muitos cliques/campos para a pergunta simples (um trajeto, um mês).

## Abordagens consideradas

1. **Página web estática, clima obtido na hora** — *escolhida.* Sem servidor
   próprio. Clima via Open-Meteo; aeroportos e regras de escala embutidos no
   site. Qualquer destino do mundo.
2. Página com clima pré-calculado para uma lista fechada de destinos —
   instantânea e offline, mas destinos fora da lista ficam sem resposta e a
   lista exige manutenção. Rejeitada.
3. Aplicação com servidor e base de dados — login/histórico/APIs pagas, muito
   mais trabalho e custo sem benefício agora. Rejeitada.

### Fonte de dados do clima

- **Open-Meteo** (escolhido): tem todos os dados pedidos, incluindo horas de
  sol e temperatura do mar. O plano gratuito é só para uso não comercial; o
  uso aqui é pessoal, de baixíssimo volume e não vendido, mas serve trabalho
  numa empresa — zona cinzenta. Decisão: usar o plano gratuito, com o acesso
  aos dados isolado num único módulo para que passar ao plano pago seja só
  acrescentar uma chave. Sugestão (não obrigatória): enviar email ao
  Open-Meteo a explicar o uso. Atribuição CC BY 4.0 obrigatória (rodapé).
- NASA POWER (rejeitado): gratuito e sem chave, mas não tem horas de sol nem
  temperatura do mar.

## Decisões tomadas na conversa

- Ferramenta interna: prioridade a rapidez e informação compacta.
- Tempo de voo = distância + estimativa de escalas (tempo no ar e porta-a-porta).
- Itinerário: começa com um trajeto; "+ destino" acrescenta trajetos; mostra
  cada trajeto e o total.
- Origem pré-preenchida com Lisboa, editável (proposta minha, aceite).
- Clima de cada destino ao lado do respetivo trajeto (proposta minha, aceite).
- Fonte de clima: Open-Meteo gratuito, troca fácil para pago (proposta minha,
  aceite).
- Calendário de melhores alturas **por perfil de viagem** (opção "B"):
  🏖 Praia (por defeito), 🏙 Cidade/cultura, 🥾 Natureza/aventura.

## O ecrã

```
Mês: [Agosto ▾]     Perfil: [🏖 Praia ▾]

[Lisboa      ] → [Bali       ]   ~15h no ar · ~19-22h porta a porta (1 escala) [escalas: auto ▾]
  Bali · agosto
  🌡 23–29 °C   🌊 mar 27 °C   ☔ 20% dias c/ chuva · 35 mm
  ☀ 9h sol/dia  💧 80%         💨 vento até 20 km/h
  Melhor altura (Praia):  J  F  M  A  M  J  J  A  S  O  N  D
                          🔴 🔴 🟡 🟢 🟢 🟢 🟢 [🟢] 🟢 🟡 🔴 🔴
[+ destino]
──────────────────────────────────────────────
Total em viagem  ~19-22h
```

- Campos de cidade com autocompletar ("bal" → "Bali, Indonésia").
- Resultados aparecem ao escolher cidade/mês/perfil (sem botão "pesquisar").
- Passar o rato/tocar num mês do calendário mostra os números desse mês;
  clicar muda o mês selecionado.
- Mês e perfil são globais (aplicam-se a todos os destinos do itinerário).
- Interface em português (PT-PT), °C, mm, km/h, km.

## Clima (detalhe)

- Cidade → coordenadas: Open-Meteo Geocoding API (serve o autocompletar).
- Dados terrestres: Open-Meteo Historical/Archive API
  (`archive-api.open-meteo.com/v1/archive`), diários, últimos 10 anos
  completos, variáveis `temperature_2m_max`, `temperature_2m_min`,
  `precipitation_sum`, `sunshine_duration` (segundos), `relative_humidity_2m_mean`,
  `wind_speed_10m_max`. **Testado:** todas as variáveis existem; 10 anos de
  Bali responderam em ~0,9 s.
- Por mês, calcular no navegador:
  - média das máximas e das mínimas;
  - probabilidade de chuva = % de dias com precipitação ≥ 1 mm;
  - precipitação total média do mês (mm);
  - horas de sol médias por dia;
  - humidade média;
  - vento: média das máximas diárias.
- Temperatura do mar: Open-Meteo Marine API, `sea_surface_temperature`
  (horária; **testado:** histórico disponível desde jan. 2022 — usar os anos
  completos disponíveis, média por mês). As coordenadas da cidade podem cair
  em terra (valor nulo): procurar o ponto de mar mais próximo (ex.: tentar
  alguns desvios em redor até ~30-50 km). Se não houver mar perto, o destino
  é "interior" e a linha do mar não aparece.
- Um pedido terrestre + um marítimo por destino devolvem os 12 meses: mudar
  de mês ou perfil não faz novos pedidos.
- Cache em memória e em `localStorage` por destino (dados climáticos não
  mudam; validade longa, ex. 30 dias).
- Se a API falhar: "clima indisponível" nesse destino, sem bloquear o voo.

## Calendário de melhores alturas (detalhe)

Cada mês recebe uma pontuação por perfil e uma cor: 🟢 bom, 🟡 razoável,
🔴 a evitar. Regras de partida (o construtor afina, validando contra destinos
conhecidos — ex.: Bali praia melhor abr–set; Tailândia praia nov–mar;
Caraíbas evitar set–out; Islândia natureza jun–ago; Paris cidade mai–jun/set):

- **🏖 Praia:** máx. 26–33 °C ideal; mar ≥ 24 °C ideal (< 20 °C penaliza
  muito); poucas probabilidades de chuva; muitas horas de sol; vento forte
  penaliza. Destino interior: ignora o mar.
- **🏙 Cidade/cultura:** máx. 16–27 °C ideal; calor > 32 °C e frio < 5 °C
  penalizam; chuva penaliza moderadamente; humidade alta com calor penaliza.
- **🥾 Natureza/aventura:** máx. 12–26 °C ideal; chuva penaliza muito; mais
  horas de sol/luz valorizam; vento forte penaliza.

A pontuação é sempre explicável: ao passar num mês, mostrar os números que
levaram à cor.

## Tempo de voo (detalhe)

- Aeroportos embutidos (ex.: OurAirports, filtrado a aeroportos grandes/médios
  com IATA), gerados uma vez para JSON.
- Cidade (coordenadas) → aeroporto grande mais próximo; mostrar o código
  (ex.: "DPS") para confirmação.
- Distância ortodrómica entre aeroportos.
- Tempo no ar ≈ distância / velocidade de cruzeiro média + margem fixa de
  descolagem/aterragem (afinar contra rotas reais: LIS–JFK ~7h, LIS–GRU ~10h,
  LIS–FNC ~1h45).
- Escalas estimadas por distância (curto/médio → direto; longo → 1 escala;
  muito longo → 1-2). Com escala, porta-a-porta = intervalo (tempo no ar +
  desvio + 1,5–4h de ligação).
- A agente pode corrigir as escalas de um trajeto (auto / direto / 1 / 2);
  recalcula na hora.
- Total do itinerário = soma dos trajetos (intervalo).

## Restrições

- Sem servidor próprio, sem chaves de API (por agora).
- Resposta visível em ~1 s numa ligação normal.
- Navegador de secretária recente.

## Deixado ao construtor

- Stack concreta (HTML/JS simples ou framework leve), alojamento estático e
  estrutura de ficheiros.
- Valores exatos das fórmulas de voo, limiares de escalas e regras de
  pontuação, validados contra os exemplos acima.
- Formato/tamanho do JSON de aeroportos.
- Estilo visual (sóbrio, legível, compacto).

---

## Revisão 2 (2026-12-14): dados de estações e ecrã separado

**Porquê:** feedback real — Maldivas em junho aparecia verde, mas é época
de monção. Causa: só 5 anos de dados de modelo (limite do Open-Meteo) e
viés do modelo nos trópicos (Malé jun.: modelo 84 mm vs. normal oficial
146 mm e 12,9 dias de chuva). A API Weather da Google foi considerada e
rejeitada: só tem tempo atual, previsão a 10 dias e últimas 24 h.

**Fontes de clima, por ordem:**
1. Normais climáticas oficiais da OMM 1991–2020 (NOAA NCEI, acesso
   0253808, ficheiros compostos DP01/PRCP/TMAX/TMIN/TSUN), ~4.650
   estações em 141 países, embutidas no site.
2. Para zonas sem estação OMM (ex.: Portugal, Grécia, Vietname, Cuba,
   Quénia, Cabo Verde): normais calculadas a partir de dados diários
   GHCN-Daily (NOAA) de estações perto de aeroportos, anos 1991–2020
   (mês válido com ≥ 20 dias; normal com ≥ 10 anos).
3. Sem estação a ≤ 50 km (e com desnível ≤ 500 m quando conhecido):
   Open-Meteo como antes, marcado "estimativa (modelo)" e sem % de dias
   de chuva.
- Temperatura do mar continua a vir do Open-Meteo (marine).
- Humidade e vento vêm do Open-Meteo (só 2 anos, para poupar o limite);
  se falhar, essas linhas não aparecem.
- O ecrã indica sempre a fonte (estação e distância, ou "estimativa").

**Calendário:** com dados de estação, a chuva conta pelo pior de mm/mês e
dias de chuva (≥ 1 mm). Maldivas: fev. bom; jun. não bom.

**Ecrã separado, mínimo de campos:**
- *Clima*: destino + mês + perfil → dados do mês + calendário + fonte.
- *Voo*: origem (Lisboa) → destino, "+ destino", total. Sem clima.
- Ao escolher um destino no Clima, se o primeiro destino do Voo estiver
  vazio, é preenchido com o mesmo.
