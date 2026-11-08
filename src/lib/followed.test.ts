import { beforeEach, describe, expect, it, vi } from "vitest";

const followedIn = vi.fn(async (ids: number[]) => Object.fromEntries(ids.filter((i) => i % 2 === 0).map((i) => [String(i), [`P ${i}`]])));
vi.mock("./api", () => ({ api: { followedIn: (ids: number[]) => followedIn(ids) } }));

const { requestFollowed, resetFollowedStore, followedSnapshot } = await import("./followed");

describe("followed store", () => {
  beforeEach(() => {
    followedIn.mockClear();
    resetFollowedStore();
  });

  it("asks for each event once per version, whoever asks", async () => {
    requestFollowed([1, 2, 3], 0); // App
    requestFollowed([2, 3, 4], 0); // Week, same refresh
    await vi.waitFor(() => expect(followedSnapshot()[4]).toBeDefined());
    expect(followedIn.mock.calls).toEqual([[[1, 2, 3]], [[4]]]);
    expect(followedSnapshot()).toEqual({ 2: ["P 2"], 4: ["P 4"] });

    requestFollowed([1, 2], 1); // next refresh: asked again
    expect(followedIn).toHaveBeenLastCalledWith([1, 2]);
  });

  it("splits long lists in batches the backend accepts", () => {
    requestFollowed(Array.from({ length: 320 }, (_, i) => i), 0);
    expect(followedIn.mock.calls.map(([ids]) => ids.length)).toEqual([150, 150, 20]);
  });
});
