import { afterEach, describe, expect, it, vi } from "vitest";

import { TabLeaderElection } from "@/lib/sync/leader-election";

describe("TabLeaderElection", () => {
  let instances: TabLeaderElection[] = [];

  afterEach(() => {
    instances.forEach((inst) => inst.destroy());
    instances = [];
    vi.restoreAllMocks();
  });

  it("single tab becomes leader when no other leader exists (20. SINGLE TAB)", () => {
    const tab1 = new TabLeaderElection(42);
    instances.push(tab1);

    expect(tab1.isLeader()).toBe(true);
    expect(tab1.getRole()).toBe("LEADER");
  });

  it("three tabs result in exactly 1 leader (21. THREE TABS)", async () => {
    const tab1 = new TabLeaderElection(42);
    instances.push(tab1);

    // Wait a tick for tab1 claim message to propagate
    await new Promise((r) => setTimeout(r, 20));

    const tab2 = new TabLeaderElection(42);
    const tab3 = new TabLeaderElection(42);
    instances.push(tab2, tab3);

    await new Promise((r) => setTimeout(r, 50));

    const leaders = [tab1, tab2, tab3].filter((t) => t.isLeader());
    expect(leaders).toHaveLength(1);
    expect(leaders[0]).toBe(tab1);
  });

  it("simultaneous start resolves deterministically to single leader (22. SIMULTANEOUS START)", async () => {
    const tabA = new TabLeaderElection(42);
    const tabB = new TabLeaderElection(42);
    instances.push(tabA, tabB);

    await new Promise((r) => setTimeout(r, 60));

    const leaders = [tabA, tabB].filter((t) => t.isLeader());
    expect(leaders).toHaveLength(1);
  });

  it("follower takes over leadership when leader dies/destroys (23. LEADER DEATH)", async () => {
    const tabA = new TabLeaderElection(42);
    instances.push(tabA);
    await new Promise((r) => setTimeout(r, 20));

    const tabB = new TabLeaderElection(42);
    instances.push(tabB);
    await new Promise((r) => setTimeout(r, 20));

    expect(tabA.isLeader()).toBe(true);
    expect(tabB.isLeader()).toBe(false);

    // Destroy tabA (simulating tab close / pagehide)
    tabA.destroy();

    await new Promise((r) => setTimeout(r, 50));

    expect(tabB.isLeader()).toBe(true);
  });

  it("prevents cross-user interference (CROSS_USER_LEADER_INTERFERENCE = 0)", async () => {
    const userATab = new TabLeaderElection(100);
    const userBTab = new TabLeaderElection(200);
    instances.push(userATab, userBTab);

    await new Promise((r) => setTimeout(r, 50));

    // Both tabs are for different users, so both must be LEADER for their respective userId channels
    expect(userATab.isLeader()).toBe(true);
    expect(userBTab.isLeader()).toBe(true);
  });

  it("cleans up intervals and channels on destroy (LEAKED_CHANNELS = 0)", () => {
    const tab = new TabLeaderElection(42);
    expect(tab.isLeader()).toBe(true);
    tab.destroy();
    expect(tab.getState().role).toBe("FOLLOWER");
  });
});
