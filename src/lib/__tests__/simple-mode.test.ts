import { afterEach, describe, expect, it } from "vitest";
import { isSimpleTournamentMode } from "../rbac/server";

describe("Simple Tournament Mode toggle", () => {
  const prev = process.env.SIMPLE_TOURNAMENT_MODE;

  afterEach(() => {
    if (prev === undefined) delete process.env.SIMPLE_TOURNAMENT_MODE;
    else process.env.SIMPLE_TOURNAMENT_MODE = prev;
  });

  it("defaults to strict RBAC (false) and activates organizer mode only when explicitly enabled", () => {
    delete process.env.SIMPLE_TOURNAMENT_MODE;
    expect(isSimpleTournamentMode()).toBe(false);

    process.env.SIMPLE_TOURNAMENT_MODE = "false";
    expect(isSimpleTournamentMode()).toBe(false);

    process.env.SIMPLE_TOURNAMENT_MODE = "true";
    expect(isSimpleTournamentMode()).toBe(true);
  });
});
