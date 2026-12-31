import {
  db,
  isConfigured,
  ref,
  onValue
} from "./firebase.js";

import {
  escapeHtml,
  toArray,
  formatPoints
} from "./utils.js";


const $ = (selector) => document.querySelector(selector);

const banner = $("#connection-banner");

let currentData = {};

let serverTimeOffset = 0;

// =====================================================
// SISTEMA DE SONIDO DEL TEMPORIZADOR
// =====================================================

let audioContext = null;

let timerSoundEnabled = false;

let lastAnnouncedActiveGameId = null;
let hasReceivedInitialSnapshot = false;

let soundTimerKey = null;

let lastTickBeat = -1;

let observedRunningTimerKey = null;

let alarmedTimerKey = null;



// =====================================================
// MENSAJES DE CONEXIÓN
// =====================================================

function showBanner(message, type = "notice-info") {

  banner.className = `notice ${type}`;

  banner.textContent = message;

}


// =====================================================
// HORA DEL SERVIDOR FIREBASE
// =====================================================

function serverNow() {

  return Date.now() + serverTimeOffset;

}


// =====================================================
// FORMATO DE TIEMPO
// =====================================================

function formatTimerTime(milliseconds) {

  const seconds = Math.max(
    0,
    Math.ceil(milliseconds / 1000)
  );

  const hours = Math.floor(seconds / 3600);

  const minutes = Math.floor((seconds % 3600) / 60);

  const remainder = seconds % 60;


  if (hours > 0) {

    return `${String(hours).padStart(2, "0")}:${String(minutes).padStart(2, "0")}:${String(remainder).padStart(2, "0")}`;

  }


  return `${String(minutes).padStart(2, "0")}:${String(remainder).padStart(2, "0")}`;

}


// =====================================================
// TIEMPO RESTANTE DEL TEMPORIZADOR
// =====================================================

function getTimerRemaining(timer) {

  if (!timer) return 0;


  if (
    timer.status === "running" &&
    Number.isFinite(Number(timer.endAt))
  ) {

    return Math.max(
      0,
      Number(timer.endAt) - serverNow()
    );

  }


  return Math.max(
    0,
    Number(timer.remainingMs) || 0
  );

}

// =====================================================
// ACTIVAR SONIDO EN EL NAVEGADOR
// =====================================================

async function enableTimerSound() {

  const button = $("#timer-sound-button");

  const AudioContextClass =
    window.AudioContext || window.webkitAudioContext;

  if (!AudioContextClass) {

    button.textContent = "Audio no disponible";

    button.disabled = true;

    return;
  }

  try {

    if (!audioContext) {
      audioContext = new AudioContextClass();
    }

    await audioContext.resume();

    timerSoundEnabled = true;

    button.textContent = "✓ Sonido activado";

    button.classList.add("sound-enabled");

    button.setAttribute("aria-pressed", "true");

    button.disabled = true;

    // Comprobar si ya estamos dentro de los últimos 10 segundos.
    updateTimerPopupClock();

  } catch (error) {

    console.error("No se pudo activar el sonido:", error);

    button.textContent = "Error al activar sonido";

  }

}


// =====================================================
// SONIDO TIC-TAC
// =====================================================

function playClockTick(beatIndex) {

  if (
    !timerSoundEnabled ||
    !audioContext ||
    audioContext.state !== "running"
  ) {
    return;
  }

  const now = audioContext.currentTime;

  const oscillator = audioContext.createOscillator();

  const gain = audioContext.createGain();

  // Alternar dos tonos para simular el tic-tac.
  oscillator.type = "triangle";

  oscillator.frequency.setValueAtTime(
    beatIndex % 2 === 0 ? 1250 : 900,
    now
  );

  gain.gain.setValueAtTime(0.0001, now);

  gain.gain.exponentialRampToValueAtTime(
    0.16,
    now + 0.008
  );

  gain.gain.exponentialRampToValueAtTime(
    0.0001,
    now + 0.075
  );

  oscillator.connect(gain);

  gain.connect(audioContext.destination);

  oscillator.start(now);

  oscillator.stop(now + 0.08);

}


// =====================================================
// ALARMA DE FINALIZACIÓN
// =====================================================

function playTimerAlarm() {

  if (
    !timerSoundEnabled ||
    !audioContext ||
    audioContext.state !== "running"
  ) {
    return;
  }

  const now = audioContext.currentTime;

  // Tres tonos de aviso.
  const alarmSequence = [
    { frequency: 880, start: 0, duration: 0.28 },
    { frequency: 660, start: 0.38, duration: 0.28 },
    { frequency: 880, start: 0.76, duration: 0.48 }
  ];

  alarmSequence.forEach((note) => {

    const oscillator = audioContext.createOscillator();

    const gain = audioContext.createGain();

    const start = now + note.start;

    const end = start + note.duration;

    oscillator.type = "square";

    oscillator.frequency.setValueAtTime(
      note.frequency,
      start
    );

    gain.gain.setValueAtTime(0.0001, start);

    gain.gain.exponentialRampToValueAtTime(
      0.10,
      start + 0.015
    );

    gain.gain.exponentialRampToValueAtTime(
      0.0001,
      end
    );

    oscillator.connect(gain);

    gain.connect(audioContext.destination);

    oscillator.start(start);

    oscillator.stop(end + 0.02);

  });

}

// =====================================================
// FANFARRIA DE INICIO DE NUEVA PRUEBA
// =====================================================

function playGameAnnouncementFanfare() {

  if (
    !timerSoundEnabled ||
    !audioContext ||
    audioContext.state !== "running"
  ) {
    return;
  }

  const now = audioContext.currentTime;

  const master = audioContext.createGain();

  master.gain.setValueAtTime(0.7, now);

  master.connect(audioContext.destination);

  // Secuencia de notas de estilo fanfarria.
  const notes = [
    { frequency: 523.25, start: 0.00, duration: 0.24 },
    { frequency: 659.25, start: 0.24, duration: 0.24 },
    { frequency: 783.99, start: 0.48, duration: 0.24 },
    { frequency: 1046.50, start: 0.72, duration: 0.55 }
  ];

  notes.forEach(note => {

    const oscillator = audioContext.createOscillator();

    const filter = audioContext.createBiquadFilter();

    const gain = audioContext.createGain();

    const start = now + note.start;

    const end = start + note.duration;

    // Sonido de instrumento de metal.
    oscillator.type = "sawtooth";

    oscillator.frequency.setValueAtTime(
      note.frequency,
      start
    );

    filter.type = "lowpass";

    filter.frequency.setValueAtTime(
      2200,
      start
    );

    filter.Q.setValueAtTime(
      1.2,
      start
    );

    gain.gain.setValueAtTime(
      0.0001,
      start
    );

    gain.gain.exponentialRampToValueAtTime(
      0.13,
      start + 0.035
    );

    gain.gain.setValueAtTime(
      0.13,
      end - 0.05
    );

    gain.gain.exponentialRampToValueAtTime(
      0.0001,
      end
    );

    oscillator.connect(filter);

    filter.connect(gain);

    gain.connect(master);

    oscillator.start(start);

    oscillator.stop(end + 0.02);

  });

}


// =====================================================
// CONTROL DE SONIDOS SEGÚN EL TIEMPO RESTANTE
// =====================================================

function updateTimerSounds(timer, remaining) {

  if (!timer?.visible || timer.status === "closed") {
    return;
  }

  // Identificar cada ejecución del temporizador.
  const currentTimerKey =
    `${timer.gameId}:${timer.startedAt || timer.endAt || ""}`;


  // Detectar si se ha iniciado un temporizador nuevo.
  if (currentTimerKey !== soundTimerKey) {

    soundTimerKey = currentTimerKey;

    lastTickBeat = -1;

    observedRunningTimerKey = null;

  }


  // Mientras el temporizador esté funcionando.
  if (
    timer.status === "running" &&
    remaining > 0
  ) {

    observedRunningTimerKey = currentTimerKey;


    // Activar los sonidos durante los últimos 10 segundos.
    if (remaining <= 10000) {

      // Dos sonidos por segundo durante 10 segundos.
      const beatIndex = Math.min(
        19,
        Math.floor((10000 - remaining) / 500)
      );


      // Evitar repetir el mismo sonido.
      if (
        beatIndex > lastTickBeat &&
        timerSoundEnabled
      ) {

        lastTickBeat = beatIndex;

        playClockTick(beatIndex);

      }

    } else {

      lastTickBeat = -1;

    }

  }


  // Al llegar a cero, lanzar una única alarma.
  if (
    timer.status === "running" &&
    remaining <= 0
  ) {

    if (
      observedRunningTimerKey === currentTimerKey &&
      alarmedTimerKey !== currentTimerKey
    ) {

      // Registrar la alarma antes de reproducirla.
      // Así evitamos que se repita con las actualizaciones de Firebase.

      alarmedTimerKey = currentTimerKey;

      playTimerAlarm();

    }

  }

}


// =====================================================
// CALCULAR CLASIFICACIÓN GENERAL
// =====================================================

function computeRanking(data) {

  const players = toArray(data.players);

  const teams = toArray(data.teams);

  const games = toArray(data.games)
    .sort((a, b) => (a.order || 0) - (b.order || 0));

  const scores = data.scores || {};


  const ranking = players.map((player) => {

    let total = 0;


    for (const game of games) {

      const gameScores = scores[game.id] || {};


      if (game.mode === "teams") {

        // En juegos por equipos, cada integrante
        // recibe individualmente los puntos del equipo.

        for (const team of teams) {

          if (
            team.members &&
            team.members[player.id] &&
            gameScores[team.id]
          ) {

            total +=
              Number(gameScores[team.id].points) || 0;

          }

        }


      } else {

        // En juegos individuales, suma directamente
        // la puntuación del participante.

        total +=
          Number(gameScores[player.id]?.points) || 0;

      }

    }


    return {
      ...player,
      total
    };

  });


  ranking.sort(
    (a, b) =>
      b.total - a.total ||
      a.name.localeCompare(b.name, "es")
  );


  return {
    ranking,
    teams,
    games,
    scores
  };

}


// =====================================================
// PODIO
// =====================================================

function renderPodium(ranking) {

  const podium = $("#podium");


  if (!ranking.length) {

    podium.innerHTML = "";

    return;

  }


  const medals = ["🥇", "🥈", "🥉"];


  podium.innerHTML = ranking.slice(0, 3)
    .map((player, index) => `

      <article class="podium-card podium-${index + 1}">

        <div class="podium-medal">
          ${medals[index]}
        </div>

        <div class="podium-position">
          ${index + 1}º PUESTO
        </div>

        <div class="podium-name">
          ${escapeHtml(player.name)}
        </div>

        <div class="podium-points">
          ${formatPoints(player.total)}
          <span>pts</span>
        </div>

      </article>

    `).join("");

}


// =====================================================
// TABLA DE CLASIFICACIÓN
// =====================================================

function renderRanking(ranking) {

  const body = $("#ranking-body");


  if (!ranking.length) {

    body.innerHTML = `
      <tr>
        <td colspan="3" class="empty-cell">
          Todavía no hay participantes.
          El administrador puede añadirlos desde el panel.
        </td>
      </tr>
    `;

    return;

  }


  body.innerHTML = ranking.map((player, index) => `

    <tr class="${index < 3 ? `rank-top rank-${index + 1}` : ""}">

      <td class="rank-cell">

        ${
          index + 1 < 4
            ? ["🥇", "🥈", "🥉"][index]
            : String(index + 1).padStart(2, "0")
        }

      </td>

      <td>

        <span class="player-name">
          ${escapeHtml(player.name)}
        </span>

        ${
          index === 0
            ? '<span class="leader-tag">LÍDER</span>'
            : ""
        }

      </td>

      <td class="points-cell">
        ${formatPoints(player.total)}
        <span>pts</span>
      </td>

    </tr>

  `).join("");

}


// =====================================================
// REGLAS DE PUNTUACIÓN DEL BANNER
// =====================================================

function renderScoringRules(rules) {

  const items = Array.isArray(rules)
    ? rules
    : Object.values(rules || {});


  const validRules = items.filter(
    (rule) =>
      rule &&
      String(rule.condition || "").trim()
  );


  if (!validRules.length) {

    return `
      <p class="scoring-empty">
        La organización anunciará cómo se puntúa esta prueba.
      </p>
    `;

  }


  return validRules.map((rule) => `

    <div class="hero-rule-row">

      <span>
        ${escapeHtml(rule.condition)}
      </span>

      <strong>
        ${formatPoints(rule.points)}
        <small>pts</small>
      </strong>

    </div>

  `).join("");

}


// =====================================================
// BANNER DINÁMICO
// =====================================================

function renderActiveHero(games, playerCount) {

const activeGame = games.find(
  game =>
    game.status === "active" &&
    game.visible !== false
);

  const defaultHero = $("#hero-default");

  const activeHero = $("#hero-active");


  // Si no hay prueba activa, mostrar banner original.
  if (!activeGame) {

    defaultHero.hidden = false;

    activeHero.hidden = true;

    return;

  }


  // Si hay prueba activa, mostrar banner dinámico.
  defaultHero.hidden = true;

  activeHero.hidden = false;


  $("#active-game-title").textContent =
    activeGame.name || "Prueba en curso";


  $("#active-game-description").textContent =
    activeGame.description ||
    "Sigue las indicaciones de la organización y consigue la mejor puntuación.";


  $("#active-game-mode").textContent =
    activeGame.mode === "teams"
      ? "POR EQUIPOS"
      : "INDIVIDUAL";


  $("#player-count-active").textContent =
    playerCount;


  $("#game-count-active").textContent =
    games.length;


  $("#active-scoring-rules").innerHTML =
    renderScoringRules(activeGame.scoringRules);

}


// =====================================================
// TARJETAS DE LAS PRUEBAS
// =====================================================

function renderGames(games, teams, players, scores) {

  const grid = $("#games-grid");


  if (!games.length) {

    grid.innerHTML = `
      <div class="empty-game-card">
        Todavía no se han configurado pruebas.
      </div>
    `;

    return;

  }


  // Índice de participantes para localizar sus nombres.
  const playersById = Object.fromEntries(
    players.map((player) => [player.id, player])
  );


  grid.innerHTML = games.map((game, index) => {

    const resultMap = scores[game.id] || {};

    const isTeamGame = game.mode === "teams";

    const entries = isTeamGame ? teams : players;


    // Preparar los resultados.
    const results = entries

      .filter((entry) => resultMap[entry.id])

      .map((entry) => ({

        name: entry.name,

        members: isTeamGame
          ? Object.keys(entry.members || {})
              .map((id) => playersById[id]?.name)
              .filter(Boolean)
          : [],

        points:
          Number(resultMap[entry.id].points) || 0

      }))

      .sort((a, b) => b.points - a.points);


    const modeLabel = isTeamGame
      ? "POR EQUIPOS"
      : "INDIVIDUAL";


    const statusLabel = game.status === "active"

      ? "● En directo"

      : game.status === "finished"

        ? "✓ Finalizada"

        : "◷ Pendiente";


    // Resultados de la prueba.
    const resultHtml = results.length

      ? `

        <div class="game-results">

          ${results.slice(0, 3).map((result, place) => `

            <div class="game-result-row">

              <span class="game-result-place">
                ${place + 1}.
              </span>

              <div class="game-result-player">

                <strong class="game-result-name">
                  ${escapeHtml(result.name)}
                </strong>

                ${
                  result.members.length
                    ? `
                      <small class="game-result-members">
                        ${result.members.map(escapeHtml).join(" · ")}
                      </small>
                    `
                    : ""
                }

              </div>

              <strong class="game-result-points">
                ${formatPoints(result.points)} pts
              </strong>

            </div>

          `).join("")}

          ${
            results.length > 3
              ? `
                <div class="game-more">
                  + ${results.length - 3} resultados más
                </div>
              `
              : ""
          }

        </div>

      `

      : '<p class="game-pending">Pendiente de puntuaciones</p>';


    // Tarjeta final.
    return `

      <article class="game-card ${
        game.status === "active" ? "game-card-active" : ""
      }">

        <div class="game-card-top">

          <span class="game-number">
            PRUEBA ${String(game.order || index + 1).padStart(2, "0")}
          </span>

          <span class="game-mode">
            ${modeLabel}
          </span>

        </div>

        <h3>
          ${escapeHtml(game.name)}
        </h3>

        <div class="game-card-status ${
          game.status === "finished"
            ? "is-finished"
            : game.status === "active"
              ? "is-active"
              : ""
        }">
          ${statusLabel}
        </div>

        ${resultHtml}

      </article>

    `;

  }).join("");

}


// =====================================================
// MOSTRAR POPUP DEL TEMPORIZADOR
// =====================================================

function renderTimerPopup() {

  const overlay = $("#timer-overlay");

  const timer = currentData.timer;

  const game = timer?.gameId
    ? currentData.games?.[timer.gameId]
    : null;


if (
  !timer?.visible ||
  timer.status === "closed" ||
  !game ||
  game.visible === false
) {

    overlay.hidden = true;

    overlay.setAttribute("aria-hidden", "true");

    $("#timer-dialog")?.classList.remove(
      "is-urgent",
      "is-paused",
      "is-ended"
    );

    return;

  }


  overlay.hidden = false;

  overlay.setAttribute("aria-hidden", "false");


  $("#timer-popup-game").textContent =
    game.name || "PRUEBA ACTIVA";


  $("#timer-popup-title").textContent =
    game.name || "¡Que comience el desafío!";


  $("#timer-popup-description").textContent =
    game.description ||
    "El tiempo está corriendo. ¡Mucha suerte!";


  updateTimerPopupClock();

}


// =====================================================
// ACTUALIZAR CUENTA ATRÁS
// =====================================================

function updateTimerPopupClock() {

  const overlay = $("#timer-overlay");

  const timer = currentData.timer;


  if (overlay.hidden || !timer?.visible) return;


  const dialog = $("#timer-dialog");

  const countdown = $("#timer-countdown");

  const state = $("#timer-popup-state");

  const message = $("#timer-popup-message");


  const remaining = getTimerRemaining(timer);

  // Gestionar los efectos de sonido del temporizador.
updateTimerSounds(timer, remaining);


  const expired =
    timer.status === "running" && remaining <= 0;


  const urgent =
    timer.status === "running" &&
    remaining > 0 &&
    remaining <= 10000;


  countdown.textContent =
    formatTimerTime(remaining);


  dialog.classList.toggle(
    "is-urgent",
    urgent
  );


  dialog.classList.toggle(
    "is-paused",
    timer.status === "paused"
  );


  dialog.classList.toggle(
    "is-ended",
    expired
  );


  if (expired) {

    state.textContent = "TIEMPO AGOTADO";

    message.textContent =
      "¡SE HA ACABADO EL TIEMPO!";

  } else if (timer.status === "paused") {

    state.textContent = "PAUSADO";

    message.textContent =
      "EL TEMPORIZADOR ESTÁ EN PAUSA";

  } else {

    state.textContent = "EN MARCHA";

    message.textContent =
      "TIEMPO RESTANTE";

  }

}


// =====================================================
// CONEXIÓN CON FIREBASE
// =====================================================

if (!isConfigured) {

  showBanner(
    "Falta configurar Firebase. Sigue los pasos del README para conectar la base de datos.",
    "notice-warning"
  );

  $("#games-grid").innerHTML = `
    <div class="empty-game-card">
      Conecta Firebase para activar el marcador en directo.
    </div>
  `;


} else {
// Activar sonido mediante interacción del usuario.
$("#timer-sound-button").addEventListener(
  "click",
  enableTimerSound
);

  // Sincronizar la hora con el servidor Firebase.
  onValue(
    ref(db, ".info/serverTimeOffset"),
    (snapshot) => {

      serverTimeOffset =
        Number(snapshot.val()) || 0;

      updateTimerPopupClock();

    }
  );


  // Escuchar todos los cambios de la base de datos.
  onValue(
    ref(db, "/"),
    (snapshot) => {

      currentData = snapshot.val() || {};


      const {
        ranking,
        teams,
        games
      } = computeRanking(currentData);

      // Solo mostrar pruebas publicadas.
const publicGames = games.filter(
  game => game.visible !== false
);

      // Detectar una nueva prueba visible y activa.
const activeGame = games.find(
  game =>
    game.status === "active" &&
    game.visible !== false
);

const activeGameId = activeGame?.id || null;

// No reproducir sonido al cargar la web por primera vez.
// Solo cuando cambia la prueba activa.
if (
  hasReceivedInitialSnapshot &&
  activeGameId &&
  activeGameId !== lastAnnouncedActiveGameId
) {
  playGameAnnouncementFanfare();
}

lastAnnouncedActiveGameId = activeGameId;

hasReceivedInitialSnapshot = true;


      const players = toArray(
        currentData.players
      );


      $("#player-count").textContent =
        players.length;


      $("#game-count").textContent =
        publicGames.length;


      renderPodium(ranking);

      renderRanking(ranking);

      renderGames(
        publicGames,
        teams,
        players,
        currentData.scores || {}
      );

      renderActiveHero(
        publicGames,
        players.length
      );

      renderTimerPopup();


      showBanner(
        "Marcador conectado · Las puntuaciones se actualizan automáticamente.",
        "notice-success"
      );

    },


    (error) => {

      showBanner(
        `No se puede leer el marcador: ${error.message}`,
        "notice-error"
      );

    }

  );


  // Actualizar la cuenta atrás cada 200 ms.
  window.setInterval(
    updateTimerPopupClock,
    200
  );

}