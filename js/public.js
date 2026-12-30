import { db, isConfigured, ref, onValue } from "./firebase.js";
import { escapeHtml, toArray, formatPoints } from "./utils.js";

const $ = (selector) => document.querySelector(selector);
const banner = $("#connection-banner");

function showBanner(message, type = "notice-info") {
  banner.className = `notice ${type}`;
  banner.textContent = message;
}

function computeRanking(data) {
  const players = toArray(data.players);
  const teams = toArray(data.teams);
  const games = toArray(data.games).sort((a, b) => (a.order || 0) - (b.order || 0));
  const scores = data.scores || {};

  const ranking = players.map((player) => {
    let total = 0;
    for (const game of games) {
      const gameScores = scores[game.id] || {};
      if (game.mode === "teams") {
        for (const team of teams) {
          if (team.members && team.members[player.id] && gameScores[team.id]) {
            total += Number(gameScores[team.id].points) || 0;
          }
        }
      } else {
        total += Number(gameScores[player.id]?.points) || 0;
      }
    }
    return { ...player, total };
  });

  ranking.sort((a, b) => b.total - a.total || a.name.localeCompare(b.name, "es"));
  return { ranking, teams, games, scores };
}

function renderPodium(ranking) {
  const podium = $("#podium");
  if (!ranking.length) {
    podium.innerHTML = "";
    return;
  }
  const medals = ["🥇", "🥈", "🥉"];
  podium.innerHTML = ranking.slice(0, 3).map((player, index) => `
    <article class="podium-card podium-${index + 1}">
      <div class="podium-medal">${medals[index]}</div>
      <div class="podium-position">${index + 1}${index === 0 ? "º" : "º"} PUESTO</div>
      <div class="podium-name">${escapeHtml(player.name)}</div>
      <div class="podium-points">${formatPoints(player.total)} <span>pts</span></div>
    </article>`).join("");
}

function renderRanking(ranking) {
  const body = $("#ranking-body");
  if (!ranking.length) {
    body.innerHTML = '<tr><td colspan="3" class="empty-cell">Todavía no hay participantes. El administrador puede añadirlos desde el panel.</td></tr>';
    return;
  }
  body.innerHTML = ranking.map((player, index) => `
    <tr class="${index < 3 ? `rank-top rank-${index + 1}` : ""}">
      <td class="rank-cell">${index + 1 < 4 ? ["🥇", "🥈", "🥉"][index] : String(index + 1).padStart(2, "0")}</td>
      <td><span class="player-name">${escapeHtml(player.name)}</span>${index === 0 ? '<span class="leader-tag">LÍDER</span>' : ""}</td>
      <td class="points-cell">${formatPoints(player.total)} <span>pts</span></td>
    </tr>`).join("");
}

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

  // Crear un índice para localizar los participantes por su ID.
  const playersById = Object.fromEntries(
    players.map(player => [player.id, player])
  );

  grid.innerHTML = games.map((game, index) => {

    const resultMap = scores[game.id] || {};
    const isTeamGame = game.mode === "teams";

    const entries = isTeamGame ? teams : players;

    // Obtener los resultados de la prueba.
const results = entries
  .filter(entry => resultMap[entry.id])
  .map(entry => ({
    name: entry.name,

    // Obtener los integrantes si es una prueba por equipos.
    members: isTeamGame
      ? Object.keys(entry.members || {})
          .map(id => playersById[id]?.name)
          .filter(Boolean)
      : [],

    points: Number(resultMap[entry.id].points) || 0
  }))
  .sort((a, b) => b.points - a.points);

    const modeLabel = isTeamGame
      ? "POR EQUIPOS"
      : "INDIVIDUAL";

    // MOSTRAR INTEGRANTES DE CADA EQUIPO.
    let teamsHtml = "";

    if (isTeamGame) {

      teamsHtml = `
        <div class="game-teams">

          <div class="game-teams-title">
            EQUIPOS PARTICIPANTES
          </div>

          ${
            teams.length > 0
              ? teams.map(team => {

                  const memberNames = Object.keys(team.members || {})
                    .map(id => playersById[id]?.name)
                    .filter(Boolean);

                  return `
                    <div class="game-team">

                      <strong>
                        ${escapeHtml(team.name)}
                      </strong>

                      <span>
                        ${
                          memberNames.length > 0
                            ? memberNames.map(escapeHtml).join(" · ")
                            : "Sin integrantes"
                        }
                      </span>

                    </div>
                  `;

                }).join("")
              : `<p class="game-pending">
                  Todavía no hay equipos creados.
                </p>`
          }

        </div>
      `;
    }

    // MOSTRAR CLASIFICACIÓN DE LA PRUEBA.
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
                ? `<small class="game-result-members">
                    ${result.members.map(escapeHtml).join(" · ")}
                   </small>`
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
          ? `<div class="game-more">
              + ${results.length - 3} resultados más
             </div>`
          : ""
      }

    </div>
  `
  : `<p class="game-pending">
      Pendiente de puntuaciones
    </p>`;

    // GENERAR TARJETA DE LA PRUEBA.
    return `
      <article class="game-card">

        <div class="game-card-top">

          <span class="game-number">
            PRUEBA ${String(game.order || index + 1).padStart(2, "0")}
          </span>

          <span class="game-mode">
            ${modeLabel}
          </span>

        </div>

        <h3>${escapeHtml(game.name)}</h3>

        <div class="game-card-status ${
          game.status === "finished" ? "is-finished" : ""
        }">
          ${
            game.status === "finished"
              ? "✓ Finalizada"
              : "◷ En juego"
          }
        </div>

        ${teamsHtml}

        ${resultHtml}

      </article>
    `;

  }).join("");
}

if (!isConfigured) {
  showBanner("Falta configurar Firebase. Sigue los pasos del README para conectar la base de datos.", "notice-warning");
  $("#games-grid").innerHTML = '<div class="empty-game-card">Conecta Firebase para activar el marcador en directo.</div>';
} else {
  onValue(ref(db, "/"), (snapshot) => {
    const data = snapshot.val() || {};
    const { ranking, teams, games } = computeRanking(data);
    const players = toArray(data.players);
    $("#player-count").textContent = players.length;
    $("#game-count").textContent = games.length;
    renderPodium(ranking);
    renderRanking(ranking);
    renderGames(games, teams, players, data.scores || {});
    showBanner("Marcador conectado · Las puntuaciones se actualizan automáticamente.", "notice-success");
  }, (error) => {
    showBanner(`No se puede leer el marcador: ${error.message}`, "notice-error");
  });
}
