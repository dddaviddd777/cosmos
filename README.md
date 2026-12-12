# Cosmos – Sistema Solar

Aplicació web (PWA) per explorar el sistema solar en 3D amb les posicions reals dels planetes.
Funciona al navegador de l'ordinador i del mòbil, i es pot instal·lar com a app.

## Ordres

```bash
npm install      # instal·la dependències
npm run dev      # servidor de desenvolupament (http://localhost:5173, també accessible des del mòbil a la mateixa xarxa)
npm run dev:https  # igual però amb https (certificat de prova): cal per provar la càmera i la brúixola des del mòbil
npm test         # tests del motor astronòmic
npm run build    # versió de producció a dist/ (es pot publicar a qualsevol hosting estàtic amb HTTPS)
```

## Identificació d’astres amb la càmera

A **Aquesta nit → Identifica el cel amb la càmera**, tria «Comença amb la càmera». També pots obrir el visor des de la fitxa d’un cos.

- En mode **Cel lliure**, toca un punt o un nom per seguir-lo. El cercle central indica l’astre més proper al centre. Amb **Cerca** pots triar estrelles, cometes i planetes pel nom i buscar estrelles pel número HIP o HR quan no hi ha HIP.
- A **Capes** pots triar les estrelles fins a magnitud 3, 4,5 (inicial) o 6,5. Es dibuixen els punts sobre l’horitzó que entren al camp del visor i es prioritzen els noms més brillants. Els cercles discontinus marquen les posicions previstes dels sis cometes del catàleg, de brillantor desconeguda.
- La posició es calcula a partir de l’hora, la ubicació i l’orientació del mòbil. La càmera només proporciona el fons. Si la brúixola es desvia o falta el nord absolut, tria un astre conegut, centra’l i prem **Calibra → Ja el tinc al centre**. Per ajustar l’escala als marges, modifica el camp de visió (65° inicials al costat llarg del vídeo). Sense sensors es mostra el mapa.
- Prova al mòbil amb HTTPS, en vertical i en horitzontal. Comprova l’alineació amb un segon astre, canvia de densitat i selecciona un punt sense nom. La precisió depèn dels sensors i de l’òptica. La posició per sobre de l’horitzó no garanteix visibilitat a ull nu.

### Dades d’estrelles del visor

`src/data/sky-stars.json` és una adaptació del [catàleg HYG 4.1](https://github.com/astronexus/HYG-Database/tree/main/hyg) de David Nash (Astronexus).
Tant l’original com aquest subconjunt de dades es distribueixen sota [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/).
Per regenerar les dades, descarrega [hygdata_v41.csv](https://raw.githubusercontent.com/astronexus/HYG-Database/main/hyg/CURRENT/hygdata_v41.csv) i executa `node scripts/build-sky-stars.mjs /ruta/hygdata_v41.csv`.
El procés exclou el Sol, tria magnituds fins a 6,5, conserva el component més brillant a menys d’un minut d’arc, arrodoneix les coordenades J2000 i abrevia les designacions de Bayer. Les 8.849 entrades inclouen les 16 estrelles amb fitxa de Cosmos, que es vinculen pel número Hipparcos.

## Dades de cossos petits

Les òrbites d'asteroides, cometes i planetes nans (excepte Plutó) vénen de **NASA/JPL** i es desen a
`src/data/small-bodies.json`. Per actualitzar-les (p. ex. un cop l'any):

```bash
node scripts/fetch-small-bodies.mjs
npm test   # valida el propagador contra les posicions de JPL Horizons
```

## Estructura

- `src/astro/` — motor astronòmic (posicions, distàncies, cel local) basat en `astronomy-engine`, amb tests de validació.
- `src/scene/` — escena 3D (Three.js / React Three Fiber) i escales (didàctica i real).
- `src/search/` — cerca de cossos i resums de la Viquipèdia.
- `src/sky/` — «Troba'l al cel»: posició al cel local, orientació del mòbil, càmera i ubicació.
- `src/pages/` — pantalles: Explora (llista), fitxa de cada cos, Mapa (3D i viatge en el temps).
- `src/ui/` — cercador, fitxa de cada cos, panell de distàncies, controls de temps, ajuda i preferències (mode nocturn).

## Estat

- [x] Fase 0 — Base del projecte, PWA
- [x] Fase 1 — Motor astronòmic validat
- [~] Fase 2 — Vista 3D (versió mínima: Sol, planetes, Plutó, Lluna, òrbites, selecció)
- [~] Fase 3 — Màquina del temps (play/pausa/enrere, velocitats, anar a una data)
- [x] Fase 4 — Cercador (tolerant a faltes, filtres, «/» o Ctrl+K) i fitxes amb resum de la Viquipèdia; 37 cossos
- [x] Fase 5 — «Troba'l al cel»: càmera + ubicació + brúixola amb fletxes i calibratge; mapa del cel a l'ordinador
- [x] Fase 6 — Asteroides, cometes i planetes nans amb òrbites de NASA/JPL (45 cossos al catàleg)
- [x] Fase 7 — Poliment: càrrega inicial 3 vegades més lleugera (3D i «Troba'l al cel» es carreguen a part), benvinguda i ajuda, mode nocturn vermell, teclat i lectors de pantalla (Esc, Tab, files de la taula), «reduir moviment», avís si no hi ha WebGL, Apophis visible el 2029
## Redisseny (contingut primer)

- [x] R1 — Pestanyes (Explora · Aquesta nit · Entendre · Mapa), llista de tots els cossos amb frase curta, Troba'l i Viquipèdia; fitxa amb adreça pròpia (`#/cos/mart`), «la llum va sortir fa…» i comparacions amb la Terra; el 3D passa a la pestanya Mapa i només es carrega en obrir-la
- [x] R2 — Entendre: la llum ve del passat, què és una UA, mides, glossari clicable
- [x] R3 — Aquesta nit: què es veu ara des d'on ets
- [x] R4 — Mapa 2D petit a l'inici i a les fitxes
- [x] R5 — Més enllà del sistema solar: 16 estrelles brillants i 10 galàxies, cúmuls i nebuloses visibles sense telescopi (fitxa amb anys llum, com trobar-les, «Aquesta nit» i «Troba'l al cel»)
- [x] C1 — Constel·lacions: les 23 principals que es veuen des de Catalunya, amb la figura, com trobar-les, què hi ha i la llista a «Aquesta nit» (figures de d3-celestial, BSD-3)
- [x] C2 — Figures de les constel·lacions al mapa del cel (cercador i nou mapa general a «Aquesta nit»), amb la constel·lació buscada ressaltada
- [x] C3 — Figures de les constel·lacions dibuixades sobre la càmera del cercador (amb botó per amagar-les i el calibratge aplicat)
- [x] Previsió de núvols per a la nit (Open-Meteo), mapa del cel amb control de l'hora i pantalla completa, i calendari del cel (Lluna, pluges d'estels, eclipsis, trobades, oposicions, estacions)
- [x] Via Làctia: franja al mapa del cel i a la càmera, i fitxa pròpia amb «Troba-la al cel» (apunta a la part més brillant visible)
- [x] Mapa 3D amb textures reals (Solar System Scope, CC BY 4.0), anells de Saturn i Terra que gira segons l'hora; avisos d'esdeveniments (notificació en obrir l'app i fitxer de calendari .ics amb recordatori); Estació Espacial Internacional (SGP4 amb dades de CelesTrak): passos visibles, fitxa i «Troba-la al cel»
- [x] La Lluna en detall (fase, sortida i posta, properes fases i què s'hi veu millor cada dia); llunes de Júpiter amb prismàtics i fases de Venus; recorregut de l'Estació Espacial al mapa del cel i a la càmera, avís 10 minuts abans i cada pas al calendari
- [x] Càmera de «Troba'l al cel»: la resta d'objectes brillants (Sol, Lluna, planetes, estrelles, cel profund a ull nu i l'ISS) amb el seu nom; tocar-ne un passa a buscar-lo

- [ ] Fase 8 (opcional) — Empaquetar com a app de botiga amb Capacitor
