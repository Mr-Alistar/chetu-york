// src/ui/ChatPanel.ts
import { isTypingInField } from "../core/inputGuard";
import type {
  ChatGlobalMessage,
  GroupChatMessage,
  GroupInviteDeclinedMessage,
  GroupInviteMessage,
  GroupMember,
  GroupUpdateMessage,
  NetworkClient,
  RemotePlayerState,
} from "../network/NetworkClient";

export type TeleportHandler = (x: number, z: number) => void;
export type PositionGetter = () => { x: number; z: number };

const MAX_MESSAGES = 200;

/**
 * Chat global (se puede abrir/cerrar) + grupos: buscar por nombre entre los
 * jugadores conectados, invitarlos, aceptar/rechazar invitaciones, y un
 * chat aparte solo para quien esté en el mismo grupo, con un botón para
 * compartir la posición propia como un enlace cliqueable (teletransporta a
 * quien le hace clic). Quién está en el grupo se lo pasa a `MiniMap` por
 * fuera (ver `getGroupMemberIds`/`Game.ts`), para marcarlos ahí.
 */
export class ChatPanel {
  private network: NetworkClient | null = null;
  private selfId: number | null = null;
  private selfName = "Jugador";

  /** Todo jugador conectado que no sea uno mismo (para buscar a quién invitar). */
  private readonly knownPlayers = new Map<number, string>();
  private groupId: number | null = null;
  private groupMembers: GroupMember[] = [];
  private pendingInvite: GroupInviteMessage | null = null;
  private inviteNotice: string | null = null;

  private readonly globalMessages: ChatGlobalMessage[] = [];
  private readonly groupMessages: GroupChatMessage[] = [];

  private activeTab: "global" | "group" = "global";
  private open = false;
  private unreadGlobal = 0;
  private unreadGroup = 0;

  private readonly root: HTMLDivElement;
  private readonly toggleButton: HTMLButtonElement;
  private readonly panel: HTMLDivElement;
  private readonly tabGlobalButton: HTMLButtonElement;
  private readonly tabGroupButton: HTMLButtonElement;
  private readonly body: HTMLDivElement;

  constructor(
    container: HTMLElement,
    private readonly onTeleport: TeleportHandler,
    private readonly getOwnPosition: PositionGetter,
  ) {
    this.root = document.createElement("div");
    this.root.className = "chat-root";

    this.toggleButton = document.createElement("button");
    this.toggleButton.type = "button";
    this.toggleButton.className = "chat-toggle";
    this.toggleButton.textContent = "💬 Chat";
    this.toggleButton.addEventListener("click", () => this.setOpen(!this.open));

    this.panel = document.createElement("div");
    this.panel.className = "chat-panel";

    const tabs = document.createElement("div");
    tabs.className = "chat-panel__tabs";
    this.tabGlobalButton = this.createTabButton("Global", "global");
    this.tabGroupButton = this.createTabButton("Grupo", "group");
    tabs.append(this.tabGlobalButton, this.tabGroupButton);

    this.body = document.createElement("div");
    this.body.className = "chat-panel__body";

    this.panel.append(tabs, this.body);
    this.root.append(this.panel, this.toggleButton);
    container.appendChild(this.root);

    this.setOpen(false);
    this.renderActiveTab();

    // Como en la mayoría de los juegos: Enter abre el chat (y le da foco al
    // campo de texto), siempre que no se esté ya escribiendo en otro lado.
    window.addEventListener("keydown", (event) => {
      if (event.key === "Enter" && !this.open && !isTypingInField()) {
        this.setOpen(true);
      }
    });
  }

  /** Recién ahora se puede mandar nada (antes solo se guarda lo que llega). */
  setNetwork(network: NetworkClient): void {
    this.network = network;
  }

  setSelfName(name: string): void {
    this.selfName = name;
  }

  /** Quién está en el grupo propio (incluido uno mismo): lo usa el minimapa para marcarlos. */
  getGroupMembers(): readonly GroupMember[] {
    return this.groupMembers;
  }

  handleWelcome(selfId: number, players: RemotePlayerState[]): void {
    this.selfId = selfId;
    players.forEach((player) => {
      if (player.name) {
        this.knownPlayers.set(player.id, player.name);
      }
    });
    this.renderActiveTab();
  }

  handlePlayerJoin(id: number): void {
    if (!this.knownPlayers.has(id)) {
      this.knownPlayers.set(id, "Jugador");
    }
    this.renderActiveTab();
  }

  handlePlayerLeave(id: number): void {
    this.knownPlayers.delete(id);
    this.renderActiveTab();
  }

  handlePlayerName(id: number, name: string): void {
    this.knownPlayers.set(id, name);
    this.renderActiveTab();
  }

  handleChatGlobal(message: ChatGlobalMessage): void {
    this.globalMessages.push(message);
    if (this.globalMessages.length > MAX_MESSAGES) {
      this.globalMessages.shift();
    }
    if (!this.open || this.activeTab !== "global") {
      this.unreadGlobal += 1;
      this.updateToggleBadge();
    }
    if (this.activeTab === "global") {
      this.renderActiveTab();
    }
  }

  handleGroupInvite(message: GroupInviteMessage): void {
    this.pendingInvite = message;
    if (!this.open || this.activeTab !== "group") {
      this.unreadGroup += 1;
      this.updateToggleBadge();
    }
    if (this.activeTab === "group") {
      this.renderActiveTab();
    }
  }

  handleGroupInviteDeclined(message: GroupInviteDeclinedMessage): void {
    this.inviteNotice = `${message.name} rechazó tu invitación.`;
    if (this.activeTab === "group") {
      this.renderActiveTab();
    }
  }

  handleGroupUpdate(message: GroupUpdateMessage): void {
    this.groupId = message.groupId;
    this.groupMembers = message.members;
    if (this.groupId === null) {
      this.groupMessages.length = 0;
    }
    if (this.activeTab === "group") {
      this.renderActiveTab();
    }
  }

  handleGroupChat(message: GroupChatMessage): void {
    this.groupMessages.push(message);
    if (this.groupMessages.length > MAX_MESSAGES) {
      this.groupMessages.shift();
    }
    if (!this.open || this.activeTab !== "group") {
      this.unreadGroup += 1;
      this.updateToggleBadge();
    }
    if (this.activeTab === "group") {
      this.renderActiveTab();
    }
  }

  private setOpen(open: boolean): void {
    this.open = open;
    this.panel.classList.toggle("chat-panel--open", open);
    if (open) {
      if (this.activeTab === "global") {
        this.unreadGlobal = 0;
      } else {
        this.unreadGroup = 0;
      }
      this.updateToggleBadge();
      this.renderActiveTab();
    }
  }

  private createTabButton(label: string, tab: "global" | "group"): HTMLButtonElement {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "chat-panel__tab";
    button.textContent = label;
    button.addEventListener("click", () => {
      this.activeTab = tab;
      if (tab === "global") {
        this.unreadGlobal = 0;
      } else {
        this.unreadGroup = 0;
      }
      this.updateToggleBadge();
      this.renderActiveTab();
    });
    return button;
  }

  private updateToggleBadge(): void {
    const total = this.unreadGlobal + this.unreadGroup;
    this.toggleButton.textContent = total > 0 ? `💬 Chat (${total})` : "💬 Chat";
    this.tabGlobalButton.classList.toggle("has-unread", this.unreadGlobal > 0);
    this.tabGroupButton.classList.toggle("has-unread", this.unreadGroup > 0);
  }

  private renderActiveTab(): void {
    this.tabGlobalButton.classList.toggle("is-selected", this.activeTab === "global");
    this.tabGroupButton.classList.toggle("is-selected", this.activeTab === "group");
    this.body.replaceChildren(this.activeTab === "global" ? this.renderGlobalTab() : this.renderGroupTab());

    if (this.open) {
      this.body.querySelector<HTMLInputElement>(".chat-panel__input")?.focus();
    }
  }

  private renderGlobalTab(): HTMLElement {
    const wrapper = document.createElement("div");
    wrapper.className = "chat-panel__view";

    const log = document.createElement("div");
    log.className = "chat-panel__messages";
    this.globalMessages.forEach((message) => log.appendChild(this.renderChatLine(message)));
    wrapper.appendChild(log);
    wrapper.appendChild(
      this.renderInputRow((text) => this.network?.sendChatGlobal(text), "Escribí un mensaje para todos..."),
    );

    requestAnimationFrame(() => {
      log.scrollTop = log.scrollHeight;
    });
    return wrapper;
  }

  private renderGroupTab(): HTMLElement {
    const wrapper = document.createElement("div");
    wrapper.className = "chat-panel__view";

    if (this.pendingInvite) {
      wrapper.appendChild(this.renderInviteBanner(this.pendingInvite));
    }
    if (this.inviteNotice) {
      const notice = document.createElement("div");
      notice.className = "chat-panel__notice";
      notice.textContent = this.inviteNotice;
      wrapper.appendChild(notice);
    }

    if (this.groupId === null) {
      wrapper.appendChild(this.renderGroupSearch());
      return wrapper;
    }

    wrapper.appendChild(this.renderGroupRoster());

    const log = document.createElement("div");
    log.className = "chat-panel__messages";
    this.groupMessages.forEach((message) => log.appendChild(this.renderChatLine(message)));
    wrapper.appendChild(log);

    const inputRow = this.renderInputRow(
      (text) => this.network?.sendGroupChat(text),
      "Escribí un mensaje para el grupo...",
    );
    const coordsButton = document.createElement("button");
    coordsButton.type = "button";
    coordsButton.className = "chat-panel__coords-button";
    coordsButton.title = "Compartir mi ubicación";
    coordsButton.textContent = "📍";
    coordsButton.addEventListener("click", () => {
      const position = this.getOwnPosition();
      this.network?.sendGroupChat(`${this.selfName} compartió su ubicación`, {
        x: position.x,
        z: position.z,
      });
    });
    inputRow.insertBefore(coordsButton, inputRow.firstChild);
    wrapper.appendChild(inputRow);

    requestAnimationFrame(() => {
      log.scrollTop = log.scrollHeight;
    });
    return wrapper;
  }

  private renderInviteBanner(invite: GroupInviteMessage): HTMLElement {
    const banner = document.createElement("div");
    banner.className = "chat-panel__invite";
    const text = document.createElement("span");
    text.textContent = `${invite.fromName} te invitó a su grupo.`;
    const accept = document.createElement("button");
    accept.type = "button";
    accept.textContent = "Aceptar";
    accept.addEventListener("click", () => {
      this.network?.sendGroupInviteResponse(true);
      this.pendingInvite = null;
      this.renderActiveTab();
    });
    const decline = document.createElement("button");
    decline.type = "button";
    decline.textContent = "Rechazar";
    decline.addEventListener("click", () => {
      this.network?.sendGroupInviteResponse(false);
      this.pendingInvite = null;
      this.renderActiveTab();
    });
    banner.append(text, accept, decline);
    return banner;
  }

  private renderGroupSearch(): HTMLElement {
    const section = document.createElement("div");
    section.className = "chat-panel__search";

    const input = document.createElement("input");
    input.type = "text";
    input.placeholder = "Buscar jugador conectado por nombre...";
    input.className = "chat-panel__search-input";

    const list = document.createElement("ul");
    list.className = "chat-panel__user-list";

    const renderList = (): void => {
      const query = input.value.trim().toLowerCase();
      list.replaceChildren();
      const entries = Array.from(this.knownPlayers.entries()).filter(
        ([id, name]) => id !== this.selfId && (query === "" || name.toLowerCase().includes(query)),
      );
      if (entries.length === 0) {
        const empty = document.createElement("li");
        empty.className = "chat-panel__user-empty";
        empty.textContent = query ? "Nadie conectado con ese nombre." : "No hay nadie más conectado.";
        list.appendChild(empty);
        return;
      }
      entries.forEach(([id, name]) => {
        const item = document.createElement("li");
        const label = document.createElement("span");
        label.textContent = name;
        const inviteButton = document.createElement("button");
        inviteButton.type = "button";
        inviteButton.textContent = "Invitar";
        inviteButton.addEventListener("click", () => {
          this.network?.sendGroupInvite(id);
          inviteButton.textContent = "Invitado";
          inviteButton.disabled = true;
        });
        item.append(label, inviteButton);
        list.appendChild(item);
      });
    };

    input.addEventListener("input", renderList);
    renderList();

    section.append(input, list);
    return section;
  }

  private renderGroupRoster(): HTMLElement {
    const section = document.createElement("div");
    section.className = "chat-panel__roster";

    const names = document.createElement("div");
    names.className = "chat-panel__roster-names";
    names.textContent = `Grupo: ${this.groupMembers.map((member) => member.name).join(", ")}`;

    const leaveButton = document.createElement("button");
    leaveButton.type = "button";
    leaveButton.className = "chat-panel__leave-button";
    leaveButton.textContent = "Salir del grupo";
    leaveButton.addEventListener("click", () => this.network?.sendGroupLeave());

    section.append(names, leaveButton);
    return section;
  }

  private renderChatLine(message: ChatGlobalMessage | GroupChatMessage): HTMLElement {
    const line = document.createElement("div");
    line.className = "chat-panel__line";
    if (message.id === this.selfId) {
      line.classList.add("is-own");
    }

    const author = document.createElement("span");
    author.className = "chat-panel__author";
    author.textContent = `${message.name}: `;
    line.append(author);

    const coords = "coords" in message ? message.coords : undefined;
    if (coords) {
      const chip = document.createElement("button");
      chip.type = "button";
      chip.className = "chat-panel__coords-chip";
      chip.textContent = `📍 Ir a (X: ${coords.x.toFixed(0)}, Z: ${coords.z.toFixed(0)})`;
      chip.addEventListener("click", () => this.onTeleport(coords.x, coords.z));
      line.append(document.createTextNode(message.text + " "), chip);
    } else {
      line.append(document.createTextNode(message.text));
    }

    return line;
  }

  private renderInputRow(onSend: (text: string) => void, placeholder: string): HTMLDivElement {
    const row = document.createElement("div");
    row.className = "chat-panel__input-row";

    const input = document.createElement("input");
    input.type = "text";
    input.placeholder = placeholder;
    input.maxLength = 300;
    input.className = "chat-panel__input";

    const send = (): void => {
      const text = input.value.trim();
      if (!text) {
        return;
      }
      onSend(text);
      input.value = "";
    };

    input.addEventListener("keydown", (event) => {
      event.stopPropagation();
      if (event.key === "Enter") {
        send();
      } else if (event.key === "Escape") {
        input.blur();
        this.setOpen(false);
      }
    });

    const sendButton = document.createElement("button");
    sendButton.type = "button";
    sendButton.textContent = "Enviar";
    sendButton.addEventListener("click", send);

    row.append(input, sendButton);
    return row;
  }
}
