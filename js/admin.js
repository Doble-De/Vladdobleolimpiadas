import {
  auth, db, isConfigured, adminUid, onAuthStateChanged,
  GoogleAuthProvider, signInWithPopup, signOut, ref, onValue, set, push, remove, update
} from "./firebase.js";
import { escapeHtml, toArray, formatPoints } from "./utils.js";

const $ = (selector) => document.querySelector(selector);
const loginCard = $("#login-card");
const adminPanel = $("#admin-panel");
const connection = $("#admin-connection");
let currentData = {};

function notice(element, message, type = "notice-info") {
  element.hidden = false;
  element.className = `notice ${type}`;
  element.textContent = message;
}
function feedback(message, ok = true) {
  const target = $("#score-feedback");
  target.textContent = message;
  target.className = `form-message ${ok ? "success-text" : "error-text"}`;
}
function showAdminMessage(message, type = "notice-info") {
  notice($("#admin-feedback"), message, type);
}
function escapeAttr(value = "") { return escapeHtml(value); }

function renderParticipants() {
  const players = toArray(currentData.players);
  $("#players-list").innerHTML = players.length ? players.map((player) => `
    <div class="manage-row"><span>${escapeHtml(player.name)}</span><button class="text-action danger" data-action="delete-player" data-id="${escapeAttr(player.id)}" type="button">Eliminar</button></div>`).join("") : '<p class="muted">Aún no hay participantes.</p>';
  $("#team-members").innerHTML = players.length ? players.map((player) => `
    <label class="member-option"><input type="checkbox" name="team-member" value="${escapeAttr(player.id)}"><span>${escapeHtml(player.name)}</span></label>`).join("") : '<p class="muted">Primero añade participantes.</p>';
}

function renderTeams() {
  const teams = toArray(currentData.teams);
  const players = currentData.players || {};
  $("#teams-list").innerHTML = teams.length ? teams.map((team) => {
    const memberNames = Object.keys(team.members || {}).map((id) => players[id]?.name).filter(Boolean);
    return `<div class="manage-row manage-row-column"><div class="manage-row-main"><strong>${escapeHtml(team.name)}</strong><button class="text-action danger" data-action="delete-team" data-id="${escapeAttr(team.id)}" type="button">Eliminar</button></div><span class="muted small">${memberNames.map(escapeHtml).join(" · ") || "Sin miembros"}</span></div>`;
  }).join("") : '<p class="muted">Todavía no hay equipos.</p>';
}

function renderGames() {
  const games = toArray(currentData.games).sort((a, b) => (a.order || 0) - (b.order || 0));
  $("#games-list-admin").innerHTML = games.length ? games.map((game) => `
    <div class="manage-row manage-row-column"><div class="manage-row-main"><strong>${escapeHtml(game.name)}</strong><span class="game-mode">${game.mode === "teams" ? "EQUIPOS" : "INDIVIDUAL"}</span></div><div class="manage-row-main"><span class="muted small">Prueba ${game.order || "—"} · ${game.status === "finished" ? "Finalizada" : "En juego"}</span><span class="manage-actions"><button class="text-action" data-action="rename-game" data-id="${escapeAttr(game.id)}" type="button">Renombrar</button><button class="text-action" data-action="toggle-game" data-id="${escapeAttr(game.id)}" data-status="${game.status || "open"}" type="button">${game.status === "finished" ? "Reabrir" : "Finalizar"}</button><button class="text-action danger" data-action="delete-game" data-id="${escapeAttr(game.id)}" type="button">Eliminar</button></span></div></div>`).join("") : '<p class="muted">Todavía no hay pruebas.</p>';
  const selected = $("#score-game").value;
  $("#score-game").innerHTML = '<option value="">Selecciona una prueba</option>' + games.map((game) => `<option value="${escapeAttr(game.id)}">${escapeHtml(game.name)} · ${game.mode === "teams" ? "Equipos" : "Individual"}</option>`).join("");
  if (games.some((game) => game.id === selected)) $("#score-game").value = selected;
  updateScoreEntries();
}

function renderScoreOverview() {
  const games = toArray(currentData.games).sort((a, b) => (a.order || 0) - (b.order || 0));
  const teams = currentData.teams || {};
  const players = currentData.players || {};
  const scores = currentData.scores || {};
  const rows = [];
  for (const game of games) {
    for (const [entryId, score] of Object.entries(scores[game.id] || {})) {
      const entry = game.mode === "teams" ? teams[entryId] : players[entryId];
      if (entry) rows.push(`<div class="score-overview-row"><span>${escapeHtml(game.name)} · ${escapeHtml(entry.name)}</span><strong>${formatPoints(score.points)} pts</strong></div>`);
    }
  }
  $("#score-overview").innerHTML = rows.length ? `<h3>Resultados guardados</h3>${rows.join("")}` : '<p class="muted">Aún no se han guardado puntuaciones.</p>';
}

function updateScoreEntries() {
  const gameId = $("#score-game").value;
  const select = $("#score-entry");
  const game = currentData.games?.[gameId];
  select.innerHTML = '<option value="">Selecciona participante o equipo</option>';
  select.disabled = !game;
  if (!game) return;
  const items = game.mode === "teams" ? toArray(currentData.teams) : toArray(currentData.players);
  select.innerHTML += items.map((item) => `<option value="${escapeAttr(item.id)}">${escapeHtml(item.name)}</option>`).join("");
}

async function handleGoogleLogin() {
  $("#login-error").textContent = "";
  try {
    const provider = new GoogleAuthProvider();
    provider.setCustomParameters({ prompt: "select_account" });
    await signInWithPopup(auth, provider);
  } catch (error) {
    const messages = {
      "auth/popup-blocked": "El navegador ha bloqueado la ventana de Google. Permite las ventanas emergentes y vuelve a intentarlo.",
      "auth/popup-closed-by-user": "Has cerrado la ventana de acceso antes de terminar.",
      "auth/unauthorized-domain": "Este dominio no está autorizado. Añádelo en Firebase Authentication → Configuración → Dominios autorizados."
    };
    $("#login-error").textContent = messages[error.code] || `No se pudo iniciar sesión con Google (${error.code || "error"}).`;
  }
}

async function handlePlayerCreate(event) {
  event.preventDefault();
  const input = $("#player-name");
  const name = input.value.trim();
  if (!name) return;
  try {
    const newRef = push(ref(db, "players"));
    await set(newRef, { name, createdAt: Date.now() });
    input.value = "";
    showAdminMessage(`${name} se ha añadido a la competición.`, "notice-success");
  } catch (error) { showAdminMessage(`No se pudo añadir: ${error.message}`, "notice-error"); }
}

async function handleTeamCreate(event) {
  event.preventDefault();
  const name = $("#team-name").value.trim();
  const selected = [...document.querySelectorAll('input[name="team-member"]:checked')].map((input) => input.value);
  if (!name || selected.length === 0) {
    showAdminMessage("Escribe un nombre y selecciona al menos un miembro para el equipo.", "notice-warning");
    return;
  }
  const members = Object.fromEntries(selected.map((id) => [id, true]));
  try {
    await set(push(ref(db, "teams")), { name, members, createdAt: Date.now() });
    $("#team-name").value = "";
    document.querySelectorAll('input[name="team-member"]').forEach((input) => { input.checked = false; });
    showAdminMessage(`Equipo «${name}» creado.`, "notice-success");
  } catch (error) { showAdminMessage(`No se pudo crear el equipo: ${error.message}`, "notice-error"); }
}

async function handleGameCreate(event) {
  event.preventDefault();
  const name = $("#game-name").value.trim();
  const mode = $("#game-mode").value;
  if (!name) return;
  const games = toArray(currentData.games);
  const order = games.reduce((highest, game) => Math.max(highest, Number(game.order) || 0), 0) + 1;
  try {
    await set(push(ref(db, "games")), { name, mode, order, status: "open", createdAt: Date.now() });
    $("#game-name").value = "";
    showAdminMessage(`Prueba ${order} creada.`, "notice-success");
  } catch (error) { showAdminMessage(`No se pudo crear la prueba: ${error.message}`, "notice-error"); }
}

async function handleScoreSave(event) {
  event.preventDefault();
  const gameId = $("#score-game").value;
  const entryId = $("#score-entry").value;
  const pointsRaw = $("#score-points").value;
  const points = Number(pointsRaw);
  if (!gameId || !entryId || pointsRaw === "" || !Number.isInteger(points) || points < 0) {
    feedback("Selecciona una prueba, un participante/equipo e introduce puntos enteros no negativos.", false);
    return;
  }
  try {
    await set(ref(db, `scores/${gameId}/${entryId}`), { points, updatedAt: Date.now() });
    feedback("Puntuación guardada. La clasificación pública se actualizará automáticamente.", true);
  } catch (error) { feedback(`No se pudo guardar la puntuación: ${error.message}`, false); }
}

async function handleManageClick(event) {
  const button = event.target.closest("button[data-action]");
  if (!button) return;
  const { action, id } = button.dataset;
  try {
    if (action === "delete-player") {
      if (!confirm("¿Eliminar este participante? También dejará de aparecer en la clasificación.")) return;
      await remove(ref(db, `players/${id}`));
    } else if (action === "delete-team") {
      if (!confirm("¿Eliminar este equipo? Las puntuaciones guardadas de ese equipo dejarán de mostrarse.")) return;
      await remove(ref(db, `teams/${id}`));
    } else if (action === "delete-game") {
      if (!confirm("¿Eliminar esta prueba y todas sus puntuaciones? Esta acción no se puede deshacer.")) return;
      await Promise.all([remove(ref(db, `games/${id}`)), remove(ref(db, `scores/${id}`))]);
    } else if (action === "toggle-game") {
      const next = button.dataset.status === "finished" ? "open" : "finished";
      await update(ref(db, `games/${id}`), { status: next });
    } else if (action === "rename-game") {
      const currentName = currentData.games?.[id]?.name || "";
      const nextName = prompt("Nuevo nombre de la prueba:", currentName);
      if (nextName === null || !nextName.trim()) return;
      await update(ref(db, `games/${id}`), { name: nextName.trim().slice(0, 48) });
    }
    showAdminMessage("Cambios guardados.", "notice-success");
  } catch (error) { showAdminMessage(`No se pudo completar la acción: ${error.message}`, "notice-error"); }
}

if (!isConfigured) {
  notice(connection, "Falta configurar Firebase. Abre README.md y completa primero los pasos de configuración.", "notice-warning");
  loginCard.hidden = true;
} else {
  notice(connection, "Firebase configurado. Inicia sesión para administrar la competición.", "notice-success");
  $("#google-login-button").addEventListener("click", handleGoogleLogin);
  $("#logout-button").addEventListener("click", () => signOut(auth));
  $("#player-form").addEventListener("submit", handlePlayerCreate);
  $("#team-form").addEventListener("submit", handleTeamCreate);
  $("#game-form").addEventListener("submit", handleGameCreate);
  $("#score-form").addEventListener("submit", handleScoreSave);
  $("#score-game").addEventListener("change", updateScoreEntries);
  $("#players-list").addEventListener("click", handleManageClick);
  $("#teams-list").addEventListener("click", handleManageClick);
  $("#games-list-admin").addEventListener("click", handleManageClick);

  onAuthStateChanged(auth, (user) => {
    if (user && adminUid !== "REEMPLAZAR_UID_ADMIN" && user.uid === adminUid) {
      loginCard.hidden = true;
      adminPanel.hidden = false;
      $("#admin-email").textContent = user.email || "Administrador";
      if (!window.__scoreboardListenerAttached) {
        window.__scoreboardListenerAttached = true;
        onValue(ref(db, "/"), (snapshot) => {
          currentData = snapshot.val() || {};
          renderParticipants(); renderTeams(); renderGames(); renderScoreOverview();
        }, (error) => showAdminMessage(`Error leyendo los datos: ${error.message}`, "notice-error"));
      }
    } else {
      adminPanel.hidden = true;
      loginCard.hidden = false;
      if (user && user.uid !== adminUid) {
        $("#login-error").textContent = "Esta cuenta de Google todavía no está autorizada como administradora. Copia su UID desde Firebase Authentication → Usuarios, configúralo en js/firebase-config.js y vuelve a entrar.";
        signOut(auth);
      }
    }
  });
}
