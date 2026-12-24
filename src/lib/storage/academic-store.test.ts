import { describe, expect, it } from "vitest";

import {
  academicOfflineFileKey,
  academicSnapshotKey,
} from "@/lib/storage/academic-store";

describe("academic snapshot namespace", () => {
  it("always namespaces metadata by Moodle user", () => {
    expect(academicSnapshotKey(42, "notifications")).toBe(
      "ucasal:user:42:notifications",
    );
    expect(academicSnapshotKey(43, "notifications")).not.toBe(
      academicSnapshotKey(42, "notifications"),
    );
  });

  it("scopes course snapshots without mixing courses or users", () => {
    expect(academicSnapshotKey(42, "course-content", "1844")).toBe(
      "ucasal:user:42:course-content:1844",
    );
    expect(academicSnapshotKey(42, "course-content", "657")).not.toBe(
      academicSnapshotKey(42, "course-content", "1844"),
    );
    expect(academicSnapshotKey(43, "course-content", "1844")).not.toBe(
      academicSnapshotKey(42, "course-content", "1844"),
    );
  });

  it("namespaces explicit offline files by user and Moodle identity", () => {
    expect(academicOfflineFileKey(42, 1844, 99, 0)).toBe(
      "ucasal:user:42:offline-file:1844:99:0",
    );
    expect(academicOfflineFileKey(43, 1844, 99, 0)).not.toBe(
      academicOfflineFileKey(42, 1844, 99, 0),
    );
  });
});
