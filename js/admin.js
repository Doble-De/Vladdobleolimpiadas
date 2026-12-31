import {
  auth,
  db,
  isConfigured,
  adminUid,
  onAuthStateChanged,
  GoogleAuthProvider,
  signInWithPopup,
  signOut,
  ref,
  onValue,
  set,
  push,
  remove,
  update
} from "./firebase.js";

import {
  escapeHtml,
  toArray,
  formatPoints
} from "./utils.js";


const $ = (selector) => document.querySelector(selector);

const loginCard = $("#login-card");
const adminPanel = $("#admin-panel");
const connection = $("#admin-connection");

let currentData = {};
let serverTimeOffset = 0;
let timerStatusInterval = null;


// =====================================================
// UTILIDADES
// =====================================================

function notice(element, message, type = "notice-info") {
  element.hidden = false;
  element.className = `notice ${type}`;
  element.textContent = message;
}


function feedback(message, ok = true) {
  const target = $("#score-feedback");

  target.textContent = message;

  target.className =
    `form-message ${ok ? "success-text" : "error-text"}`;
}


function showAdminMessage(message, type = "notice-info") {
  notice($("#admin-feedback"), message, type);
}


function escapeAttr(value = "") {
  return escapeHtml(value);
}


function serverNow() {
  return Date.now() + serverTimeOffset;
}


function getTimerRemaining(timer = currentData.timer) {
  if (!timer) return 0;

  if (
    timer.status === "running" &&
    Number.isFinite(Number(timer.endAt))
  ) {
    return Math.max(0, Number(timer.endAt) - serverNow());
  }

  return Math.max(0, Number(timer.remainingMs) || 0);
}


function formatTimerTime(milliseconds) {
  const seconds = Math.max(0, Math.ceil(milliseconds / 1000));

  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  const remainder = seconds % 60;

  if (hours > 0) {
    return `${String(hours).padStart(2, "0")}:${String(minutes).padStart(2, "0")}:${String(remainder).padStart(2, "0")}`;
  }

  return `${String(minutes).padStart(2, "0")}:${String(remainder).padStart(2, "0")}`;
}


// =====================================================
// PARTICIPANTES
// =====================================================

function renderParticipants() {
  const players = toArray(currentData.players);

  $("#players-list").innerHTML = players.length
    ? players.map((player) => `
        <div class="manage-row">
          <span>${escapeHtml(player.name)}</span>

          <button
            class="text-action danger"
            data-action="delete-player"
            data-id="${escapeAttr(player.id)}"
            type="button"
          >
            Eliminar
          </button>
        </div>
      `).join("")
    : '<p class="muted">Aún no hay participantes.</p>';

  $("#team-members").innerHTML = players.length
    ? players.map((player) => `
        <label class="member-option">
          <input
            type="checkbox"
            name="team-member"
            value="${escapeAttr(player.id)}"
          >
          <span>${escapeHtml(player.name)}</span>
        </label>
      `).join("")
    : '<p class="muted">Primero añade participantes.</p>';
}


// =====================================================
// EQUIPOS
// =====================================================

function renderTeams() {
  const teams = toArray(currentData.teams);
  const players = currentData.players || {};

  $("#teams-list").innerHTML = teams.length
    ? teams.map((team) => {

        const memberNames = Object.keys(team.members || {})
          .map((id) => players[id]?.name)
          .filter(Boolean);

        return `
          <div class="manage-row manage-row-column">

            <div class="manage-row-main">

              <strong>${escapeHtml(team.name)}</strong>

              <button
                class="text-action danger"
                data-action="delete-team"
                data-id="${escapeAttr(team.id)}"
                type="button"
              >
                Eliminar
              </button>

            </div>

            <span class="muted small">
              ${memberNames.map(escapeHtml).join(" · ") || "Sin miembros"}
            </span>

          </div>
        `;
      }).join("")
    : '<p class="muted">Todavía no hay equipos.</p>';
}


// =====================================================
// ESTADOS DE LAS PRUEBAS
// =====================================================

function getGameStatusLabel(status) {
  if (status === "active") return "En curso";

  if (status === "finished") return "Finalizada";

  return "Pendiente";
}


// =====================================================
// SELECTOR DE PRUEBAS DEL TEMPORIZADOR
// =====================================================

function populateTimerGameSelect(games) {
  const select = $("#timer-game-select");

  const previous = select.value;

  const activeGame = games.find(
    (game) => game.status === "active"
  );

  select.innerHTML =
    '<option value="">Selecciona una prueba</option>' +
    games.map((game) => `
      <option value="${escapeAttr(game.id)}">
        ${escapeHtml(game.name)}
        ·
        ${game.mode === "teams" ? "Equipos" : "Individual"}
      </option>
    `).join("");

  if (games.some((game) => game.id === previous)) {
    select.value = previous;
  } else if (activeGame) {
    select.value = activeGame.id;
  }
}


// =====================================================
// ESTADO DEL TEMPORIZADOR EN ADMINISTRACIÓN
// =====================================================

function updateTimerStatusDisplay() {
  const timer = currentData.timer || null;

  const status = $("#timer-admin-status");

  const pauseButton = $("#timer-pause-button");
  const resumeButton = $("#timer-resume-button");
  const closeButton = $("#timer-close-button");
  const startButton = $("#timer-start-button");


  if (!timer || !timer.visible || timer.status === "closed") {

    status.textContent =
      "No hay ningún temporizador visible para los participantes.";

    status.className = "timer-admin-status";

    pauseButton.disabled = true;
    resumeButton.disabled = true;
    closeButton.disabled = true;

    startButton.disabled = !$("#timer-game-select").value;

    return;
  }


  const remaining = getTimerRemaining(timer);

  const isExpired =
    timer.status === "running" && remaining <= 0;

  const game = currentData.games?.[timer.gameId];

  const gameName = game?.name || "Prueba";


  if (isExpired) {

    status.textContent =
      `${gameName} · Tiempo agotado. El popup sigue visible para los participantes.`;

    status.className = "timer-admin-status is-ended";

  } else if (timer.status === "paused") {

    status.textContent =
      `${gameName} · Temporizador pausado en ${formatTimerTime(remaining)}.`;

    status.className = "timer-admin-status is-paused";

  } else {

    status.textContent =
      `${gameName} · Temporizador en marcha: ${formatTimerTime(remaining)}.`;

    status.className = "timer-admin-status is-running";

  }


  pauseButton.disabled =
    timer.status !== "running" || isExpired;

  resumeButton.disabled =
    timer.status !== "paused" || remaining <= 0;

  closeButton.disabled = !timer.visible;

  startButton.disabled = !$("#timer-game-select").value;
}


function renderTimerControls(games) {
  populateTimerGameSelect(games);
  updateTimerStatusDisplay();
}


// =====================================================
// LISTADO DE PRUEBAS
// =====================================================

function renderGames() {

  const games = toArray(currentData.games)
    .sort((a, b) => (a.order || 0) - (b.order || 0));

  $("#games-list-admin").innerHTML = games.length

    ? games.map((game) => {

        const active = game.status === "active";

        // Los registros anteriores sin visible se consideran visibles.
        const isVisible = game.visible !== false;

        const statusText = getGameStatusLabel(game.status);

        const scoringCount = Object.values(
          game.scoringRules || {}
        ).filter(rule => rule && rule.condition).length;

        return `
          <div class="manage-row manage-row-column">

            <div class="manage-row-main">

              <strong>${escapeHtml(game.name)}</strong>

              <span class="game-mode">
                ${game.mode === "teams" ? "EQUIPOS" : "INDIVIDUAL"}
              </span>

              <span class="visibility-badge ${
                isVisible ? "visible" : "hidden-game"
              }">
                ${isVisible ? "VISIBLE" : "OCULTA"}
              </span>

            </div>

            ${
              game.description
                ? `<span class="muted small">
                    ${escapeHtml(game.description)}
                   </span>`
                : ""
            }

            <div class="manage-row-main game-admin-actions-row">

              <span class="muted small">
                Prueba ${game.order || "—"}
                · ${statusText}
                · ${scoringCount} reglas
              </span>

              <span class="manage-actions">

                <button
                  class="text-action"
                  data-action="activate-game"
                  data-id="${escapeAttr(game.id)}"
                  type="button"
                  ${active ? "disabled" : ""}
                >
                  ${active ? "En curso" : "Activar"}
                </button>

                <button
                  class="text-action"
                  data-action="toggle-visibility"
                  data-id="${escapeAttr(game.id)}"
                  type="button"
                >
                  ${isVisible ? "Ocultar" : "Mostrar"}
                </button>

                <button
                  class="text-action"
                  data-action="rename-game"
                  data-id="${escapeAttr(game.id)}"
                  type="button"
                >
                  Renombrar
                </button>

                <button
                  class="text-action"
                  data-action="toggle-game"
                  data-id="${escapeAttr(game.id)}"
                  data-status="${escapeAttr(game.status || "open")}"
                  type="button"
                >
                  ${game.status === "finished" ? "Reabrir" : "Finalizar"}
                </button>

                <button
                  class="text-action danger"
                  data-action="delete-game"
                  data-id="${escapeAttr(game.id)}"
                  type="button"
                >
                  Eliminar
                </button>

              </span>

            </div>

          </div>
        `;

      }).join("")

    : '<p class="muted">Todavía no hay pruebas.</p>';


  const selected = $("#score-game").value;

  $("#score-game").innerHTML =
    '<option value="">Selecciona una prueba</option>' +
    games.map(game => `
      <option value="${escapeAttr(game.id)}">
        ${escapeHtml(game.name)}
        · ${game.mode === "teams" ? "Equipos" : "Individual"}
      </option>
    `).join("");


  if (games.some(game => game.id === selected)) {
    $("#score-game").value = selected;
  }

  updateScoreEntries();

  renderTimerControls(games);

}


// =====================================================
// RESUMEN DE PUNTUACIONES
// =====================================================

function renderScoreOverview() {

  const games = toArray(currentData.games)
    .sort((a, b) => (a.order || 0) - (b.order || 0));

  const teams = currentData.teams || {};
  const players = currentData.players || {};
  const scores = currentData.scores || {};

  const rows = [];


  for (const game of games) {

    for (const [entryId, score] of Object.entries(
      scores[game.id] || {}
    )) {

      const entry = game.mode === "teams"
        ? teams[entryId]
        : players[entryId];

      if (entry) {

        rows.push(`
          <div class="score-overview-row">

            <span>
              ${escapeHtml(game.name)}
              ·
              ${escapeHtml(entry.name)}
            </span>

            <strong>
              ${formatPoints(score.points)} pts
            </strong>

          </div>
        `);

      }
    }
  }


  $("#score-overview").innerHTML = rows.length

    ? `<h3>Resultados guardados</h3>${rows.join("")}`

    : '<p class="muted">Aún no se han guardado puntuaciones.</p>';
}


// =====================================================
// SELECTOR DE PARTICIPANTES Y EQUIPOS PARA PUNTUACIONES
// =====================================================

function updateScoreEntries() {

  const gameId = $("#score-game").value;

  const select = $("#score-entry");

  const game = currentData.games?.[gameId];


  select.innerHTML =
    '<option value="">Selecciona participante o equipo</option>';

  select.disabled = !game;


  if (!game) return;


  const items = game.mode === "teams"
    ? toArray(currentData.teams)
    : toArray(currentData.players);


  select.innerHTML += items.map((item) => `
    <option value="${escapeAttr(item.id)}">
      ${escapeHtml(item.name)}
    </option>
  `).join("");
}


// =====================================================
// REGLAS DE PUNTUACIÓN
// =====================================================

function buildScoringRuleRow(condition = "", points = "") {

  return `
    <div class="scoring-rule-row">

      <input
        class="rule-condition"
        type="text"
        maxlength="90"
        placeholder="Ej. Menos de 30 segundos"
        value="${escapeAttr(condition)}"
      >

      <input
        class="rule-points"
        type="number"
        min="0"
        max="100000"
        step="1"
        placeholder="Puntos"
        value="${escapeAttr(points)}"
      >

      <button
        class="remove-rule-button"
        data-action="remove-scoring-rule"
        type="button"
        aria-label="Eliminar regla"
      >
        ×
      </button>

    </div>
  `;
}


function addScoringRuleRow() {

  $("#game-scoring-rules").insertAdjacentHTML(
    "beforeend",
    buildScoringRuleRow()
  );
}


function collectScoringRules() {

  const rows = [
    ...document.querySelectorAll(".scoring-rule-row")
  ];

  const rules = [];


  for (const row of rows) {

    const condition = row
      .querySelector(".rule-condition")
      .value.trim();

    const pointsRaw = row
      .querySelector(".rule-points")
      .value.trim();


    if (!condition && !pointsRaw) continue;


    if (!condition || pointsRaw === "") {
      throw new Error(
        "Completa tanto la condición como los puntos de cada regla."
      );
    }


    const points = Number(pointsRaw);


    if (!Number.isInteger(points) || points < 0) {
      throw new Error(
        "Los puntos de cada regla deben ser un número entero igual o superior a cero."
      );
    }


    rules.push({
      condition,
      points
    });
  }


  return rules;
}


// =====================================================
// AUTENTICACIÓN GOOGLE
// =====================================================

async function handleGoogleLogin() {

  $("#login-error").textContent = "";

  try {

    const provider = new GoogleAuthProvider();

    provider.setCustomParameters({
      prompt: "select_account"
    });

    await signInWithPopup(auth, provider);

  } catch (error) {

    const messages = {

      "auth/popup-blocked":
        "El navegador ha bloqueado la ventana de Google. Permite las ventanas emergentes y vuelve a intentarlo.",

      "auth/popup-closed-by-user":
        "Has cerrado la ventana de acceso antes de terminar.",

      "auth/unauthorized-domain":
        "Este dominio no está autorizado. Añádelo en Firebase Authentication → Configuración → Dominios autorizados."

    };

    $("#login-error").textContent =
      messages[error.code] ||
      `No se pudo iniciar sesión con Google (${error.code || "error"}).`;

  }
}


// =====================================================
// CREAR PARTICIPANTES
// =====================================================

async function handlePlayerCreate(event) {

  event.preventDefault();

  const input = $("#player-name");

  const name = input.value.trim();

  if (!name) return;


  try {

    const newRef = push(ref(db, "players"));

    await set(newRef, {
      name,
      createdAt: Date.now()
    });

    input.value = "";

    showAdminMessage(
      `${name} se ha añadido a la competición.`,
      "notice-success"
    );

  } catch (error) {

    showAdminMessage(
      `No se pudo añadir: ${error.message}`,
      "notice-error"
    );

  }
}


// =====================================================
// CREAR EQUIPOS
// =====================================================

async function handleTeamCreate(event) {

  event.preventDefault();

  const name = $("#team-name").value.trim();

  const selected = [
    ...document.querySelectorAll(
      'input[name="team-member"]:checked'
    )
  ].map((input) => input.value);


  if (!name || selected.length === 0) {

    showAdminMessage(
      "Escribe un nombre y selecciona al menos un miembro para el equipo.",
      "notice-warning"
    );

    return;
  }


  const members = Object.fromEntries(
    selected.map((id) => [id, true])
  );


  try {

    await set(push(ref(db, "teams")), {
      name,
      members,
      createdAt: Date.now()
    });

    $("#team-name").value = "";

    document.querySelectorAll(
      'input[name="team-member"]'
    ).forEach((input) => {
      input.checked = false;
    });

    showAdminMessage(
      `Equipo «${name}» creado.`,
      "notice-success"
    );

  } catch (error) {

    showAdminMessage(
      `No se pudo crear el equipo: ${error.message}`,
      "notice-error"
    );

  }
}


// =====================================================
// CREAR PRUEBAS
// =====================================================

async function handleGameCreate(event) {

  event.preventDefault();

  const name = $("#game-name").value.trim();

  const description = $("#game-description").value.trim();

  const mode = $("#game-mode").value;

  if (!name) return;


  let scoringRules;

  try {

    scoringRules = collectScoringRules();

  } catch (error) {

    showAdminMessage(
      error.message,
      "notice-warning"
    );

    return;
  }


  const games = toArray(currentData.games);

  const order = games.reduce(
    (highest, game) =>
      Math.max(highest, Number(game.order) || 0),
    0
  ) + 1;


  try {

    await set(push(ref(db, "games")), {
  name,
  description,
  mode,
  scoringRules,
  order,

  status: "open",

  // Las nuevas pruebas empiezan ocultas.
  visible: false,

  createdAt: Date.now()
});


    $("#game-name").value = "";

    $("#game-description").value = "";

    $("#game-scoring-rules").innerHTML =
      buildScoringRuleRow();


    showAdminMessage(
      `Prueba ${order} creada.`,
      "notice-success"
    );


  } catch (error) {

    showAdminMessage(
      `No se pudo crear la prueba: ${error.message}`,
      "notice-error"
    );

  }
}


// =====================================================
// GUARDAR PUNTUACIONES
// =====================================================

async function handleScoreSave(event) {

  event.preventDefault();

  const gameId = $("#score-game").value;

  const entryId = $("#score-entry").value;

  const pointsRaw = $("#score-points").value;

  const points = Number(pointsRaw);


  if (
    !gameId ||
    !entryId ||
    pointsRaw === "" ||
    !Number.isInteger(points) ||
    points < 0
  ) {

    feedback(
      "Selecciona una prueba, un participante/equipo e introduce puntos enteros no negativos.",
      false
    );

    return;
  }


  try {

    await set(
      ref(db, `scores/${gameId}/${entryId}`),

      {
        points,
        updatedAt: serverNow()
      }
    );


    feedback(
      "Puntuación guardada. La clasificación pública se actualizará automáticamente.",
      true
    );

    $("#score-points").value = "";


  } catch (error) {

    feedback(
      `No se pudo guardar la puntuación: ${error.message}`,
      false
    );

  }
}


// =====================================================
// ACTIVAR UNA PRUEBA SIN TEMPORIZADOR
// =====================================================

async function activateGame(gameId) {

  const updates = {};


  for (const game of toArray(currentData.games)) {

    if (
      game.status === "active" &&
      game.id !== gameId
    ) {

      updates[`games/${game.id}/status`] = "open";
      // Al activar una prueba, hacerla visible automáticamente.
updates[`games/${gameId}/visible`] = true;

    }
  }


  updates[`games/${gameId}/status`] = "active";


  const timer = currentData.timer;


  if (timer?.visible && timer.gameId !== gameId) {

    updates.timer = {

      ...timer,

      visible: false,

      status: "closed",

      remainingMs: 0,

      endAt: null,

      closedAt: serverNow()

    };
  }


  await update(ref(db), updates);
}


// =====================================================
// GESTIONAR PARTICIPANTES, EQUIPOS Y PRUEBAS
// =====================================================

async function handleManageClick(event) {

  const button = event.target.closest("button[data-action]");

  if (!button) return;


  const { action, id } = button.dataset;


  try {

    if (action === "delete-player") {

      if (!confirm(
        "¿Eliminar este participante? También dejará de aparecer en la clasificación."
      )) return;

      await remove(ref(db, `players/${id}`));


    } else if (action === "delete-team") {

      if (!confirm(
        "¿Eliminar este equipo? Las puntuaciones guardadas de ese equipo dejarán de mostrarse."
      )) return;

      await remove(ref(db, `teams/${id}`));


    } else if (action === "delete-game") {

      if (!confirm(
        "¿Eliminar esta prueba y todas sus puntuaciones? Esta acción no se puede deshacer."
      )) return;

      const updates = {

        [`games/${id}`]: null,

        [`scores/${id}`]: null

      };


      if (
        currentData.timer?.gameId === id &&
        currentData.timer?.visible
      ) {

        updates.timer = {

          ...currentData.timer,

          visible: false,

          status: "closed",

          remainingMs: 0,

          endAt: null

        };

      }


      await update(ref(db), updates);

      } else if (action === "toggle-visibility") {

  const game = currentData.games?.[id];

  if (!game) return;

  // Si está oculta, mostrarla.
  // Si está visible, ocultarla.
  const nextVisibility = game.visible === false;

  await update(
    ref(db, `games/${id}`),
    {
      visible: nextVisibility,
      visibilityUpdatedAt: serverNow()
    }
  );

  showAdminMessage(
    nextVisibility
      ? `La prueba «${game.name}» ya es visible para los participantes.`
      : `La prueba «${game.name}» se ha ocultado.`,
    "notice-success"
  );

} else if (action === "activate-game") {
  await activateGame(id);

    } else if (action === "activate-game") {

      await activateGame(id);


    } else if (action === "toggle-game") {

      const next =
        button.dataset.status === "finished"
          ? "open"
          : "finished";


      const updates = {
        [`games/${id}/status`]: next
      };


      if (
        next === "finished" &&
        currentData.timer?.gameId === id &&
        currentData.timer?.visible
      ) {

        updates.timer = {

          ...currentData.timer,

          visible: false,

          status: "closed",

          remainingMs: 0,

          endAt: null,

          closedAt: serverNow()

        };

      }


      await update(ref(db), updates);


    } else if (action === "rename-game") {

      const currentName =
        currentData.games?.[id]?.name || "";

      const nextName = prompt(
        "Nuevo nombre de la prueba:",
        currentName
      );


      if (nextName === null || !nextName.trim()) return;


      await update(
        ref(db, `games/${id}`),
        {
          name: nextName.trim().slice(0, 48)
        }
      );

    }


    showAdminMessage(
      "Cambios guardados.",
      "notice-success"
    );


  } catch (error) {

    showAdminMessage(
      `No se pudo completar la acción: ${error.message}`,
      "notice-error"
    );

  }
}


// =====================================================
// INICIAR TEMPORIZADOR Y PRUEBA
// =====================================================

async function handleTimerStart() {

  const gameId = $("#timer-game-select").value;

  const minutesRaw = $("#timer-minutes").value;

  const secondsRaw = $("#timer-seconds").value;

  const minutes = Number(minutesRaw);

  const seconds = Number(secondsRaw);


  if (!gameId || !currentData.games?.[gameId]) {

    showAdminMessage(
      "Selecciona la prueba que va a comenzar.",
      "notice-warning"
    );

    return;
  }


  if (
    minutesRaw === "" ||
    secondsRaw === "" ||
    !Number.isInteger(minutes) ||
    !Number.isInteger(seconds) ||
    minutes < 0 ||
    seconds < 0 ||
    seconds > 59
  ) {

    showAdminMessage(
      "Introduce una duración válida en minutos y segundos.",
      "notice-warning"
    );

    return;
  }


  const durationMs =
    (minutes * 60 + seconds) * 1000;


  if (durationMs <= 0) {

    showAdminMessage(
      "El temporizador debe durar al menos un segundo.",
      "notice-warning"
    );

    return;
  }


  if (
    currentData.timer?.visible &&
    currentData.timer.status !== "closed"
  ) {

    if (!confirm(
      "Ya hay un temporizador visible. ¿Quieres sustituirlo por el nuevo?"
    )) return;

  }


  const now = serverNow();

  const updates = {};


  // Desactivar cualquier otra prueba activa.
  for (const game of toArray(currentData.games)) {

    if (
      game.status === "active" &&
      game.id !== gameId
    ) {

      updates[`games/${game.id}/status`] = "open";

    }
  }


  // Activar la prueba seleccionada.
  updates[`games/${gameId}/status`] = "active";
  updates[`games/${gameId}/visible`] = true;


  // Guardar el temporizador en Firebase.
  updates.timer = {

    visible: true,

    status: "running",

    gameId,

    durationMs,

    remainingMs: durationMs,

    endAt: now + durationMs,

    startedAt: now,

    updatedAt: now

  };


  try {

    await update(ref(db), updates);

    showAdminMessage(
      "Prueba iniciada y temporizador visible para todos los participantes.",
      "notice-success"
    );

  } catch (error) {

    showAdminMessage(
      `No se pudo iniciar el temporizador: ${error.message}`,
      "notice-error"
    );

  }
}


// =====================================================
// PAUSAR TEMPORIZADOR
// =====================================================

async function handleTimerPause() {

  const timer = currentData.timer;

  if (!timer?.visible || timer.status !== "running") return;


  const remainingMs = getTimerRemaining(timer);


  if (remainingMs <= 0) {

    showAdminMessage(
      "El tiempo ya se ha agotado. Puedes cerrar el popup desde este panel.",
      "notice-warning"
    );

    return;
  }


  try {

    await update(ref(db, "timer"), {

      status: "paused",

      remainingMs,

      endAt: null,

      updatedAt: serverNow()

    });


    showAdminMessage(
      "Temporizador pausado.",
      "notice-success"
    );


  } catch (error) {

    showAdminMessage(
      `No se pudo pausar el temporizador: ${error.message}`,
      "notice-error"
    );

  }
}


// =====================================================
// REANUDAR TEMPORIZADOR
// =====================================================

async function handleTimerResume() {

  const timer = currentData.timer;

  if (!timer?.visible || timer.status !== "paused") return;


  const remainingMs = getTimerRemaining(timer);


  if (remainingMs <= 0) {

    showAdminMessage(
      "El tiempo ya se ha agotado. Inicia de nuevo el temporizador si necesitas repetirlo.",
      "notice-warning"
    );

    return;
  }


  const now = serverNow();


  try {

    await update(ref(db, "timer"), {

      status: "running",

      remainingMs,

      endAt: now + remainingMs,

      resumedAt: now,

      updatedAt: now

    });


    showAdminMessage(
      "Temporizador reanudado.",
      "notice-success"
    );


  } catch (error) {

    showAdminMessage(
      `No se pudo reanudar el temporizador: ${error.message}`,
      "notice-error"
    );

  }
}


// =====================================================
// CERRAR POPUP
// =====================================================

async function handleTimerClose() {

  const timer = currentData.timer;

  if (!timer?.visible) return;


  try {

    await update(ref(db, "timer"), {

      visible: false,

      status: "closed",

      remainingMs: 0,

      endAt: null,

      closedAt: serverNow(),

      updatedAt: serverNow()

    });


    showAdminMessage(
      "Popup cerrado en todas las pantallas.",
      "notice-success"
    );


  } catch (error) {

    showAdminMessage(
      `No se pudo cerrar el popup: ${error.message}`,
      "notice-error"
    );

  }
}


// =====================================================
// INICIALIZACIÓN
// =====================================================

if (!isConfigured) {

  notice(
    connection,
    "Falta configurar Firebase. Abre README.md y completa primero los pasos de configuración.",
    "notice-warning"
  );

  loginCard.hidden = true;

} else {

  notice(
    connection,
    "Firebase configurado. Inicia sesión para administrar la competición.",
    "notice-success"
  );


  // Autenticación.
  $("#google-login-button").addEventListener(
    "click",
    handleGoogleLogin
  );

  $("#logout-button").addEventListener(
    "click",
    () => signOut(auth)
  );


  // Formularios.
  $("#player-form").addEventListener(
    "submit",
    handlePlayerCreate
  );

  $("#team-form").addEventListener(
    "submit",
    handleTeamCreate
  );

  $("#game-form").addEventListener(
    "submit",
    handleGameCreate
  );

  $("#score-form").addEventListener(
    "submit",
    handleScoreSave
  );

  $("#score-game").addEventListener(
    "change",
    updateScoreEntries
  );


  // Acciones de gestión.
  $("#players-list").addEventListener(
    "click",
    handleManageClick
  );

  $("#teams-list").addEventListener(
    "click",
    handleManageClick
  );

  $("#games-list-admin").addEventListener(
    "click",
    handleManageClick
  );


  // Reglas de puntuación.
  $("#add-scoring-rule").addEventListener(
    "click",
    addScoringRuleRow
  );


  $("#game-scoring-rules").addEventListener(
    "click",
    (event) => {

      const button = event.target.closest(
        '[data-action="remove-scoring-rule"]'
      );

      if (!button) return;


      const rows = document.querySelectorAll(
        ".scoring-rule-row"
      );


      if (rows.length === 1) {

        button.closest(".scoring-rule-row")
          .querySelectorAll("input")
          .forEach((input) => {
            input.value = "";
          });

      } else {

        button.closest(".scoring-rule-row").remove();

      }

    }
  );


  // Temporizador.
  $("#timer-start-button").addEventListener(
    "click",
    handleTimerStart
  );

  $("#timer-pause-button").addEventListener(
    "click",
    handleTimerPause
  );

  $("#timer-resume-button").addEventListener(
    "click",
    handleTimerResume
  );

  $("#timer-close-button").addEventListener(
    "click",
    handleTimerClose
  );

  $("#timer-game-select").addEventListener(
    "change",
    updateTimerStatusDisplay
  );


  // Comprobar la sesión de Firebase.
  onAuthStateChanged(auth, (user) => {

    if (
      user &&
      adminUid !== "REEMPLAZAR_UID_ADMIN" &&
      user.uid === adminUid
    ) {

      loginCard.hidden = true;

      adminPanel.hidden = false;

      $("#admin-email").textContent =
        user.email || "Administrador";


      if (!window.__scoreboardListenerAttached) {

        window.__scoreboardListenerAttached = true;


        // Sincronización de hora con Firebase.
        onValue(
          ref(db, ".info/serverTimeOffset"),
          (snapshot) => {

            serverTimeOffset =
              Number(snapshot.val()) || 0;

            updateTimerStatusDisplay();

          }
        );


        // Escuchar los cambios de la base de datos.
        onValue(
          ref(db, "/"),
          (snapshot) => {

            currentData = snapshot.val() || {};

            renderParticipants();

            renderTeams();

            renderGames();

            renderScoreOverview();

          },
          (error) => {

            showAdminMessage(
              `Error leyendo los datos: ${error.message}`,
              "notice-error"
            );

          }
        );


        // Actualizar el tiempo restante en administración.
        timerStatusInterval = window.setInterval(
          updateTimerStatusDisplay,
          250
        );

      }

    } else {

      adminPanel.hidden = true;

      loginCard.hidden = false;


      if (user && user.uid !== adminUid) {

        $("#login-error").textContent =
          "Esta cuenta de Google todavía no está autorizada como administradora. Copia su UID desde Firebase Authentication → Usuarios, configúralo en js/firebase-config.js y vuelve a entrar.";

        signOut(auth);

      }

    }

  });

}