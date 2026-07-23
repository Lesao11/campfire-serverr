// ================================
// Campfire — serveur multijoueur
// Fichier : campfire-server/index.js
// Lancer avec : node index.js
// ================================

const { Server, Room } = require("colyseus");
const { Schema, MapSchema, defineTypes } = require("@colyseus/schema");

/* ---------- L'état partagé entre les deux joueurs ---------- */

class Player extends Schema {
  constructor() {
    super();
    this.x = 0;
    this.z = 0;
    this.ry = 0;
    this.pose = "stand"; // "stand" ou "sit"
  }
}
defineTypes(Player, {
  x: "number",
  z: "number",
  ry: "number",
  pose: "string",
});

class CampfireState extends Schema {
  constructor() {
    super();
    this.players = new MapSchema();
    this.linked = false; // true = les deux se tiennent la main
  }
}
defineTypes(CampfireState, {
  players: { map: Player },
  linked: "boolean",
});

/* ---------- La room privée (2 personnes max) ---------- */

class CampfireRoom extends Room {
  maxClients = 2;

  // Envoie un message à l'autre joueur (pas à celui qui agit)
  sendToOther(client, type, payload) {
    this.clients.forEach((c) => {
      if (c.sessionId !== client.sessionId) c.send(type, payload);
    });
  }

  onCreate(options) {
    console.log("Room créée avec le code :", options.code);
    this.setState(new CampfireState());

    // Position des joueurs
    this.onMessage("move", (client, data) => {
      const p = this.state.players.get(client.sessionId);
      if (p && typeof data.x === "number" && typeof data.z === "number") {
        p.x = data.x;
        p.z = data.z;
        p.ry = data.ry || 0;
      }
    });

    // Chat
    this.onMessage("chat", (client, text) => {
      if (typeof text === "string" && text.trim().length > 0) {
        this.broadcast("chat", {
          sender: client.sessionId,
          text: text.trim().slice(0, 200),
        });
      }
    });

    // S'asseoir / se lever
    this.onMessage("pose", (client, pose) => {
      const p = this.state.players.get(client.sessionId);
      if (p && (pose === "sit" || pose === "stand")) p.pose = pose;
    });

    // Proposer une interaction (câlin, main dans la main)
    // => transmise à l'autre joueur, qui doit accepter
    this.onMessage("propose", (client, data) => {
      const kind = data && data.kind;
      if (kind === "hug" || kind === "hold") {
        this.sendToOther(client, "propose", { kind });
      }
    });

    // Réponse à une proposition (consentement)
    this.onMessage("respond", (client, data) => {
      if (!data) return;
      if (data.accept === true) {
        if (data.kind === "hold") {
          this.state.linked = true;
          this.broadcast("notice", { text: "Vous vous tenez la main 🤝" });
        } else if (data.kind === "hug") {
          this.broadcast("hug", {});
        }
      } else {
        this.sendToOther(client, "notice", { text: "Pas maintenant… 🤍" });
      }
    });

    // Lancer un petit objet doux (marshmallow, peluche, fleur…)
    this.onMessage("throw", (client, data) => {
      if (!data || !["mallow", "cushion", "flower"].includes(data.kind))
        return;
      this.broadcast("throw", {
        kind: data.kind,
        x1: Number(data.x1) || 0,
        z1: Number(data.z1) || 0,
        x2: Number(data.x2) || 0,
        z2: Number(data.z2) || 0,
      });
    });

    // Se détacher — toujours possible, immédiat, par n'importe qui
    this.onMessage("detach", () => {
      this.state.linked = false;
      this.broadcast("notice", { text: "Mains relâchées, en douceur." });
    });
  }

  onJoin(client) {
    const p = new Player();
    const isFirst = this.state.players.size === 0;
    p.x = isFirst ? 2.5 : -2.5;
    p.z = 2.5;
    this.state.players.set(client.sessionId, p);
    console.log("Joueur connecté :", client.sessionId);
  }

  onLeave(client) {
    this.state.players.delete(client.sessionId);
    this.state.linked = false; // sécurité : on ne reste pas lié à un absent
    console.log("Joueur parti :", client.sessionId);
  }
}

/* ---------- Démarrage du serveur ---------- */

const gameServer = new Server();
gameServer.define("campfire", CampfireRoom).filterBy(["code"]);
gameServer.listen(process.env.PORT ? Number(process.env.PORT) : 2567);
console.log("🔥 Serveur Campfire démarré sur le port 2567");
