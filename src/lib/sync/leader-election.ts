export const LEADER_HEARTBEAT_INTERVAL_MS = 5_000;
export const LEADER_TIMEOUT_MS = 12_000;

export type LeaderRole = "LEADER" | "FOLLOWER";

export type LeaderState = {
  tabId: string;
  role: LeaderRole;
  currentLeaderId: string | null;
  lastHeartbeatTime: number;
  leaderIsVisible: boolean;
};

type MemoryBusListener = (event: MessageEvent<unknown>) => void;
const memoryBus = new Map<
  string,
  Set<{ tabId: string; listener: MemoryBusListener }>
>();

export class TabLeaderElection {
  readonly tabId: string;
  readonly startedAt: number;
  private role: LeaderRole = "FOLLOWER";
  private currentLeaderId: string | null = null;
  private lastHeartbeatTime = 0;
  private leaderIsVisible = true;
  private channel: BroadcastChannel | null = null;
  private heartbeatTimer: ReturnType<typeof setInterval> | null = null;
  private checkTimer: ReturnType<typeof setInterval> | null = null;
  private onRoleChange?: (role: LeaderRole) => void;
  private isDestroyed = false;
  private channelName: string;

  constructor(
    readonly userId: number,
    options?: {
      onRoleChange?: (role: LeaderRole) => void;
    },
  ) {
    this.tabId =
      typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
        ? crypto.randomUUID()
        : `tab-${Math.random().toString(36).slice(2)}-${Date.now()}`;
    this.startedAt = Date.now();
    this.onRoleChange = options?.onRoleChange;
    this.channelName = `ucasal:user:${userId}:sync-leader`;

    if (typeof window !== "undefined" && "BroadcastChannel" in window) {
      try {
        this.channel = new BroadcastChannel(this.channelName);
        this.channel.onmessage = this.handleMessage.bind(this);
      } catch {
        this.channel = null;
      }
    }

    // Register in in-memory bus for same-process/test-runner propagation
    let busSet = memoryBus.get(this.channelName);
    if (!busSet) {
      busSet = new Set();
      memoryBus.set(this.channelName, busSet);
    }
    busSet.add({
      tabId: this.tabId,
      listener: this.handleMessage.bind(this),
    });

    // Set up pagehide / unload cleanup listener
    if (typeof window !== "undefined") {
      window.addEventListener("pagehide", this.handlePageHide.bind(this));
      window.addEventListener("beforeunload", this.handlePageHide.bind(this));
    }

    // Start periodic check timer for leader expiration / takeover
    this.checkTimer = setInterval(
      () => this.checkLeaderHealth(),
      LEADER_HEARTBEAT_INTERVAL_MS,
    );

    // Initial attempt to acquire leadership or discover existing leader
    this.checkLeaderHealth();
  }

  isLeader(): boolean {
    return this.role === "LEADER";
  }

  getRole(): LeaderRole {
    return this.role;
  }

  getState(): LeaderState {
    return {
      tabId: this.tabId,
      role: this.role,
      currentLeaderId: this.currentLeaderId,
      lastHeartbeatTime: this.lastHeartbeatTime,
      leaderIsVisible: this.leaderIsVisible,
    };
  }

  destroy(): void {
    if (this.isDestroyed) return;
    this.isDestroyed = true;

    if (this.role === "LEADER") {
      this.broadcastRelease();
    }

    this.role = "FOLLOWER";

    if (this.heartbeatTimer) {
      clearInterval(this.heartbeatTimer);
      this.heartbeatTimer = null;
    }

    if (this.checkTimer) {
      clearInterval(this.checkTimer);
      this.checkTimer = null;
    }

    if (typeof window !== "undefined") {
      window.removeEventListener("pagehide", this.handlePageHide.bind(this));
      window.removeEventListener(
        "beforeunload",
        this.handlePageHide.bind(this),
      );
    }

    const busSet = memoryBus.get(this.channelName);
    if (busSet) {
      for (const item of busSet) {
        if (item.tabId === this.tabId) {
          busSet.delete(item);
        }
      }
    }

    if (this.channel) {
      this.channel.close();
      this.channel = null;
    }
  }

  private handlePageHide(): void {
    if (this.role === "LEADER") {
      this.broadcastRelease();
    }
  }

  private postMessageToBus(data: unknown): void {
    if (this.channel) {
      try {
        this.channel.postMessage(data);
      } catch {
        // Fallback silently if channel is closed
      }
    }

    const busSet = memoryBus.get(this.channelName);
    if (busSet) {
      const evt = new MessageEvent("message", { data });
      busSet.forEach((item) => {
        if (item.tabId !== this.tabId) {
          try {
            item.listener(evt);
          } catch {
            // Ignore subscriber errors
          }
        }
      });
    }
  }

  private broadcastRelease(): void {
    this.postMessageToBus({
      type: "leader-release",
      tabId: this.tabId,
    });
  }

  private broadcastHeartbeat(type: "leader-claim" | "leader-heartbeat"): void {
    const isVisible =
      typeof document !== "undefined"
        ? document.visibilityState !== "hidden"
        : true;

    this.postMessageToBus({
      type,
      tabId: this.tabId,
      startedAt: this.startedAt,
      isVisible,
      timestamp: Date.now(),
    });
  }

  private claimLeadership(): void {
    if (this.isDestroyed) return;

    this.role = "LEADER";
    this.currentLeaderId = this.tabId;
    this.lastHeartbeatTime = Date.now();
    this.leaderIsVisible =
      typeof document !== "undefined"
        ? document.visibilityState !== "hidden"
        : true;

    this.broadcastHeartbeat("leader-claim");
    this.onRoleChange?.("LEADER");

    if (!this.heartbeatTimer) {
      this.heartbeatTimer = setInterval(
        () => this.sendHeartbeat(),
        LEADER_HEARTBEAT_INTERVAL_MS,
      );
    }
  }

  private stepDown(): void {
    if (this.isDestroyed) return;

    const wasLeader = this.role === "LEADER";
    this.role = "FOLLOWER";

    if (this.heartbeatTimer) {
      clearInterval(this.heartbeatTimer);
      this.heartbeatTimer = null;
    }

    if (wasLeader) {
      this.broadcastRelease();
      this.onRoleChange?.("FOLLOWER");
    }
  }

  private sendHeartbeat(): void {
    if (this.role !== "LEADER" || this.isDestroyed) return;
    this.lastHeartbeatTime = Date.now();
    this.broadcastHeartbeat("leader-heartbeat");
  }

  private checkLeaderHealth(): void {
    if (this.isDestroyed) return;
    const now = Date.now();
    const isVisible =
      typeof document !== "undefined"
        ? document.visibilityState !== "hidden"
        : true;
    const isOnline =
      typeof navigator !== "undefined" ? navigator.onLine !== false : true;

    if (!isOnline) {
      if (this.role === "LEADER") {
        this.stepDown();
      }
      return;
    }

    if (this.role === "LEADER") {
      this.sendHeartbeat();
      return;
    }

    // Follower check logic
    const isExpired = now - this.lastHeartbeatTime > LEADER_TIMEOUT_MS;
    const isHiddenLeader = !this.leaderIsVisible && isVisible;

    if (isVisible && (isExpired || isHiddenLeader || !this.currentLeaderId)) {
      this.claimLeadership();
    }
  }

  private handleMessage(event: MessageEvent<unknown>): void {
    if (!event.data || typeof event.data !== "object" || this.isDestroyed) {
      return;
    }

    const msg = event.data as {
      type?: string;
      tabId?: string;
      startedAt?: number;
      isVisible?: boolean;
      timestamp?: number;
    };

    if (!msg.type || !msg.tabId) return;

    if (msg.type === "leader-release") {
      if (msg.tabId === this.currentLeaderId) {
        this.currentLeaderId = null;
        this.lastHeartbeatTime = 0;
        this.checkLeaderHealth();
      }
      return;
    }

    if (msg.type === "leader-claim" || msg.type === "leader-heartbeat") {
      const msgTimestamp = msg.timestamp ?? Date.now();
      const msgStartedAt = msg.startedAt ?? msgTimestamp;

      if (msg.tabId === this.tabId) return;

      if (this.role === "LEADER") {
        // Deterministic Conflict Resolution:
        // Compare (startedAt, tabId) lexically. Older tab or smaller tabId wins.
        const msgKey = `${msgStartedAt}:${msg.tabId}`;
        const myKey = `${this.startedAt}:${this.tabId}`;

        if (msgKey < myKey) {
          this.currentLeaderId = msg.tabId;
          this.lastHeartbeatTime = msgTimestamp;
          this.leaderIsVisible = msg.isVisible ?? true;
          this.stepDown();
        } else {
          // Re-assert our leadership
          this.sendHeartbeat();
        }
        return;
      }

      // Follower receives heartbeat from active leader
      this.currentLeaderId = msg.tabId;
      this.lastHeartbeatTime = msgTimestamp;
      this.leaderIsVisible = msg.isVisible ?? true;
    }
  }
}
